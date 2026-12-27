import { writeFileSync } from "node:fs";
import { mock } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LogoMark } from "../components/layout/Logo";
import { planItinerary } from "../lib/ai/local/planner";
import { businessDirectoryStats } from "../lib/data/business";
import { siteStats } from "../lib/data/misc";
import { reportingPeriod, revenueByDay, revenueSummary, subscriptionMovement } from "../lib/data/revenue";
import { openDatabase } from "../lib/db";
import { formatCents, STREAM_LABELS, type RevenueStream } from "../lib/plans";
import { todayIso } from "../lib/pricing";
import { seedDatabase } from "../lib/seed";
import { loadPlannerData } from "../lib/seed/demo";
import { formatDate, formatNumber, formatUsd } from "../lib/utils";

function demoReport() {
  const period = reportingPeriod(30);
  const { byStream, activity } = revenueSummary(revenueByDay(period));
  return {
    start: period.start,
    through: todayIso(),
    reviews: siteStats().reviews,
    claimed: businessDirectoryStats().claimed,
    activity,
    plus: subscriptionMovement(period),
    cents: Object.fromEntries(byStream.map(({ k, cents }) => [k, cents])) as Record<RevenueStream, number>,
  };
}

function weekendGuide(conn: ReturnType<typeof openDatabase>) {
  const destinations = conn.prepare("SELECT slug FROM destinations ORDER BY slug").all() as { slug: string }[];
  const trips = destinations.map(({ slug }) => {
    const data = loadPlannerData(conn, slug);
    if (!data) throw new Error(`Missing destination: ${slug}`);
    const plan = planItinerary({
      destinationSlug: slug, days: 2, travelers: 2, budget: "midrange", pace: "relaxed",
      interests: ["art", "food", "architecture"], tripType: "couples",
    }, data.dest, data.places);
    const days = plan.days.map((d) => d.stops.filter((s) => s.kind === "place").map((s) => {
      const place = data.places.find((p) => p.id === s.placeId);
      if (!place) throw new Error(`Missing stop in ${slug}`);
      return place.name.replaceAll("|", "\\|") + (place.type === "experience" ? " (demo tour)" : "");
    }).join(" → "));
    return { name: data.dest.name, cost: plan.estimatedCostUsd, days };
  }).sort((a, b) => a.cost.total - b.cost.total);

  return [
    "# A weekend for two", "",
    `Compare ${trips.length} destinations with the same request to Wayfarer’s local planner. Two travelers have two days and one night, a mid-range budget and a relaxed pace. They like art, food and architecture.`, "",
    "**Simulated trips in USD.** The totals cover both travelers and exclude flights. Prices and tours are fictional. Check opening hours, transport and availability before making real plans.", "",
    "[Compare routes](#routes) · [See the cost breakdown](#costs-for-two) · [Back to Wayfarer](../../README.md)", "",
    "## Routes", "",
    "Read each day from left to right. The table shows sights and tours in the planner’s order. Meals and lodging are included in the budget below.", "",
    "| Destination | Total for two | Day 1 | Day 2 |", "|---|---:|---|---|",
    ...trips.map(({ name, cost, days }) => `| ${name} | ${formatUsd(cost.total)} | ${days[0]} | ${days[1]} |`), "",
    "## Costs for two", "",
    "| Destination | Lodging | Food | Activities | Local transport | Total |", "|---|---:|---:|---:|---:|---:|",
    ...trips.map(({ name, cost }) => `| ${name} | ${[cost.lodging, cost.food, cost.activities, cost.transport, cost.total].map((n) => formatUsd(n)).join(" | ")} |`), "",
    "The [local planner](../../lib/ai/local/planner.ts) ranks and groups places from the [destination files](../source/destinations) and seeded reviews. Its transport estimate uses the same number of rides in each city. This example uses no live weather or exchange rates.", "",
    "[Back to routes](#routes) · [Reproduce the example](../../scripts/demo-report.tsx)", "",
  ].join("\n");
}

function revenueGraphic({ activity: a, cents, start, through }: ReturnType<typeof demoReport>) {
  const total = Object.values(cents).reduce((sum, n) => sum + n, 0);
  const sources = (Object.keys(cents) as RevenueStream[]).sort((x, y) => cents[y] - cents[x]);
  const journeys = [
    ["Hotel referrals", a.hotelViews, a.clickouts, "click-outs", a.referralCents, STREAM_LABELS.affiliate.color],
    ["On-site reservations", a.bookableViews, a.bookings, "net bookings", a.commissionCents, STREAM_LABELS.commission.color],
  ] as const;
  const period = `${formatDate(start)} – ${formatDate(through)} UTC`;
  const svg = (
    <svg xmlns="http://www.w3.org/2000/svg" width="920" height="572" viewBox="0 0 920 572" role="img" aria-labelledby="title description" fontFamily="Arial, Helvetica, sans-serif" fill="#101a17" fontSize="18">
      <title id="title">{`Wayfarer simulated marketplace, ${period}`}</title>
      <desc id="description">
        {journeys.map(([name, views, count, label, fees]) => `${name} earned ${formatCents(fees)} from ${formatNumber(count)} ${label} across ${formatNumber(views)} eligible views. `)}
        {sources.map((key) => `${STREAM_LABELS[key].label} earned ${formatCents(cents[key])}. `)}
      </desc>
      <rect width="920" height="572" rx="18" fill="#faf8f4" />
      <path d="M0 18 Q0 0 18 0 H902 Q920 0 920 18 V88 H0Z" fill="#11463b" />
      <svg x="30" y="21" width="46" height="46"><LogoMark /></svg>
      <text x="90" y="54" fontFamily="Georgia, serif" fontSize="32" fontWeight="bold" fill="#fff">Wayfarer marketplace</text>
      <text x="884" y="35" textAnchor="end" fontSize="14" fontWeight="bold" letterSpacing="2" fill="#aeead4">SIMULATED DATA</text>
      <text x="884" y="62" textAnchor="end" fill="#fff">{period}</text>
      <g fontSize="16" fontWeight="bold" fill="#43534d" textAnchor="end">
        <text x="36" y="128" textAnchor="start">Journey</text>
        <text x="348" y="128">Eligible views</text>
        <text x="536" y="128">Actions</text>
        <text x="714" y="128">Actions / 100 views</text>
        <text x="884" y="128">Fees / 100 views</text>
      </g>
      {journeys.map(([name, views, count, label, fees, color], i) => (
        <g key={name} transform={`translate(0 ${169 + 41 * i})`} textAnchor="end">
          <rect x="36" y="-15" width="5" height="19" rx="2" fill={color} />
          <text x="52" textAnchor="start" fontWeight="bold">{name}</text>
          <text x="348">{formatNumber(views)}</text>
          <text x="536">{formatNumber(count)} {label}</text>
          <text x="714">{views ? (count / views * 100).toFixed(2) : "—"}</text>
          <text x="884" fontWeight="bold">{views ? formatCents(fees / views * 100, { decimals: true }) : "—"}</text>
        </g>
      ))}
      <path d="M36 238 H884 M36 515 H884" stroke="#d3cbbd" />
      <text x="36" y="279" fontFamily="Georgia, serif" fontSize="26" fontWeight="bold">Revenue by source</text>
      <text x="884" y="279" textAnchor="end" fontSize="24" fontWeight="bold">{formatCents(total)}</text>
      {sources.map((key, i) => {
        const share = total ? cents[key] / total : 0;
        const { label, color } = STREAM_LABELS[key];
        return (
          <g key={key} transform={`translate(0 ${319 + 34 * i})`}>
            <text x="36">{label}</text>
            <rect x="293" y="-12" width="333" height="12" rx="3" fill="#e7e4dc" />
            <rect x="293" y="-12" width={(share * 333).toFixed(2)} height="12" rx="3" fill={color} />
            <text x="781" textAnchor="end">{formatCents(cents[key], { decimals: true })}</text>
            <text x="884" textAnchor="end" fontWeight="bold">{(share * 100).toFixed(1)}%</text>
          </g>
        );
      })}
      <text x="36" y="550" fontSize="16" fill="#43534d">Source · Wayfarer demo seed · {a.listingDays} days of listing data · USD</text>
      <text x="884" y="550" fontSize="16" textAnchor="end" fill="#43534d">A click doesn’t confirm a hotel stay.</text>
    </svg>
  );
  return renderToStaticMarkup(svg).replaceAll("</g>", "</g>\n") + "\n";
}

/** Rebuild the public examples only from a new, isolated seed. */
export function demoFiles() {
  if (globalThis.__wayfarerDb) throw new Error("Generate the demo report in a fresh process");
  const timezone = process.env.TZ;
  const conn = openDatabase(":memory:");
  globalThis.__wayfarerDb = conn;
  process.env.TZ = "UTC";
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-06-30T23:59:59Z") });
  try {
    seedDatabase(conn);
    const report = demoReport();
    return {
      "demo-report.json": JSON.stringify(report, null, 2) + "\n",
      "demo-report.svg": revenueGraphic(report),
      "weekends.md": weekendGuide(conn),
    };
  } finally {
    mock.timers.reset();
    conn.close();
    globalThis.__wayfarerDb = undefined;
    if (timezone === undefined) delete process.env.TZ;
    else process.env.TZ = timezone;
  }
}

if (require.main === module) {
  for (const [file, content] of Object.entries(demoFiles())) writeFileSync(`data/generated/${file}`, content);
}
