import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type PointerEvent } from "react";
import { daysBetween, shiftDate } from "@/lib/calendar";
import { fetchTimeline } from "@/lib/api/event-client";
import type { EventListQueryParams } from "@/lib/api/event-query-builder";
import { eventCountLabel, formatEventDateOnly } from "@/lib/formatters";

type Range = { from: string; to: string };
type Bucket = "day" | "week" | "month";

export function binSize(days: number): Bucket {
  return days <= 123 ? "day" : days <= 730 ? "week" : "month";
}

// Keep missing dates and partial first/last weeks at their calendar positions.
export function timelineBins(
  { from, to }: Range,
  unit: Bucket,
  rows: { bucket: string; count: number }[],
) {
  const counts = new Map(rows.map(({ bucket, count }) => [bucket, count]));
  const bins = [];
  let start = from;
  while (start <= to) {
    const date = new Date(start);
    const key =
      unit === "month"
        ? start.slice(0, 7)
        : unit === "week"
          ? shiftDate(start, -((date.getUTCDay() + 6) % 7))
          : start;
    const next =
      unit === "month"
        ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString().slice(0, 10)
        : shiftDate(key, unit === "week" ? 7 : 1);
    const end = next > to ? to : shiftDate(next, -1);
    bins.push({ start, end, count: counts.get(key) ?? 0, days: daysBetween(start, end) + 1 });
    start = next;
  }
  return bins;
}

export function TimelineHistogram({
  filters,
  viewport,
  selection,
  day,
  onSelect,
}: {
  filters: EventListQueryParams;
  viewport: Range;
  selection: Range;
  day?: string;
  onSelect: (range: Range) => void;
}) {
  const days = daysBetween(viewport.from, viewport.to) + 1;
  const unit = binSize(days);
  const query = { ...filters, ...viewport };
  const [hover, setHover] = useState<string>();
  const [brush, setBrush] = useState<Range>();
  const anchor = useRef<number | null>(null);
  const active = brush ?? selection;
  const { data, isError, refetch } = useQuery({
    queryKey: ["timeline", query, unit],
    queryFn: ({ signal }) => fetchTimeline(query, unit, signal),
    staleTime: 300_000,
  });
  if (isError)
    return (
      <button className="h-full text-sm text-primary" onClick={() => void refetch()}>
        Chart unavailable · Retry
      </button>
    );
  if (!data)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading timeline…
      </p>
    );
  const bins = timelineBins(viewport, unit, data.buckets);
  const max = Math.max(...bins.map((bin) => bin.count));
  const step = Math.max(1, Math.ceil(max / 4));
  const ceiling = step * Math.min(max, 4);
  function drag(event: PointerEvent<HTMLDivElement>) {
    if (anchor.current === null) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const offset = Math.max(0, Math.min(days - 1, Math.floor((days * (event.clientX - left)) / width)));
    const target = shiftDate(viewport.from, offset);
    const index = bins.findIndex((bin) => bin.end >= target);
    const range = {
      from: bins[Math.min(index, anchor.current)].start,
      to: bins[Math.max(index, anchor.current)].end,
    };
    setBrush(range);
    setHover(bins[index].start);
    return range;
  }
  const firstSelected = bins.findIndex((bin) => bin.end >= selection.from);
  return (
    <div
      className="flex h-full touch-none items-end"
      onPointerMove={drag}
      onPointerCancel={() => {
        anchor.current = null;
        setBrush(undefined);
        setHover(undefined);
      }}
      onPointerUp={(event) => {
        const range = drag(event);
        anchor.current = null;
        setBrush(undefined);
        setHover(undefined);
        if (range) onSelect(range);
      }}
      role="group"
      aria-label={`Events with observations per ${unit} (UTC)`}
    >
      {max > 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-full mr-2 hidden flex-col justify-between text-right text-xs tabular-nums text-muted-foreground sm:flex"
        >
          {Array.from({ length: Math.min(max, 4) + 1 }, (_, i) => (
            <span key={i}>{(ceiling - i * step).toLocaleString("en-US", { notation: "compact" })}</span>
          ))}
        </div>
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 bg-primary/10"
        style={{
          left: `${(100 * daysBetween(viewport.from, active.from)) / days}%`,
          width: `${(100 * (daysBetween(active.from, active.to) + 1)) / days}%`,
        }}
      />
      {!max && (
        <span className="pointer-events-none absolute inset-0 grid place-content-center text-sm text-muted-foreground">
          No observations in this period
        </span>
      )}
      {bins.map(({ start, end, count, days: weight }, i) => {
        const selected = end >= active.from && start <= active.to;
        const current = day && day >= start && day <= end;
        const label = `${formatEventDateOnly(start)}${start === end ? "" : " – " + formatEventDateOnly(end)} · ${eventCountLabel(count)}`;
        const index = daysBetween(viewport.from, start) / days;
        return (
          <button
            key={start}
            aria-label={label}
            aria-current={current ? "date" : undefined}
            tabIndex={i === firstSelected ? 0 : -1}
            onKeyDown={(event) => {
              const button = event.currentTarget;
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                const next =
                  event.key === "ArrowRight" ? button.nextElementSibling : button.previousElementSibling;
                if (next instanceof HTMLButtonElement) next.focus();
              }
            }}
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              anchor.current = i;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onMouseEnter={() => setHover(start)}
            onMouseLeave={() => setHover(undefined)}
            onFocus={() => setHover(start)}
            onBlur={() => setHover(undefined)}
            onClick={(event) => {
              if (event.detail === 0) onSelect({ from: start, to: end });
            }}
            className="group flex h-full items-end justify-center hover:bg-white/10 aria-[current=date]:bg-primary/30"
            style={{ width: `${(weight / days) * 100}%` }}
          >
            <span
              className={`w-[64%] rounded-t-[1px] group-hover:bg-white ${current ? "bg-white" : selected ? "bg-primary" : "bg-[#526d65]"}`}
              style={{ height: count ? `max(2px, ${(100 * count) / ceiling}%)` : 0 }}
            />
            {hover === start && (
              <span
                className="pointer-events-none absolute bottom-full z-10 max-w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                style={{ left: `${index * 100}%`, transform: `translateX(-${index * 100}%)` }}
              >
                {label}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
