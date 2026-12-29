"use client";

import { useEffect, useMemo, type WheelEvent } from "react";
import Link from "next/link";
import { ChevronRight, X } from "lucide-react";
import { List, type RowComponentProps, useListRef } from "react-window";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EventPoint as Event, EventListPage } from "@/lib/api/event-schemas";
import {
  eventSortOptions,
  getEventSortLabel,
  type EventListQueryParams,
} from "@/lib/api/event-query-builder";
import { formatEventDateOnly, formatEventDateTime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { getEventSourceDisplayName } from "../event-display";
import { getEventCategoryColor } from "../event-map-utils";
import { EventCategoryIcon } from "./event-category-icon";

type EventSidePanelProps = {
  events: Event[];
  filters: EventListQueryParams;
  totalCount: EventListPage["count"];
  mirrorCount: number;
  selectedEventId: string | null;
  isLoading?: boolean;
  onClose: () => void;
  summary?: EventListPage["summary"];
  onClearArea?: () => void;
  isMapAreaFiltered?: boolean;
  onChangeFilters: (updates: Partial<EventListQueryParams>) => void;
  onResetFilters: () => void;
  onViewOnMap: (id: string) => void;
};

export function EventSidePanel({
  events,
  filters,
  totalCount,
  mirrorCount,
  selectedEventId,
  isLoading = false,
  onClose,
  summary,
  onClearArea,
  isMapAreaFiltered = false,
  onChangeFilters,
  onResetFilters,
  onViewOnMap,
}: EventSidePanelProps) {
  const listRef = useListRef(null);
  const eventIndexById = useMemo(
    () => new Map(events.map((event, index) => [event.id, index])),
    [events],
  );
  const selectedEventIndex = selectedEventId ? eventIndexById.get(selectedEventId) : undefined;
  const hasEventsOutsideSearchedArea = isMapAreaFiltered && events.length === 0 && totalCount > 0;
  const rowProps = useMemo<ResultRowProps>(
    () => ({ events, selectedEventId, onSelectEvent: onViewOnMap }),
    [events, onViewOnMap, selectedEventId],
  );

  useEffect(() => {
    if (selectedEventIndex === undefined) {
      return;
    }

    listRef.current?.scrollToRow({
      index: selectedEventIndex,
      align: "smart",
      behavior: "instant",
    });
  }, [listRef, selectedEventIndex]);

  const handlePanelWheel = (event: WheelEvent<HTMLElement>) => {
    const panelElement = event.currentTarget;
    const listElement = listRef.current?.element;
    const scrollingDown = event.deltaY > 0;
    const panelCanScroll = scrollingDown
      ? panelElement.scrollTop + panelElement.clientHeight < panelElement.scrollHeight
      : panelElement.scrollTop > 0;

    if (
      !listElement ||
      listElement.contains(event.target as Node) ||
      panelCanScroll ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX)
    ) {
      return;
    }

    listElement.scrollBy({ top: event.deltaY, behavior: "auto" });
    event.preventDefault();
  };

  return (
    <aside
      aria-label="Event results"
      tabIndex={0}
      onWheel={handlePanelWheel}
      className="flex h-full min-h-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-[var(--panel)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-2">
        <h2 className="mr-auto text-sm tabular-nums">
          <span className="font-semibold">
            {(isMapAreaFiltered ? events.length : totalCount).toLocaleString("en-US")}
          </span>
          <span className="text-muted-foreground">
            {isMapAreaFiltered
              ? ` in area · ${totalCount.toLocaleString("en-US")} total`
              : totalCount === 1
                ? " event"
                : " events"}
          </span>
        </h2>
        <Select
          value={filters.sort}
          onValueChange={(value) => onChangeFilters({ sort: value as EventListQueryParams["sort"] })}
        >
          <SelectTrigger aria-label="Sort events" className="h-9 w-32 shrink-0 gap-1 px-2 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {eventSortOptions.map((option) => (
              <SelectItem key={option} value={option}>
                {getEventSortLabel(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button variant="ghost" size="icon" aria-label="Close list" onClick={onClose}>
          <X className="size-5" />
        </Button>
      </div>

      {summary && (
        <div
          role="status"
          className="space-y-1 border-b border-border px-3 py-2 text-xs text-muted-foreground"
        >
          <p>
            {summary.sync.status === "unavailable"
              ? "Update time unavailable"
              : summary.sync.lastSuccessfulSyncAt
                ? `Updated ${formatEventDateTime(summary.sync.lastSuccessfulSyncAt)}`
                : "No complete update yet"}
          </p>
          {(summary.sync.isStale || summary.sync.errorCode) && (
            <p className="text-amber-300">Data may be incomplete or out of date.</p>
          )}
          {summary.withoutCoordinates > 0 && (
            <p>{summary.withoutCoordinates} events without map coordinates</p>
          )}
        </div>
      )}
      {isMapAreaFiltered && onClearArea && (
        <Button type="button" variant="ghost" size="sm" onClick={onClearArea}>
          Clear map area
        </Button>
      )}
      <div className="min-h-24 flex-1">
        {isLoading && events.length === 0 ? (
          <ResultsSkeleton />
        ) : events.length === 0 ? (
          <EmptyState
            title={
              isMapAreaFiltered
                ? "No events in this area"
                : filters.search
                  ? "No search results"
                  : "No events found"
            }
            description={
              mirrorCount === 0
                ? "No events have been imported yet. Please check again after the next update."
                : filters.search && !isMapAreaFiltered
                  ? "Try a different search or clear the search field."
                  : hasEventsOutsideSearchedArea
                    ? "No events are in the searched map area. Move the map, then choose Search in this area."
                    : "No mirrored events match this category, status, and date range. Try a wider date range or reset the filters."
            }
            action={
              mirrorCount === 0 || hasEventsOutsideSearchedArea ? undefined : (
                <Button type="button" variant="secondary" onClick={onResetFilters}>
                  Reset filters
                </Button>
              )
            }
          />
        ) : (
          <List
            aria-label="Scrollable event list"
            tabIndex={0}
            listRef={listRef}
            rowComponent={EventResultRow}
            rowCount={events.length}
            rowHeight={80}
            rowProps={rowProps}
            overscanCount={4}
            defaultHeight={560}
            className="event-results-scroll h-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        )}
      </div>
    </aside>
  );
}

type ResultRowProps = {
  events: Event[];
  selectedEventId: string | null;
  onSelectEvent: (id: string) => void;
};

function EventResultRow({
  index,
  style,
  ariaAttributes,
  events,
  selectedEventId,
  onSelectEvent,
}: RowComponentProps<ResultRowProps>) {
  const event = events[index];
  const selected = event.id === selectedEventId;
  const categoryColor = getEventCategoryColor(event.categoryId);

  return (
    <div style={style} {...ariaAttributes} className="border-b border-border/60 px-1 pt-1">
      <div
        className={cn(
          "group flex h-[72px] w-full items-center gap-3 rounded-lg border px-3 text-left transition-colors",
          selected
            ? "border-[var(--brand)] bg-[var(--brand-soft)]"
            : "border-transparent bg-transparent hover:border-border hover:bg-[var(--surface-strong)]",
        )}
      >
        <button
          type="button"
          aria-pressed={selected}
          onClick={() => onSelectEvent(event.id)}
          className="flex min-w-0 flex-1 items-center gap-3 self-stretch text-left focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-md"
            style={{
              color: categoryColor,
              backgroundColor: `${categoryColor}12`,
            }}
          >
            <EventCategoryIcon categoryId={event.categoryId} className="size-[1.1rem]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm font-semibold leading-5 text-foreground">
              <span className="sr-only">Select</span> {event.title}
            </span>
            <span
              aria-hidden="true"
              className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground"
            >
              <time
                dateTime={event.latestDate ?? undefined}
                className="shrink-0 whitespace-nowrap tabular-nums"
              >
                {formatEventDateOnly(event.latestDate)}
              </time>
              <span aria-hidden="true" className="shrink-0">
                ·
              </span>
              <span
                className="min-w-0 flex-1 truncate"
                title={getEventSourceDisplayName(event.sourceLabel)}
              >
                {event.primaryCoordinate ? getEventSourceDisplayName(event.sourceLabel) : "No map point"}
              </span>
            </span>
          </span>
        </button>
        <Link
          prefetch={false}
          href={`/events/${encodeURIComponent(event.id)}`}
          aria-label={`View details for ${event.title}`}
          title="View event details"
          className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight
            className={cn(
              "size-4 transition-transform",
              selected && "translate-x-0.5 text-[var(--brand)]",
            )}
          />
        </Link>
      </div>
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div className="space-y-2 p-2" aria-label="Loading events">
      {Array.from({ length: 7 }).map((_, index) => (
        <div key={index} className="h-[72px] animate-pulse rounded-lg bg-[var(--surface-strong)]" />
      ))}
    </div>
  );
}
