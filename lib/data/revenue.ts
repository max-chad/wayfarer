import { db } from "../db";
import { PRODUCTS, type RevenueStream } from "../plans";
import { addDays, todayIso } from "../pricing";
import type { PlaceType } from "../types";
import { bookingKindFor } from "./commerce";

/** UTC calendar days including today. The exclusive end works for both dates and timestamps. */
export function reportingPeriod(days: number) {
  const end = addDays(todayIso(), 1);
  return { start: addDays(end, -days), end };
}

type Period = ReturnType<typeof reportingPeriod>;

interface RevenueDay {
  day: string;
  streams: Partial<Record<RevenueStream, number>>;
  total: number;
  views: number | null;
  hotelViews: number;
  bookableViews: number;
  clickouts: number;
  bookings: number;
}

/** Keep missing listing days distinct from days with traffic but zero earnings. */
export function revenueByDay(period: Period) {
  const conn = db();
  const byDay = new Map<string, RevenueDay>();
  for (let day = period.start; day < period.end; day = addDays(day, 1)) {
    byDay.set(day, { day, streams: {}, total: 0, views: null, hotelViews: 0, bookableViews: 0, clickouts: 0, bookings: 0 });
  }
  // Use the booking widget's eligibility rules for both fees and their denominator.
  const listings = conn.prepare(
    `SELECT pd.day, p.type, p.price_usd priceUsd, SUM(pd.views) views, SUM(pd.clickouts) clickouts, SUM(pd.bookings) bookings,
            SUM(pd.clickout_cents) referralCents, SUM(pd.commission_cents) commissionCents
     FROM place_daily pd JOIN places p ON p.id = pd.place_id
     WHERE pd.day >= @start AND pd.day < @end GROUP BY pd.day, p.type, p.price_usd`
  ).iterate(period) as Iterable<{ day: string; type: PlaceType; priceUsd: number; views: number; clickouts: number; bookings: number; referralCents: number; commissionCents: number }>;
  for (const row of listings) {
    const point = byDay.get(row.day);
    if (!point) continue;
    point.views = (point.views ?? 0) + row.views;
    if (row.type === "hotel") {
      point.hotelViews += row.views;
      point.clickouts += row.clickouts;
      point.streams.affiliate = (point.streams.affiliate ?? 0) + row.referralCents;
      point.total += row.referralCents;
    } else if (bookingKindFor(row)) {
      point.bookableViews += row.views;
      point.bookings += row.bookings;
      point.streams.commission = (point.streams.commission ?? 0) + row.commissionCents;
      point.total += row.commissionCents;
    }
  }
  const rows = conn
    .prepare(
      `SELECT day, 'ads' stream, SUM(spend_cents) cents FROM campaign_daily WHERE day >= @start AND day < @end GROUP BY day
       UNION ALL SELECT substr(created_at, 1, 10), stream, SUM(amount_cents) FROM invoices
         WHERE created_at >= @start AND created_at < @end GROUP BY substr(created_at, 1, 10), stream`
    )
    .all(period) as { day: string; stream: RevenueStream; cents: number }[];
  for (const { day, stream, cents } of rows) {
    const point = byDay.get(day);
    if (!point) continue;
    point.streams[stream] = (point.streams[stream] ?? 0) + cents;
    point.total += cents;
  }
  return [...byDay.values()];
}

/** The demo example and the admin dashboard use the same amounts and coverage. */
export function revenueSummary(days: RevenueDay[]) {
  const total = days.reduce((sum, d) => sum + d.total, 0);
  const listingDays = days.filter((d) => d.views !== null).length;
  const streams: RevenueStream[] = ["commission", "affiliate", "ads", "business", "api", "subscriptions"];
  const byStream = streams.map((k) => {
    const cents = days.reduce((sum, d) => sum + (d.streams[k] ?? 0), 0);
    const missing = (k === "affiliate" || k === "commission") && days.every((d) => d.streams[k] === undefined);
    return { k, cents, missing, pct: total ? (cents / total) * 100 : 0 };
  });
  const activity = {
    views: days.reduce((n, d) => n + (d.views ?? 0), 0),
    hotelViews: days.reduce((n, d) => n + d.hotelViews, 0),
    clickouts: days.reduce((n, d) => n + d.clickouts, 0),
    referralCents: days.reduce((n, d) => n + (d.streams.affiliate ?? 0), 0),
    bookableViews: days.reduce((n, d) => n + d.bookableViews, 0),
    bookings: days.reduce((n, d) => n + d.bookings, 0),
    commissionCents: days.reduce((n, d) => n + (d.streams.commission ?? 0), 0),
    listingDays,
    hotelDays: days.filter((d) => d.streams.affiliate !== undefined).length,
    bookableDays: days.filter((d) => d.streams.commission !== undefined).length,
  };
  return { total, listingDays, byStream, activity };
}

export function revenueWindow(days: 30 | 90) {
  const period = reportingPeriod(days);
  const history = revenueByDay({ start: addDays(period.start, -days), end: period.end });
  const series = history.slice(days);
  const current = revenueSummary(series);
  const previous = revenueSummary(history.slice(0, days));
  const complete = current.listingDays === days;
  const growth = complete && previous.listingDays === days && previous.total > 0
    ? ((current.total - previous.total) / previous.total) * 100
    : null;
  const annualised = complete ? Math.round((current.total / days) * 365) : null;
  return { period, series, ...current, previous, growth, annualised };
}

/** Monthly recurring revenue from active subscriptions, by product. */
export function mrr() {
  const rows = db()
    .prepare("SELECT product, interval, COUNT(*) n, SUM(price_cents) cents FROM subscriptions WHERE status = 'active' GROUP BY product, interval")
    .all() as { product: keyof typeof PRODUCTS; interval: "month" | "year"; n: number; cents: number }[];
  const byProduct = new Map<string, { product: string; name: string; subscriptions: number; mrrCents: number }>();
  for (const r of rows) {
    const cur = byProduct.get(r.product) || { product: r.product, name: PRODUCTS[r.product]?.name ?? r.product, subscriptions: 0, mrrCents: 0 };
    cur.subscriptions += r.n;
    cur.mrrCents += r.interval === "year" ? Math.round(r.cents / 12) : r.cents;
    byProduct.set(r.product, cur);
  }
  const list = [...byProduct.values()].sort((a, b) => b.mrrCents - a.mrrCents);
  return { list, totalCents: list.reduce((s, x) => s + x.mrrCents, 0) };
}

/** Opening and closing balances are measured just before each UTC boundary. */
export function subscriptionMovement(period: Period) {
  return db()
    .prepare(
      `WITH plus AS (
         SELECT started_at, cancel_at_period_end, canceled_at,
                CASE WHEN status = 'canceled' THEN current_period_end END expiry
         FROM subscriptions WHERE product = 'plus' AND started_at < @end
       )
       SELECT COUNT(*) FILTER (WHERE started_at >= @start) started,
         COUNT(*) FILTER (WHERE expiry >= @start AND expiry < @end) ended,
         COUNT(*) FILTER (WHERE cancel_at_period_end = 1 AND canceled_at < @end AND (expiry IS NULL OR expiry >= @end)) pending,
         COUNT(*) FILTER (WHERE started_at < @start AND (expiry IS NULL OR expiry >= @start)) opening,
         COUNT(*) FILTER (WHERE started_at < @start AND (expiry IS NULL OR expiry >= @end)) retained
       FROM plus`
    )
    .get(period) as { started: number; ended: number; pending: number; opening: number; retained: number };
}

/** Only show an age when every subscription in that start month has reached it. */
export function plusCohorts(asOf = new Date()) {
  return db()
    .prepare(
      `WITH plus AS (
         SELECT substr(started_at, 1, 7) month, unixepoch(@asOf) - unixepoch(started_at) age,
                CASE WHEN status = 'canceled' THEN unixepoch(current_period_end) - unixepoch(started_at) END lifetime
         FROM subscriptions
         WHERE product = 'plus' AND started_at BETWEEN date(@asOf, 'start of month', '-11 months') AND datetime(@asOf)
       )
       SELECT month, COUNT(*) starts,
          CASE WHEN MIN(age) >= 30*86400 THEN COUNT(*) FILTER (WHERE lifetime IS NULL OR lifetime > 30*86400) END day30,
          CASE WHEN MIN(age) >= 60*86400 THEN COUNT(*) FILTER (WHERE lifetime IS NULL OR lifetime > 60*86400) END day60,
          CASE WHEN MIN(age) >= 90*86400 THEN COUNT(*) FILTER (WHERE lifetime IS NULL OR lifetime > 90*86400) END day90
       FROM plus GROUP BY month ORDER BY month DESC`
    )
    .all({ asOf: asOf.toISOString() }) as { month: string; starts: number; day30: number | null; day60: number | null; day90: number | null }[];
}

export function topEarners(period: Period, limit = 8) {
  return db()
    .prepare(
      `SELECT p.id, p.slug, p.name, p.type, d.name AS destination, SUM(pd.clickout_cents + pd.commission_cents) cents, SUM(pd.clickouts) clickouts, SUM(pd.bookings) bookings
       FROM place_daily pd JOIN places p ON p.id = pd.place_id JOIN destinations d ON d.id = p.destination_id
       WHERE pd.day >= @start AND pd.day < @end GROUP BY p.id HAVING cents > 0 ORDER BY cents DESC, p.id LIMIT @limit`
    )
    .all({ ...period, limit }) as { id: number; slug: string; name: string; type: PlaceType; destination: string; cents: number; clickouts: number; bookings: number }[];
}

export function partnerSplit(period: Period) {
  const rows = db()
    .prepare(
      `WITH events AS (
         SELECT c.partner, c.revenue_cents, substr(c.created_at, 1, 10) day
         FROM clickouts c JOIN places p ON p.id = c.place_id
         WHERE p.type = 'hotel' AND c.created_at >= @start AND c.created_at < @end
       )
       SELECT partner, COUNT(*) clicks, COUNT(*) FILTER (WHERE revenue_cents > 0) paid, SUM(revenue_cents) cents,
              (SELECT COUNT(DISTINCT day) FROM events) loggedDays
       FROM events GROUP BY partner ORDER BY cents DESC, partner`
    )
    .all(period) as { partner: string; clicks: number; paid: number; cents: number; loggedDays: number }[];
  return { rows, loggedDays: rows[0]?.loggedDays ?? 0 };
}

export function recentBookings(period: Period, limit = 8) {
  return db()
    .prepare(
      `SELECT b.ref, b.date, b.party, b.total_cents totalCents,
              CASE WHEN b.status = 'confirmed' THEN b.commission_cents ELSE 0 END commissionCents,
              b.status, b.created_at createdAt, p.name, p.slug
       FROM bookings b JOIN places p ON p.id = b.place_id
       WHERE b.created_at >= @start AND b.created_at < @end ORDER BY b.created_at DESC, b.id DESC LIMIT @limit`
    )
    .all({ ...period, limit }) as { ref: string; date: string; party: number; totalCents: number; commissionCents: number; status: string; createdAt: string; name: string; slug: string }[];
}

/** Estimate from logged Claude tokens and configured rates, excluding local compute. */
export function aiCostEstimate(period: Period) {
  const inRate = Number(process.env.AI_COST_INPUT_PER_MTOK || 4);
  const outRate = Number(process.env.AI_COST_OUTPUT_PER_MTOK || 20);
  const r = db()
    .prepare(
      `SELECT COUNT(*) calls, COUNT(*) FILTER (WHERE provider = 'claude') claudeCalls,
              COALESCE(SUM(input_tokens) FILTER (WHERE provider = 'claude'), 0) input,
              COALESCE(SUM(output_tokens) FILTER (WHERE provider = 'claude'), 0) output
       FROM ai_events WHERE created_at >= @start AND created_at < @end`
    )
    .get(period) as { calls: number; claudeCalls: number; input: number; output: number };
  const cents = ((r.input / 1e6) * inRate + (r.output / 1e6) * outRate) * 100;
  return { ...r, cents: Number.isFinite(cents) && inRate >= 0 && outRate >= 0 ? cents : null, inRate, outRate };
}
