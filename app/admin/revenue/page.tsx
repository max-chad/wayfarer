import { ArrowLeft, Bot, Building2, Crown, DollarSign, Eye, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StackedBars } from "@/components/business/Charts";
import { ListingActivity } from "@/components/business/ListingActivity";
import { getCurrentUser } from "@/lib/auth";
import { sweepSubscriptions } from "@/lib/data/billing";
import { businessDirectoryStats } from "@/lib/data/business";
import { aiCostEstimate, mrr, partnerSplit, plusCohorts, recentBookings, revenueWindow, subscriptionMovement, topEarners } from "@/lib/data/revenue";
import { HOTEL_PARTNERS, STREAM_LABELS, formatCents } from "@/lib/plans";
import { formatDate, formatMonthYear, formatNumber, pluralize, TYPE_LABELS } from "@/lib/utils";

export const metadata: Metadata = { title: "Revenue", robots: { index: false } };

export default async function RevenuePage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/revenue");
  if (user.role !== "admin") redirect("/");
  const { days: d } = await searchParams;
  const days = d === "90" ? 90 : 30;

  sweepSubscriptions();
  const { period, series, total, listingDays, byStream, activity, previous, growth, annualised } = revenueWindow(days);
  const m = mrr();
  const plus = subscriptionMovement(period);
  const cohorts = plusCohorts();
  const top = topEarners(period);
  const partners = partnerSplit(period);
  const bookings = recentBookings(period);
  const ai = aiCostEstimate(period);
  const dir = businessDirectoryStats();
  const comparison = growth !== null
    ? `${growth > 0 ? "+" : ""}${growth.toFixed(1)}% vs prior ${days}d`
    : listingDays < days || previous.listingDays < days
      ? `Comparison unavailable · listing data on ${previous.listingDays}/${days} prior days and ${listingDays}/${days} current days`
      : "No prior revenue to compare";
  const metrics = [
    [DollarSign, "Demo revenue", formatCents(total), comparison],
    [TrendingUp, "Annualised run-rate", annualised === null ? "—" : formatCents(annualised), annualised === null ? "Incomplete listing history" : "Daily average × 365"],
    [Crown, "Current monthly recurring revenue", formatCents(m.totalCents), pluralize(m.list.reduce((s, x) => s + x.subscriptions, 0), "active subscription")],
    [Eye, "All listing views", listingDays ? formatNumber(activity.views) : "No data", `${listingDays} of ${days} days with listing data`],
  ] as const;

  return (
    <div className="container-page pt-10" lang="en">
      <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-muted hover:underline">
        <ArrowLeft className="size-3.5" /> Admin & moderation
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold">Revenue &amp; activity</h1>
          <p className="mt-1 text-muted">This demo combines simulated history with activity on this site. No real payments.</p>
          <p className="mt-2 text-sm font-medium">{formatDate(period.start)} – {formatDate(series[days - 1].day)} UTC · Today is still in progress.</p>
        </div>
        <nav className="flex gap-1" aria-label="Reporting period">
          {[30, 90].map((n) => (
            <Link key={n} href={`/admin/revenue?days=${n}`} className="chip" data-active={days === n} aria-current={days === n ? "page" : undefined}>
              {n} days
            </Link>
          ))}
        </nav>
      </div>

      <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(([Icon, label, value, note]) => (
          <div key={label} className="card p-4">
            <dt className="flex items-center gap-2 text-sm font-medium">
              <Icon aria-hidden="true" className="size-4 shrink-0 text-brand-600 dark:text-brand-400" /> {label}
            </dt>
            <dd className="mt-2 font-display text-2xl font-semibold">{value}</dd>
            <dd className="mt-1 text-xs text-muted">{note}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">Listing activity · {days}d</h2>
        <p className="mt-1 text-sm text-muted">Both rates use 100 views of eligible listings as their basis. One traveler can take several actions.</p>
        <ListingActivity activity={activity} days={days} />
      </section>

      <div className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Daily revenue by stream</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {byStream.map(({ k }) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: STREAM_LABELS[k].color }} /> {STREAM_LABELS[k].label}
              </span>
            ))}
          </div>
        </div>
        {listingDays < days && (
          <p className="mt-3 text-sm text-muted">
            Listing data is missing for {pluralize(days - listingDays, "day")}. Totals include only recorded amounts.
          </p>
        )}
        <div className="mt-4">
          <StackedBars days={series} streams={byStream.map(({ k }) => k)} />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="card p-5">
          <h2 className="font-semibold">Revenue mix · {days}d</h2>
          <div className="mt-4 space-y-3">
            {byStream.map(({ k, cents, pct, missing }) => (
              <div key={k}>
                <div className="flex flex-wrap justify-between gap-x-2 text-sm">
                  <span>{STREAM_LABELS[k].label}</span>
                  <span className="font-semibold">{missing ? "No data" : formatCents(cents)}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: STREAM_LABELS[k].color }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="font-semibold">Recurring revenue now</h2>
          <table className="mt-3 w-full text-sm tabular-nums">
            <caption className="sr-only">Active subscriptions and monthly recurring revenue by product</caption>
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="font-medium">Product</th>
                <th scope="col" className="px-2 text-right font-medium">Active</th>
                <th scope="col" className="text-right font-medium">MRR</th>
              </tr>
            </thead>
            <tbody>
              {!m.list.length && <tr><td colSpan={3} className="py-2 text-muted">No active subscriptions.</td></tr>}
              {m.list.map((x) => (
                <tr key={x.product} className="border-b border-line last:border-0">
                  <th scope="row" className="py-2 text-left font-normal">{x.name}</th>
                  <td className="p-2 text-right text-muted">{formatNumber(x.subscriptions)}</td>
                  <td className="py-2 text-right font-semibold">{formatCents(x.mrrCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">Annual prices are divided by 12. Active plans include those scheduled to end.</p>
        </div>

        <div className="card p-5">
          <h2 className="font-semibold">Plus subscriptions · {days}d</h2>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            {([
              ["Started", formatNumber(plus.started)],
              ["Ended", formatNumber(plus.ended)],
              ["Pending cancellations now", formatNumber(plus.pending)],
              ["Retention to date", plus.opening ? `${((plus.retained / plus.opening) * 100).toFixed(1)}%` : "—"],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl bg-surface-2 p-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-1 font-display text-xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            {plus.opening
              ? `${formatNumber(plus.retained)} of ${formatNumber(plus.opening)} subscriptions active at the start are still active.`
              : "No Plus subscriptions were active at the start."}{" "}
            New subscriptions don’t enter this group. A cancellation takes effect at the end of the billing period.
          </p>
        </div>
      </div>

      <section className="card mt-6 p-5">
        <h2 className="font-semibold">Plus retention by start month · last 12 calendar months</h2>
        <p className="mt-1 text-sm text-muted">
          Each row follows the same subscriptions from signup. A dash means some are still too new to measure at that age.
          A new subscription after a lapse counts as a new start. Deleted accounts drop out of the history.
        </p>
        <div className="mt-3 overflow-x-auto" role="region" aria-label="Plus retention by start month" tabIndex={0}>
          <table className="w-full min-w-[560px] text-right text-sm tabular-nums">
            <caption className="sr-only">Subscriptions still active after 30, 60 and 90 days, grouped by the UTC month they started</caption>
            <thead className="text-xs text-muted">
              <tr>
                <th scope="col" className="pb-2 text-left">Started (UTC)</th>
                <th scope="col" className="pb-2">Starts</th>
                {[30, 60, 90].map((n) => <th scope="col" key={n} className="pb-2">Day {n}</th>)}
              </tr>
            </thead>
            <tbody>
              {!cohorts.length && <tr><td colSpan={5} className="text-left text-muted">No Plus subscriptions started in this period.</td></tr>}
              {cohorts.map((c) => (
                <tr key={c.month} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-medium">{formatMonthYear(c.month)}</th>
                  <td>{formatNumber(c.starts)}</td>
                  {(["day30", "day60", "day90"] as const).map((key) => (
                    <td key={key}>{c[key] === null ? "—" : `${formatNumber(c[key])} (${((c[key] / c.starts) * 100).toFixed(1)}%)`}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card min-w-0 p-5">
          <h2 className="font-semibold">Top-earning places · {days}d</h2>
          <p className="mt-1 text-xs text-muted">Hotel click fees and on-site commissions only.</p>
          <div className="mt-3 overflow-x-auto" role="region" aria-label="Top-earning places" tabIndex={0}>
            <table className="w-full min-w-[400px] text-sm tabular-nums">
              <caption className="sr-only">Places ranked by click fees and booking commissions</caption>
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="pb-2 font-medium">Place</th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">Activity</th>
                  <th scope="col" className="pb-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {!top.length && <tr><td colSpan={3} className="py-2 text-muted">No listing revenue recorded.</td></tr>}
                {top.map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <th scope="row" className="py-2 text-left font-normal">
                      <Link href={`/place/${t.slug}`} className="hover:underline">{t.name}</Link>
                      <span className="block text-xs text-muted">{TYPE_LABELS[t.type].singular}, {t.destination}</span>
                    </th>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{t.type === "hotel" ? pluralize(t.clickouts, "click-out") : pluralize(t.bookings, "net booking")}</td>
                    <td className="py-2 text-right font-semibold">{formatCents(t.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="min-w-0 space-y-6">
          <div className="card p-5">
            <h2 className="font-semibold">Hotel click log · {days}d</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {partners.loggedDays} of {days} days have logged clicks. New demos seed 30 days of individual clicks.
              This log includes repeats, so it can differ from daily totals.
            </p>
            <div className="mt-3 overflow-x-auto" role="region" aria-label="Hotel click log" tabIndex={0}>
              <table className="w-full min-w-[330px] text-right text-sm tabular-nums">
                <caption className="sr-only">Individual hotel click records by partner</caption>
                <thead className="text-xs text-muted">
                  <tr>
                    <th scope="col" className="pb-2 text-left font-medium">Partner</th>
                    <th scope="col" className="pb-2 font-medium">All clicks</th>
                    <th scope="col" className="pb-2 font-medium">Paid clicks</th>
                    <th scope="col" className="pb-2 font-medium">Fees</th>
                  </tr>
                </thead>
                <tbody>
                  {!partners.rows.length && <tr><td colSpan={4} className="py-2 text-left text-muted">No hotel clicks logged.</td></tr>}
                  {partners.rows.map((p) => {
                    const info = HOTEL_PARTNERS.find((x) => x.key === p.partner);
                    return (
                      <tr key={p.partner} className="border-t border-line">
                        <th scope="row" className="py-2 text-left font-normal">
                          <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: info?.color || "#13866a" }} />
                          {info?.name ?? (p.partner === "direct" ? "Book Direct" : p.partner)}
                        </th>
                        <td>{formatNumber(p.clicks)}</td>
                        <td>{formatNumber(p.paid)}</td>
                        <td className="font-semibold">{formatCents(p.cents)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card p-5">
            <h2 className="flex items-center gap-2 font-semibold">
              <Building2 aria-hidden="true" className="size-4 text-brand-600 dark:text-brand-400" /> Business directory now
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {([
                ["Claimed listings", dir.claimed],
                ["Verified", dir.verified],
                ["Paid share of verified", dir.verified ? `${Math.round(((dir.insights + dir.pro) / dir.verified) * 100)}%` : "—"],
                ["Insights plans", dir.insights],
                ["Pro plans", dir.pro],
                ["Active ad campaigns", dir.activeCampaigns],
              ] as const).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="font-display text-xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      <div className="card mt-6 p-5">
        <h2 className="font-semibold">Latest booking records · {days}d</h2>
        <p className="mt-1 text-xs text-muted">Up to eight records created in this period. Most simulated reservations exist as daily totals only.</p>
        {bookings.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No booking records in this period.</p>
        ) : (
          <div className="mt-3 overflow-x-auto" role="region" aria-label="Latest booking records" tabIndex={0}>
            <table className="w-full min-w-[820px] text-left text-sm tabular-nums">
              <caption className="sr-only">Bookings by creation date, most recent first</caption>
              <thead className="text-xs text-muted">
                <tr>
                  <th scope="col" className="pb-2 font-medium">Reference</th>
                  <th scope="col" className="pb-2 font-medium">Created (UTC)</th>
                  <th scope="col" className="pb-2 font-medium">Place</th>
                  <th scope="col" className="pb-2 font-medium">Visit · guests</th>
                  <th scope="col" className="pb-2 font-medium">Status</th>
                  <th scope="col" className="pb-2 text-right font-medium">Order value</th>
                  <th scope="col" className="pb-2 text-right font-medium">Net commission</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.ref} className="border-t border-line">
                    <th scope="row" className="py-1.5 font-mono text-xs font-normal">{b.ref}</th>
                    <td className="py-1.5">{formatDate(b.createdAt.slice(0, 10))}</td>
                    <td className="max-w-[200px] py-1.5 pr-2">
                      <Link href={`/place/${b.slug}`} className="hover:underline">
                        {b.name}
                      </Link>
                    </td>
                    <td className="py-1.5 text-muted">
                      {formatDate(b.date)} · {b.party}
                    </td>
                    <td className="py-1.5 text-muted">{b.status}</td>
                    <td className="py-1.5 text-right">{b.totalCents ? formatCents(b.totalCents) : "—"}</td>
                    <td className="py-1.5 text-right font-semibold">{formatCents(b.commissionCents, { decimals: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card mt-6 p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <Bot aria-hidden="true" className="size-4 text-brand-600 dark:text-brand-400" /> Estimated AI cost · {days}d
        </h2>
        <p className="mt-2 text-sm text-muted">
          {pluralize(ai.calls, "logged AI event")} ({formatNumber(ai.claudeCalls)} via Claude).{" "}
          {!ai.input && !ai.output ? "No Claude token usage recorded." : ai.cents === null ? "Check the configured token rates." : (
            <>
              {formatNumber(ai.input)} input and {formatNumber(ai.output)} output tokens at ${ai.inRate} and ${ai.outRate} per million respectively cost about{" "}
              <strong className="text-ink">{ai.cents > 0 && ai.cents < 1 ? "<$0.01" : formatCents(ai.cents, { decimals: true })}</strong>
              {total > 0 && ` (${((ai.cents / total) * 100).toFixed(2)}% of demo revenue)`}.
            </>
          )}
        </p>
        <p className="mt-1 text-xs text-muted">Only logged Claude tokens are priced. Local compute is excluded. Demo revenue includes simulated history.</p>
      </div>
    </div>
  );
}
