import { Ban, BedDouble, Building2, Code2, Crown, HandCoins, Megaphone, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ListingActivity } from "@/components/business/ListingActivity";
import example from "@/data/generated/demo-report.json";
import { COMMISSION, PRODUCTS, STREAM_LABELS, formatCents, hotelCpcRangeCents } from "@/lib/plans";
import { formatDate, formatNumber, pluralize } from "@/lib/utils";

export const metadata: Metadata = {
  title: "How Wayfarer makes money",
  description: "How the Wayfarer demo models travel revenue and keeps rankings and AI answers independent.",
};

const STREAMS: { id: string; icon: typeof BedDouble; title: string; body: React.ReactNode }[] = [
  {
    id: "partners",
    icon: BedDouble,
    title: "Hotel booking partners",
    body: (
      <>
        Hotel pages sort partner offers by price. The demo assigns each eligible click a fee between{" "}
        {formatCents(hotelCpcRangeCents().min, { decimals: true })} and {formatCents(hotelCpcRangeCents().max, { decimals: true })} depending on the hotel&apos;s price level and the partner. The
        fee doesn&apos;t change the order, and hotels on Business Insights can show a commission-free Book Direct link right alongside.
      </>
    ),
  },
  {
    id: "bookings",
    icon: Ticket,
    title: "Tours, tickets and tables",
    body: (
      <>
        Confirmed tours and tickets earn a simulated commission of {Math.round(COMMISSION.experienceRate * 100)}% of the booking value. Restaurant reservations earn{" "}
        {formatCents(COMMISSION.restaurantPerCoverCents, { decimals: true })} per guest booked. Canceling reverses the commission.
      </>
    ),
  },
  {
    id: "sponsored",
    icon: Megaphone,
    title: "Sponsored listings",
    body: (
      <>
        Businesses rated 3.5★ or higher can pay per click to appear in one clearly labelled “Sponsored” slot above city rankings and in matching searches. Sponsored slots
        never move the organic list, never appear inside AI answers or itineraries, and are switched off for Plus members.
      </>
    ),
  },
  {
    id: "business",
    icon: Building2,
    title: "Business subscriptions",
    body: (
      <>
        Owners can claim their listing for free. Paid plans ({formatCents(PRODUCTS.business_insights.monthlyCents)} and {formatCents(PRODUCTS.business_pro.monthlyCents)} a month) add analytics, AI review insights,
        AI-drafted replies and competitor benchmarks. None of it affects rankings or moderation.
      </>
    ),
  },
  {
    id: "plus",
    icon: Crown,
    title: "Wayfarer Plus",
    body: (
      <>
        Travelers who plan a lot can pay {formatCents(PRODUCTS.plus.monthlyCents, { decimals: true })}/month or {formatCents(PRODUCTS.plus.yearlyCents!, { decimals: true })}/year for unlimited AI planning, price-drop
        alerts, GPX export and no sponsored listings. Everything needed to research a trip stays free.
      </>
    ),
  },
  {
    id: "api",
    icon: Code2,
    title: "API & data",
    body: <>The developer API offers places data and AI review insights on a metered plan. We never sell personal data.</>,
  },
];

const NEVER = [
  "Sell rankings, awards, review scores or a place in an AI answer.",
  "Let anyone pay to remove, hide or reorder reviews.",
  "Give advertising or commission data to the concierge or the planner.",
  "Sort prices by the commission we earn.",
  "Sell your personal data or use it for third-party advertising.",
];

export default function HowWeMakeMoney() {
  const { activity, plus, cents } = example;
  const total = Object.values(cents).reduce((sum, amount) => sum + amount, 0);
  const mix = (Object.keys(cents) as (keyof typeof cents)[]).map((k) => ({ k, pct: total ? (cents[k] / total) * 100 : 0 }));
  const closing = plus.opening + plus.started - plus.ended;

  return (
    <div className="container-page max-w-4xl pt-12" lang="en">
      <div className="flex items-center gap-2 text-sm font-semibold text-brand-700 dark:text-brand-400">
        <HandCoins className="size-4" /> Transparency
      </div>
      <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">How Wayfarer makes money</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">
        This coursework demo models how a travel site could earn money from referrals, bookings, ads and subscriptions.
        Partners are fictional and no payments are collected.
      </p>

      <section id="example" className="mt-10 scroll-mt-24">
        <h2 className="font-display text-2xl font-semibold">A month in the travel marketplace</h2>
        <p className="mt-1 text-sm text-muted">
          Simulated example · {formatDate(example.start)} – {formatDate(example.through)} UTC.
          These figures come from a fixed demo dataset. Activity on this site never changes them.
        </p>
        <div className="card mt-4 p-5">
          <h3 className="flex flex-wrap justify-between gap-2 font-semibold">
            <span>Simulated revenue by source</span> <span>{formatCents(total)}</span>
          </h3>
          <div className="mt-3 flex h-4 overflow-hidden rounded-full" aria-hidden="true">
            {mix.map(({ k, pct }) => <div key={k} style={{ width: `${pct}%`, background: STREAM_LABELS[k].color }} />)}
          </div>
          <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {mix.map(({ k, pct }) => (
              <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt><span aria-hidden="true" className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: STREAM_LABELS[k].color }} />{STREAM_LABELS[k].label}</dt>
                <dd className="tabular-nums">{formatCents(cents[k])} <span className="text-muted">({pct.toFixed(1)}%)</span></dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="mt-6 leading-relaxed text-ink-2">
          The demo logged {formatNumber(activity.views)} listing views across {activity.listingDays} days. Only some pages offer each action.
          Comparing fees per 100 eligible views shows what each route earns, even when a traveler takes several actions.
        </p>
        <ListingActivity activity={activity} days={30} />
        <details className="card mt-4 p-5">
          <summary className="cursor-pointer font-semibold">Which Plus subscriptions count toward retention?</summary>
          <p className="mt-3 leading-relaxed text-ink-2">
            {formatNumber(plus.retained)} of the {formatNumber(plus.opening)} subscriptions active at the start stayed active through month-end
            {plus.opening > 0 && ` (${((plus.retained / plus.opening) * 100).toFixed(1)}% retention)`}.
            {" "}{pluralize(plus.started, "new subscription")} started and {formatNumber(plus.ended)} ended, leaving {formatNumber(closing)} active.
          </p>
          <p className="mt-2 text-sm text-muted">
            New starts are excluded from retention. The closing count includes {pluralize(plus.pending, "pending cancellation")} until the billing periods end.
          </p>
        </details>
      </section>

      <div className="mt-10 space-y-6">
        {STREAMS.map((s) => (
          <section key={s.id} id={s.id} className="flex scroll-mt-24 gap-4">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
              <s.icon className="size-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-semibold">{s.title}</h2>
              <p className="mt-1 leading-relaxed text-ink-2">{s.body}</p>
            </div>
          </section>
        ))}
      </div>

      <section className="mt-12 rounded-2xl border-2 border-coral-200 bg-coral-50/50 p-6 dark:border-coral-500/30 dark:bg-coral-500/5">
        <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
          <Ban className="size-5 text-coral-500" /> What we never do
        </h2>
        <ul className="mt-4 space-y-2">
          {NEVER.map((n) => (
            <li key={n} className="flex gap-2 text-ink-2">
              <span className="text-coral-500">✕</span> {n}
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-8 text-sm text-muted">
        More detail: <Link href="/trust" className="underline">Trust &amp; transparency report</Link> · <Link href="/legal/ai" className="underline">AI transparency</Link> ·{" "}
        <Link href="/legal/business-terms#ads" className="underline">Advertising policy</Link>
      </p>
    </div>
  );
}
