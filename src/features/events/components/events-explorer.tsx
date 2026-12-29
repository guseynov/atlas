"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { CalendarDays, List, Map as MapIcon } from "lucide-react";
import type { EventListPage, EventPoint } from "@/lib/api/event-schemas";
import { fetchEventsPage, fetchRemainingPoints } from "@/lib/api/event-client";
import { getTimelineDomain, type EventListQueryParams } from "@/lib/api/event-query-builder";
import { RetryState } from "@/components/retry-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { LazyEventsMap, MapBoundary } from "./map-boundary";
import { EventSidePanel } from "./event-side-panel";
import { TimelineRangeSlider } from "./timeline-range-slider";
import { useEventFilters } from "../use-event-filters";

type PointBatch = {
  results: EventPoint[];
  nextOffset: number | null;
  count?: number;
  summary?: EventListPage["summary"];
};

function firstBatch(page: EventListPage): PointBatch {
  return { ...page, nextOffset: page.nextPage ? page.results.length : null };
}

type EventsExplorerProps = {
  initialData: EventListPage;
  categories: Array<{ id: string; title: string }>;
  initialFilters: EventListQueryParams;
};

export function EventsExplorer({ initialData, initialFilters, categories }: EventsExplorerProps) {
  const { filters, setFilters, resetFilters } = useEventFilters();
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  const [focusRequest, setFocusRequest] = useState<{
    id: string;
    token: number;
    scopeToken: symbol;
  } | null>(null);
  const [searchedArea, setSearchedArea] = useState<{
    scopeToken: symbol;
    eventIds: string[];
  } | null>(null);
  const timelineDomain = useMemo(() => {
    const domain = getTimelineDomain();

    return {
      from: domain.min,
      to: domain.max,
    };
  }, []);
  const rangeQuery = useInfiniteQuery({
    queryKey: ["event-points", filters],
    queryFn: async ({ pageParam, signal }): Promise<PointBatch> =>
      pageParam === 0
        ? firstBatch(await fetchEventsPage(filters, 1, signal))
        : fetchRemainingPoints(filters, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset,
    initialData:
      JSON.stringify(filters) === JSON.stringify(initialFilters)
        ? { pages: [firstBatch(initialData)], pageParams: [0] }
        : undefined,
    staleTime: 300_000,
    gcTime: 300_000,
  });
  const { fetchNextPage, hasNextPage, isFetching, isError } = rangeQuery;
  // Complete the point set even when the user never scrolls the list.
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetching, isError]);

  const page = rangeQuery.data?.pages[0];
  const events = useMemo(() => {
    const byId = new Map(
      rangeQuery.data?.pages.flatMap((part) => part.results.map((event) => [event.id, event] as const)),
    );
    return Array.from(byId.values());
  }, [rangeQuery.data]);
  const loading = isFetching || (hasNextPage && !isError);
  const mapScopeToken = useMemo(() => Symbol(JSON.stringify(filters)), [filters]);
  const activeFocusRequest = useMemo(
    () =>
      focusRequest?.scopeToken === mapScopeToken
        ? { id: focusRequest.id, token: focusRequest.token }
        : null,
    [focusRequest, mapScopeToken],
  );
  const totalFilteredEvents = page?.count ?? 0;
  const mirrorEventCount = page?.summary?.mirrorCount ?? 0;
  const activeSelectedEventId = useMemo(
    () =>
      activeFocusRequest && events.some((event) => event.id === activeFocusRequest.id)
        ? activeFocusRequest.id
        : null,
    [activeFocusRequest, events],
  );
  const searchedAreaEventIds = searchedArea?.scopeToken === mapScopeToken ? searchedArea.eventIds : null;
  const searchedAreaEventIdSet = useMemo(
    () => (searchedAreaEventIds ? new Set(searchedAreaEventIds) : null),
    [searchedAreaEventIds],
  );
  const eventsInSearchedArea = useMemo(
    () =>
      searchedAreaEventIdSet ? events.filter((event) => searchedAreaEventIdSet.has(event.id)) : events,
    [events, searchedAreaEventIdSet],
  );
  const handleSearchArea = useCallback(
    (eventIds: string[]) => {
      setSearchedArea((previousArea) => {
        if (
          previousArea?.scopeToken === mapScopeToken &&
          previousArea.eventIds.length === eventIds.length &&
          previousArea.eventIds.every((id, index) => id === eventIds[index])
        ) {
          return previousArea;
        }

        return {
          scopeToken: mapScopeToken,
          eventIds,
        };
      });
    },
    [mapScopeToken],
  );

  const handleTimelineChange = (range: Pick<EventListQueryParams, "from" | "to">) => {
    setFilters(range);
  };

  const selectAndCenterEvent = (id: string) => {
    setFocusRequest((previousRequest) => ({
      id,
      token: (previousRequest?.token ?? 0) + 1,
      scopeToken: mapScopeToken,
    }));
  };

  const handleViewOnMap = (id: string) => {
    selectAndCenterEvent(id);
    setMobileView("map");
  };

  if (rangeQuery.error && !rangeQuery.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <RetryState
          message="Could not load the Earth event feed."
          onRetry={() => rangeQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <section className="relative h-[calc(100dvh-3.5rem)] overflow-hidden bg-background">
      <h1 className="sr-only">Explore Earth events</h1>
      <div
        className={cn(
          "absolute inset-0 lg:right-[25rem]",
          mobileView === "list" && "invisible lg:visible",
        )}
      >
        <MapBoundary>
          <LazyEventsMap
            events={events}
            selectedEventId={activeSelectedEventId}
            focusRequest={activeFocusRequest}
            fitScopeToken={mapScopeToken}
            isLoading={loading}
            onSelectEvent={selectAndCenterEvent}
            onSearchArea={handleSearchArea}
          />
        </MapBoundary>
      </div>
      {rangeQuery.isFetchNextPageError && (
        <Button
          className="absolute top-3 left-1/2 z-30 -translate-x-1/2"
          onClick={() => void fetchNextPage()}
        >
          Incomplete results · Retry
        </Button>
      )}

      <div className="absolute bottom-4 left-[var(--map-overlay-gutter)] right-[26rem] z-20 hidden lg:block">
        <TimelineRangeSlider
          domain={timelineDomain}
          value={{ from: filters.from, to: filters.to }}
          eventCount={totalFilteredEvents}
          isPending={loading}
          onChange={handleTimelineChange}
        />
      </div>

      <div
        className={cn(
          "absolute inset-x-0 top-0 bottom-[calc(4rem_+_env(safe-area-inset-bottom))] z-20 bg-[var(--panel)] lg:bottom-0 lg:left-auto lg:w-[25rem] lg:border-l lg:border-border",
          mobileView === "list" ? "block" : "hidden lg:block",
        )}
      >
        <EventSidePanel
          events={eventsInSearchedArea}
          filters={filters}
          totalCount={totalFilteredEvents}
          mirrorCount={mirrorEventCount}
          selectedEventId={activeSelectedEventId}
          isLoading={!page && isFetching}
          categories={categories}
          summary={page?.summary}
          onClearArea={() => setSearchedArea(null)}
          isMapAreaFiltered={searchedAreaEventIds !== null}
          onChangeFilters={setFilters}
          onResetFilters={resetFilters}
          onViewOnMap={handleViewOnMap}
        />
      </div>

      <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-border bg-[var(--panel-strong)] p-1 shadow-lg lg:hidden">
        <Button
          type="button"
          variant={mobileView === "map" ? "default" : "ghost"}
          size="sm"
          aria-pressed={mobileView === "map"}
          onClick={() => setMobileView("map")}
        >
          <MapIcon className="size-4" />
          Map
        </Button>
        <Button
          type="button"
          variant={mobileView === "list" ? "default" : "ghost"}
          size="sm"
          aria-pressed={mobileView === "list"}
          onClick={() => setMobileView("list")}
        >
          <List className="size-4" />
          List
          <span className="tabular-nums">
            {(searchedAreaEventIds ? eventsInSearchedArea.length : totalFilteredEvents).toLocaleString(
              "en-US",
            )}
          </span>
        </Button>
        <Sheet>
          <SheetTrigger asChild>
            <Button type="button" variant="ghost" size="sm">
              <CalendarDays className="size-4" />
              Time
            </Button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="px-1 pr-10">
              <SheetTitle>Choose a date range</SheetTitle>
              <SheetDescription>The map and results update when the range changes.</SheetDescription>
            </SheetHeader>
            <TimelineRangeSlider
              domain={timelineDomain}
              value={{ from: filters.from, to: filters.to }}
              eventCount={totalFilteredEvents}
              isPending={loading}
              onChange={handleTimelineChange}
            />
          </SheetContent>
        </Sheet>
      </div>
    </section>
  );
}
