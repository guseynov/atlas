"use client";

import { daysBetween, shiftDate } from "@/lib/calendar";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { CalendarDays, ChevronDown, Pause, Play, Square } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { EventListQueryParams } from "@/lib/api/event-query-builder";
import { binSize, TimelineHistogram } from "./timeline-histogram";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { formatEventDateOnly, formatEventRangeLabel } from "@/lib/formatters";
import { normalizeEventDateRange } from "@/lib/api/event-query-builder";

type TimelineRangeSliderProps = {
  domain: {
    from: string;
    to: string;
  };
  value: {
    from: string;
    to: string;
  };
  filters: EventListQueryParams;
  label: string;
  expanded: boolean;
  onExpand: () => void;
  day?: string;
  playing: boolean;
  onPlay: () => void;
  onStop: () => void;
  onChange: (range: { from: string; to: string }) => void;
};

export function TimelineRangeSlider({
  domain,
  value,
  filters,
  label,
  expanded,
  onExpand,
  day,
  playing,
  onPlay,
  onStop,
  onChange,
}: TimelineRangeSliderProps) {
  const [previous, setPrevious] = useState(value);
  const [localRange, setLocalRange] = useState(value);
  if (previous.from !== value.from || previous.to !== value.to) {
    setPrevious(value);
    setLocalRange(value);
  }

  const [activeHandle, setActiveHandle] = useState<"start" | "end" | null>(null);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const dragHandleRef = useRef<"start" | "end" | null>(null);
  const localRangeRef = useRef(value);
  useLayoutEffect(() => {
    localRangeRef.current = localRange;
  }, [localRange]);
  const totalDays = Math.max(1, daysBetween(domain.from, domain.to));
  const startIndex = toIndex(localRange.from, domain.from, totalDays);
  const endIndex = toIndex(localRange.to, domain.from, totalDays);
  const viewport = getTimelineViewport(domain, value);
  const viewportDays = Math.max(1, daysBetween(viewport.from, viewport.to));
  const viewportStartIndex = toIndex(localRange.from, viewport.from, viewportDays);
  const viewportEndIndex = toIndex(localRange.to, viewport.from, viewportDays);
  const overlapThreshold = Math.max(2, Math.round(viewportDays * 0.008));
  const handlesOverlap = viewportEndIndex - viewportStartIndex <= overlapThreshold;
  const startHandleTop = handlesOverlap ? 8 : 19;
  const endHandleTop = handlesOverlap ? 27 : 19;
  const leftEdge = (viewportStartIndex / (viewportDays + 1)) * 100;
  const rightEdge = ((viewportEndIndex + 1) / (viewportDays + 1)) * 100;

  const syncLocalRange = (range: { from: string; to: string }) => {
    const normalizedRange = normalizeEventDateRange(range.from, range.to);

    localRangeRef.current = normalizedRange;
    setLocalRange(normalizedRange);

    return normalizedRange;
  };

  const ticks = useMemo(() => {
    return [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const dayOffset = Math.round(viewportDays * ratio);
      const tickDate = toDateFromIndex(viewport.from, Math.min(dayOffset, viewportDays));

      return {
        label: formatTimelineTick(tickDate, viewportDays),
        offset: ratio * 100,
      };
    });
  }, [viewport.from, viewportDays]);

  const presets = [
    { label: "7D", days: 7 },
    { label: "30D", days: 30 },
    { label: "90D", days: 90 },
    { label: "1Y", days: 365 },
    { label: "All", days: totalDays + 1 },
  ] as const;

  const applyRangeUpdate = (range: { from: string; to: string }) => {
    syncLocalRange(range);
  };

  const commitRangeUpdate = () => {
    const normalizedRange = normalizeEventDateRange(
      localRangeRef.current.from,
      localRangeRef.current.to,
    );

    localRangeRef.current = normalizedRange;
    setLocalRange(normalizedRange);
    setActiveHandle(null);
    dragHandleRef.current = null;

    if (normalizedRange.from === value.from && normalizedRange.to === value.to) {
      return;
    }

    onChange(normalizedRange);
  };

  const commitExplicitRange = (range: { from: string; to: string }) => {
    const normalizedRange = syncLocalRange(range);

    setActiveHandle(null);
    dragHandleRef.current = null;

    if (normalizedRange.from === value.from && normalizedRange.to === value.to) {
      return;
    }

    onChange(normalizedRange);
  };

  const updateHandleFromClientX = (handle: "start" | "end", clientX: number) => {
    const slider = sliderRef.current;

    if (!slider) {
      return;
    }

    const nextIndex =
      toIndexFromClientX(clientX, slider.getBoundingClientRect(), viewportDays + 1) -
      (handle === "end" ? 1 : 0);

    if (handle === "start") {
      applyRangeUpdate({
        from: toDateFromIndex(viewport.from, clampNumber(nextIndex, 0, viewportEndIndex)),
        to: localRangeRef.current.to,
      });

      return;
    }

    applyRangeUpdate({
      from: localRangeRef.current.from,
      to: toDateFromIndex(viewport.from, clampNumber(nextIndex, viewportStartIndex, viewportDays)),
    });
  };

  const handlePointerDown = (handle: "start" | "end", event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragHandleRef.current = handle;
    setActiveHandle(handle);
    updateHandleFromClientX(handle, event.clientX);
  };

  const handlePointerMove = (handle: "start" | "end", event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragHandleRef.current !== handle) {
      return;
    }

    updateHandleFromClientX(handle, event.clientX);
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    commitRangeUpdate();
  };

  const handleKeyDown = (handle: "start" | "end", event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = handle === "start" ? startIndex : endIndex;
    let nextIndex = currentIndex;

    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        nextIndex -= 1;
        break;
      case "ArrowRight":
      case "ArrowUp":
        nextIndex += 1;
        break;
      case "PageDown":
        nextIndex -= 7;
        break;
      case "PageUp":
        nextIndex += 7;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = totalDays;
        break;
      default:
        return;
    }

    event.preventDefault();

    if (handle === "start") {
      commitExplicitRange({
        from: toDateFromIndex(domain.from, clampNumber(nextIndex, 0, endIndex)),
        to: localRange.to,
      });

      return;
    }

    commitExplicitRange({
      from: localRange.from,
      to: toDateFromIndex(domain.from, clampNumber(nextIndex, startIndex, totalDays)),
    });
  };

  const isPresetActive = (days: number) => {
    const presetFrom = toDateFromIndex(domain.from, Math.max(totalDays - days + 1, 0));

    return localRange.from === presetFrom && localRange.to === domain.to;
  };

  const rangeLabel = formatEventRangeLabel(localRange.from, localRange.to);
  return (
    <section
      aria-label="Event timeline"
      data-map-overlay="timeline"
      className="map-surface explore-timeline"
      data-expanded={expanded}
    >
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {expanded && (
          <h2 className="mr-2 hidden max-w-64 truncate border-r border-border pr-4 text-lg font-semibold lg:block">
            {label} by {binSize(viewportDays + 1)}
          </h2>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={playing ? "Pause playback" : "Play timeline"}
          className="size-9 shrink-0 text-primary"
          onClick={onPlay}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </Button>
        {day && (
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            aria-label="Stop playback"
            onClick={onStop}
          >
            <Square className="size-4" />
          </Button>
        )}
        <Popover>
          <PopoverTrigger
            className="timeline-date flex h-9 min-w-0 flex-1 items-center gap-2 text-sm tabular-nums hover:text-primary"
            aria-label={`Choose dates: ${rangeLabel}`}
          >
            <CalendarDays className="hidden size-4 shrink-0 text-primary sm:block" />
            <span className="truncate">{day ? formatEventDateOnly(day) : rangeLabel}</span>
          </PopoverTrigger>
          <PopoverContent collisionPadding={8} className="grid w-[min(18rem,90vw)] gap-3 p-3">
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Start date</span>
              <DatePicker
                ariaLabel="Start date"
                value={localRange.from}
                min={domain.from}
                max={localRange.to}
                onChange={(nextValue) => {
                  const nextRange = normalizeEventDateRange(nextValue, localRange.to);
                  commitExplicitRange(nextRange);
                }}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">End date</span>
              <DatePicker
                ariaLabel="End date"
                value={localRange.to}
                min={localRange.from}
                max={domain.to}
                onChange={(nextValue) => {
                  const nextRange = normalizeEventDateRange(localRange.from, nextValue);
                  commitExplicitRange(nextRange);
                }}
              />
            </label>
          </PopoverContent>
        </Popover>
        <div
          className={`timeline-presets order-last w-full overflow-hidden rounded-md border border-border sm:order-none sm:flex sm:w-auto ${expanded ? "flex" : "hidden"}`}
        >
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              aria-pressed={isPresetActive(preset.days)}
              onClick={() =>
                commitExplicitRange({
                  from: toDateFromIndex(domain.from, Math.max(totalDays - preset.days + 1, 0)),
                  to: domain.to,
                })
              }
              className="h-9 min-w-10 flex-1 border-r border-border px-2 text-xs font-semibold text-muted-foreground transition-colors last:border-r-0 hover:bg-secondary hover:text-foreground aria-pressed:bg-[var(--brand)] aria-pressed:text-primary-foreground"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="size-9"
          onClick={onExpand}
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse timeline" : "Expand timeline"}
        >
          <ChevronDown className={expanded ? "size-5" : "size-5 rotate-180"} />
        </Button>
      </div>
      {expanded && (
        <div className="mx-2 mt-3 sm:ml-10">
          <div className="relative h-[clamp(3.5rem,12dvh,8rem)]">
            <TimelineHistogram
              filters={filters}
              viewport={viewport}
              selection={localRange}
              day={day}
              onSelect={commitExplicitRange}
            />
          </div>
          <div ref={sliderRef} className="pointer-events-none relative -mt-[19px] flow-root">
            <div className="absolute inset-x-0 top-[19px] h-1 rounded-full bg-[var(--surface-muted)]" />
            <div
              className="absolute top-[19px] h-1 rounded-full bg-[var(--brand)]"
              style={{
                left: `${leftEdge}%`,
                width: `${rightEdge - leftEdge}%`,
              }}
            />
            <button
              type="button"
              aria-label="Timeline start"
              aria-valuemin={0}
              aria-valuemax={endIndex}
              aria-valuenow={startIndex}
              aria-valuetext={localRange.from}
              role="slider"
              onPointerDown={(event) => handlePointerDown("start", event)}
              onPointerMove={(event) => handlePointerMove("start", event)}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onBlur={commitRangeUpdate}
              onKeyDown={(event) => handleKeyDown("start", event)}
              className="pointer-events-auto absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full"
              style={{
                left: `${leftEdge}%`,
                top: `${startHandleTop}px`,
                zIndex: activeHandle === "start" ? 4 : 3,
              }}
            >
              <span className="absolute inset-[9px] rounded-full border border-[#eaf4ef] bg-white shadow-sm" />
            </button>
            <button
              type="button"
              aria-label="Timeline end"
              aria-valuemin={startIndex}
              aria-valuemax={totalDays}
              aria-valuenow={endIndex}
              aria-valuetext={localRange.to}
              role="slider"
              onPointerDown={(event) => handlePointerDown("end", event)}
              onPointerMove={(event) => handlePointerMove("end", event)}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onBlur={commitRangeUpdate}
              onKeyDown={(event) => handleKeyDown("end", event)}
              className="pointer-events-auto absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full"
              style={{
                left: `${rightEdge}%`,
                top: `${endHandleTop}px`,
                zIndex: activeHandle === "end" ? 4 : 2,
              }}
            >
              <span className="absolute inset-[9px] rounded-full border border-[#eaf4ef] bg-white shadow-sm" />
            </button>
            <div className="mt-8 flex justify-between text-[0.65rem] tabular-nums text-muted-foreground">
              {ticks.map((tick) => (
                <span key={tick.offset}>{tick.label}</span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function toIndex(value: string, domainFrom: string, totalDays: number) {
  return clampNumber(daysBetween(domainFrom, value), 0, totalDays);
}

function toDateFromIndex(domainFrom: string, index: number) {
  return shiftDate(domainFrom, index);
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function toIndexFromClientX(clientX: number, rect: DOMRect, totalDays: number) {
  const ratio = clampNumber((clientX - rect.left) / rect.width, 0, 1);

  return Math.round(ratio * totalDays);
}

export function getTimelineViewport(
  domain: { from: string; to: string },
  value: { from: string; to: string },
) {
  const domainDays = Math.max(1, daysBetween(domain.from, domain.to));
  const rangeStart = toIndex(value.from, domain.from, domainDays);
  const rangeEnd = toIndex(value.to, domain.from, domainDays);
  const rangeDays = Math.max(1, rangeEnd - rangeStart);

  if (rangeDays >= domainDays * 0.75) {
    return domain;
  }

  const viewportDays = Math.min(domainDays, Math.max(28, rangeDays * 4));
  const paddingDays = viewportDays - rangeDays;
  let viewportStart = rangeStart - Math.round(paddingDays / 2);
  let viewportEnd = viewportStart + viewportDays;

  if (viewportStart < 0) {
    viewportEnd -= viewportStart;
    viewportStart = 0;
  }

  if (viewportEnd > domainDays) {
    viewportStart -= viewportEnd - domainDays;
    viewportEnd = domainDays;
  }

  viewportStart = Math.max(0, viewportStart);

  return {
    from: toDateFromIndex(domain.from, viewportStart),
    to: toDateFromIndex(domain.from, viewportEnd),
  };
}

function formatTimelineTick(value: string, viewportDays: number) {
  const date = new Date(`${value}T00:00:00.000Z`);

  if (viewportDays > 400) return value.slice(0, 7);
  return date.toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
    ...(viewportDays <= 45 ? { day: "numeric" } : { year: "numeric" }),
  });
}
