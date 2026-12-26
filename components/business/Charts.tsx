import type { revenueByDay } from "@/lib/data/revenue";
import { STREAM_LABELS, type RevenueStream } from "@/lib/plans";
import { cn, formatDate } from "@/lib/utils";

/** Lightweight bar chart (server-rendered, no JS). Optional second series is drawn as an inner bar. */
export function MiniBars({
  data,
  height = 140,
  color = "bg-brand-500/80",
  overlayColor = "bg-coral-500",
  format = (n: number) => n.toLocaleString("en-US"),
  className,
}: {
  data: { label: string; value: number; overlay?: number }[];
  height?: number;
  color?: string;
  overlayColor?: string;
  format?: (n: number) => string;
  className?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className={cn("flex items-end gap-[2px]", className)} style={{ height }} role="img" aria-label="Chart">
      {data.map((d) => (
        <div key={d.label} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.label}: ${format(d.value)}${d.overlay != null ? ` · ${format(d.overlay)}` : ""}`}>
          <div className={cn("relative w-full rounded-t-[3px] transition-opacity group-hover:opacity-80", color)} style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 2 : 0 }}>
            {d.overlay != null && d.value > 0 && <div className={cn("absolute inset-x-0 bottom-0 rounded-t-[3px]", overlayColor)} style={{ height: `${Math.min(100, (d.overlay / d.value) * 100)}%` }} />}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DayAxis({ days }: { days: string[] }) {
  if (!days.length) return null;
  const pick = [days[0], days[Math.floor(days.length / 2)], days[days.length - 1]];
  return (
    <div className="mt-1 flex justify-between text-[10px] text-muted">
      {pick.map((d, i) => (
        <span key={i}>{formatDate(d, { month: "short", day: "numeric" })}</span>
      ))}
    </div>
  );
}

/** The table makes the same daily amounts available without hover or color. */
export function StackedBars({ days, streams }: { days: ReturnType<typeof revenueByDay>; streams: RevenueStream[] }) {
  const max = Math.max(0, ...days.map((d) => d.total));
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const rows = days.map((d) => ({
    day: d.day,
    total: d.views === null && !Object.keys(d.streams).length ? "No data" : usd.format(d.total / 100),
    cells: streams.map((key) => {
      const cents = d.streams[key] ?? 0;
      const missing = d.streams[key] === undefined && (key === "affiliate" || key === "commission");
      return { key, cents, amount: missing ? "No data" : usd.format(cents / 100) };
    }),
  }));
  return (
    <>
      {!max ? <p className="text-sm text-muted">No revenue recorded in this period.</p> : <div aria-hidden="true">
        <div className="flex h-[180px] items-end gap-px sm:gap-0.5">
          {rows.map((d) => (
            <div
              key={d.day}
              className="flex h-full flex-1 flex-col-reverse"
              title={`${d.day} · ${d.total}\n${d.cells.map((c) => `${STREAM_LABELS[c.key].label} ${c.amount}`).join("\n")}`}
            >
              {d.cells.map(({ key, cents }) => cents > 0 && (
                <div key={key} style={{ height: `${(cents / max) * 100}%`, background: STREAM_LABELS[key].color }} className="w-full last:rounded-t-[3px]" />
              ))}
            </div>
          ))}
        </div>
        <DayAxis days={days.map((d) => d.day)} />
      </div>}
      <details className="mt-4 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Daily amounts in USD</summary>
        <div className="mt-2 max-h-80 overflow-auto" role="region" aria-label="Daily revenue table" tabIndex={0}>
          <table className="w-full min-w-[820px] text-right text-xs tabular-nums">
            <caption className="sr-only">Recorded revenue by day and stream in USD</caption>
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th scope="col" className="p-2 text-left">Date (UTC)</th>
                {streams.map((k) => <th key={k} scope="col" className="p-2">{STREAM_LABELS[k].label}</th>)}
                <th scope="col" className="p-2">Recorded total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <th scope="row" className="whitespace-nowrap p-2 text-left font-medium">{d.day}</th>
                  {d.cells.map((c) => <td key={c.key} className="p-2">{c.amount}</td>)}
                  <td className="p-2 font-semibold">{d.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export function Delta({ value, previous, invert = false }: { value: number; previous: number; invert?: boolean }) {
  if (!previous) return <span className="text-xs text-muted">new</span>;
  const pct = Math.round(((value - previous) / previous) * 100);
  const good = invert ? pct < 0 : pct >= 0;
  return (
    <span className={cn("text-xs font-semibold", good ? "text-brand-600 dark:text-brand-400" : "text-coral-600")}>
      {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}%
    </span>
  );
}
