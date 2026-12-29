"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Minimize } from "lucide-react";
import type { EventListPage, EventPoint } from "@/lib/api/event-schemas";
import { fetchEventById, fetchEventsPage, fetchRemainingPoints } from "@/lib/api/event-client";
import { getTimelineDomain, type EventListQueryParams } from "@/lib/api/event-query-builder";
import { ExplorerUpdate } from "@/components/site-header";
import { RetryState } from "@/components/retry-state";
import { Button } from "@/components/ui/button";
import { shiftDate } from "@/lib/calendar";
import { ExploreToolbar } from "./event-filters";
import { ExplorerSheet, type Snap } from "./explorer-sheet";
import { EventPreview } from "./event-preview";
import { observationTrack } from "./observation-track";
import type { AtlasMapMode } from "../map-config";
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
  const [mode, setMode] = useState<AtlasMapMode>("hybrid");
  const [expanded, setExpanded] = useState(false);
  const [snap, setSnap] = useState<Snap>("peek");
  const [fullscreen, setFullscreen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const sequence = useRef(0);
  const [focus, setFocus] = useState<{ id: string; token: number } | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const [area, setArea] = useState<Set<string> | null>(null);
  const [day, setDay] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const frame = day ? { ...filters, from: day, to: day } : filters;
  // One camera scope for the entire playback. Daily frames only replace markers.
  const mapScopeToken = useMemo(() => Symbol(JSON.stringify(filters)), [filters]);
  const timelineDomain = useMemo(() => {
    const domain = getTimelineDomain();

    return {
      from: domain.min,
      to: domain.max,
    };
  }, []);
  const rangeQuery = useInfiniteQuery({
    queryKey: ["event-points", frame],
    queryFn: async ({ pageParam, signal }): Promise<PointBatch> =>
      pageParam === 0
        ? firstBatch(await fetchEventsPage(frame, 1, signal))
        : fetchRemainingPoints(frame, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset,
    initialData:
      JSON.stringify(frame) === JSON.stringify(initialFilters)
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
  const total = page?.count ?? 0;
  const results = area ? events.filter(({ id }) => area.has(id)) : events;
  const count = area ? results.length : total;
  const selected = focus ? events.find((event) => event.id === focus.id) : undefined;
  const detail = useQuery({
    queryKey: ["event", selected?.id],
    queryFn: selected ? ({ signal }) => fetchEventById(selected.id, signal) : skipToken,
    staleTime: 300_000,
  });
  const observations = useMemo(
    () =>
      detail.data?.geometries.filter(({ date }) => {
        const utc = date?.slice(0, 10);
        return utc && utc >= frame.from && utc <= frame.to;
      }) ?? [],
    [detail.data, frame.from, frame.to],
  );
  const track = useMemo(() => observationTrack(observations), [observations]);

  useEffect(() => {
    if (!playing || !day || loading || isError) return;
    const timer = window.setTimeout(() => {
      if (day < filters.to) setDay(shiftDate(day, 1));
      else setPlaying(false);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [playing, day, filters.to, loading, isError]);

  useEffect(() => {
    const syncScreen = () => setFullscreen(document.fullscreenElement === root.current);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (fullscreen) setFullscreen(false);
      else if (focus) setFocus(null);
      else if (snap !== "peek") setSnap("peek");
      else setExpanded(false);
    };
    document.addEventListener("fullscreenchange", syncScreen);
    window.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", syncScreen);
      window.removeEventListener("keydown", escape);
    };
  }, [fullscreen, focus, snap]);

  const toggleFullscreen = () => {
    if (fullscreen) {
      if (document.fullscreenElement) void document.exitFullscreen();
      setFullscreen(false);
    } else {
      // CSS also covers browsers that do not offer the Fullscreen API.
      setFullscreen(true);
      void root.current?.requestFullscreen?.().catch(() => {});
    }
  };

  const stop = () => {
    setPlaying(false);
    setDay(undefined);
    setArea(null);
    setFocus(null);
  };
  const play = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    setArea(null);
    setFocus(null);
    setSnap("peek");
    setExpanded(true);
    if (!day || day >= filters.to) setDay(filters.from);
    setPlaying(true);
  };
  const change = (patch: Partial<EventListQueryParams>) => {
    stop();
    setLastId(null);
    if (patch.search) setSnap("half");
    setFilters(patch);
  };
  const reset = () => {
    stop();
    setLastId(null);
    resetFilters();
  };
  const open = (id: string) => {
    setPlaying(false);
    setFocus({ id, token: ++sequence.current });
    setLastId(id);
    setSnap("half");
  };
  const resize = (next: Snap) => {
    if (next !== "peek") setPlaying(false);
    if (next === "peek") setFocus(null);
    setSnap(next);
  };
  const close = () => resize("peek");
  const label = categories.find((item) => item.id === filters.category)?.title ?? "Events";

  return (
    <section
      ref={root}
      className="explorer"
      data-fullscreen={fullscreen}
      data-open={snap !== "peek"}
      data-expanded={expanded}
      data-snap={snap}
    >
      <ExplorerUpdate summary={page?.summary ?? initialData.summary} />
      <h1 className="sr-only">Explore Earth events</h1>
      <MapBoundary>
        <LazyEventsMap
          events={events}
          selectedEventId={selected?.id ?? null}
          focusRequest={focus}
          fitScopeToken={mapScopeToken}
          isLoading={loading}
          onSelectEvent={open}
          track={track}
          mode={mode}
          fullscreen={fullscreen}
          onSearchArea={(ids) => {
            setPlaying(false);
            setArea(new Set(ids));
            setFocus(null);
            setSnap("half");
          }}
        />
      </MapBoundary>
      <div className="explore-overlays" hidden={fullscreen}>
        <ExploreToolbar
          categories={categories}
          filters={filters}
          onChange={change}
          onReset={reset}
          mode={mode}
          onMode={setMode}
          onFullscreen={toggleFullscreen}
        />
        <ExplorerSheet snap={snap} onSnap={resize} count={count} preview={Boolean(selected)}>
          {selected ? (
            <EventPreview
              key={selected.id}
              point={selected}
              record={detail.data}
              observations={observations}
              count={count}
              failed={detail.isError}
              onRetry={() => void detail.refetch()}
              onClose={close}
              onBack={() => setFocus(null)}
            />
          ) : (
            <EventSidePanel
              events={results}
              filters={filters}
              totalCount={total}
              mirrorCount={page?.summary?.mirrorCount ?? 0}
              selectedEventId={lastId}
              isLoading={!page && isFetching}
              summary={page?.summary}
              onClearArea={() => setArea(null)}
              isMapAreaFiltered={Boolean(area)}
              onChangeFilters={change}
              onResetFilters={reset}
              onViewOnMap={open}
              onClose={close}
            />
          )}
        </ExplorerSheet>
        <TimelineRangeSlider
          domain={timelineDomain}
          filters={filters}
          label={label}
          value={{ from: filters.from, to: filters.to }}
          onChange={change}
          day={day}
          playing={playing}
          onPlay={play}
          onStop={stop}
          expanded={expanded}
          onExpand={() => setExpanded(!expanded)}
        />
        {isError && (
          <div className="absolute inset-x-3 top-24 z-30 mx-auto w-fit max-w-full rounded-lg bg-card p-3">
            {rangeQuery.isFetchNextPageError ? (
              <Button onClick={() => void fetchNextPage()}>Incomplete results · Retry</Button>
            ) : (
              <RetryState
                message="Could not load the Earth event feed."
                onRetry={() => void rangeQuery.refetch()}
              />
            )}
          </div>
        )}
      </div>
      {fullscreen && (
        <button
          className="map-surface map-tool absolute top-4 right-4 z-30"
          aria-label="Exit full screen"
          onClick={toggleFullscreen}
        >
          <Minimize className="size-5" />
        </button>
      )}
    </section>
  );
}
