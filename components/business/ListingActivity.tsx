import { MousePointerClick, ShoppingBag } from "lucide-react";
import type { revenueSummary } from "@/lib/data/revenue";
import { formatCents } from "@/lib/plans";
import { formatNumber } from "@/lib/utils";

type Props = {
  activity: ReturnType<typeof revenueSummary>["activity"];
  days: number;
};

export function ListingActivity({ activity, days }: Props) {
  const journeys = [
    {
      Icon: MousePointerClick, title: "Hotel referrals", views: activity.hotelViews, label: "Click-outs",
      count: activity.clickouts, covered: activity.hotelDays, cents: activity.referralCents,
      note: "Book Direct earns no fee. The daily count filters repeat clicks within 30 minutes. We can’t see whether a traveler booked with a partner.",
    },
    {
      Icon: ShoppingBag, title: "On-site reservations", views: activity.bookableViews, label: "Net bookings",
      count: activity.bookings, covered: activity.bookableDays, cents: activity.commissionCents,
      note: "Only tours, paid attractions and restaurants take reservations. Cancellations reverse the count and commission on the original booking day.",
    },
  ];

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {journeys.map(({ Icon, title, views, count, label, covered, cents, note }) => (
        <div key={title} className="card min-w-0 p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <Icon aria-hidden="true" className="size-4 text-brand-600 dark:text-brand-400" /> {title}
          </h3>
          <p className="mt-1 text-xs text-muted">{covered} of {days} days with eligible listing data</p>
          {covered ? (
            <dl className="mt-4 grid grid-cols-2 gap-3 tabular-nums">
              {[
                ["Eligible views", formatNumber(views)],
                [label, formatNumber(count)],
                [`${label} per 100 views`, views ? ((count / views) * 100).toFixed(2) : "No views"],
                ["Fees per 100 views", views ? formatCents((cents / views) * 100, { decimals: true }) : "No views"],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt className="text-xs text-muted">{name}</dt>
                  <dd className="mt-1 font-display text-xl font-semibold [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="mt-4 text-sm">No data for this journey.</p>}
          <p className="mt-3 text-xs leading-relaxed text-muted">{note}</p>
        </div>
      ))}
    </div>
  );
}
