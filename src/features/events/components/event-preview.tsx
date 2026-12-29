import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  GitCompareArrows,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFavorites } from "@/features/favorites/favorites-context";
import { useCompare } from "@/features/compare/compare-context";
import { toFavoriteEvent } from "@/lib/api/event-query-builder";
import type { Event, EventPoint, EventGeometry } from "@/lib/api/event-schemas";
import {
  eventCountLabel,
  formatEventDateOnly,
  formatEventDateTime,
  getEventStatusLabel,
} from "@/lib/formatters";
import { getEventCategoryColor } from "../event-map-utils";
import { EventCategoryIcon } from "./event-category-icon";

export function EventPreview({
  point,
  record,
  observations,
  count,
  failed,
  onRetry,
  onClose,
  onBack,
}: {
  point: EventPoint;
  record?: Event;
  observations: EventGeometry[];
  count: number;
  failed: boolean;
  onRetry: () => void;
  onClose: () => void;
  onBack: () => void;
}) {
  const { toggleFavorite, isFavorite } = useFavorites();
  const { toggleCompare, isSelected } = useCompare();
  const saved = isFavorite(point.id);
  const compared = isSelected(point.id);
  const source = record?.sources.find(
    (item) => item.url && (item.id === point.sourceLabel || item.title === point.sourceLabel),
  );
  return (
    <aside
      aria-label="Event preview"
      className="max-h-full overflow-y-auto overscroll-contain px-5 pb-5 xl:px-6 xl:pb-6"
    >
      <div className="sticky top-0 z-10 -mx-1 mb-3 xl:mb-5 flex items-center justify-between border-b border-border bg-card py-2">
        <button className="flex h-10 items-center gap-2 text-sm hover:text-primary" onClick={onBack}>
          <ArrowLeft className="size-4" />
          {eventCountLabel(count)}
        </button>
        <Button variant="ghost" size="icon" aria-label="Close event" onClick={onClose}>
          <X className="size-5" />
        </Button>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <EventCategoryIcon
          categoryId={point.categoryId}
          className="size-5"
          style={{ color: getEventCategoryColor(point.categoryId) }}
        />
        {point.categoryLabel}
        <span className="ml-auto text-xs text-muted-foreground">
          {getEventStatusLabel(point.status)}
        </span>
      </div>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight wrap-anywhere lg:text-[1.7rem] xl:text-[2rem] xl:leading-tight">
        {point.title}
      </h2>
      <div className="my-4 grid grid-cols-2 gap-3 xl:my-5 xl:[&>button]:h-11 xl:[&>button]:text-base">
        <Button
          variant={saved ? "secondary" : "outline"}
          aria-pressed={saved}
          disabled={!record}
          onClick={() => record && toggleFavorite(toFavoriteEvent(record))}
        >
          {saved ? <BookmarkCheck className="size-4 text-primary" /> : <Bookmark className="size-4" />}
          {saved ? "Saved" : "Save"}
        </Button>
        <Button
          variant={compared ? "secondary" : "outline"}
          aria-pressed={compared}
          disabled={!record}
          onClick={() => record && toggleCompare(toFavoriteEvent(record))}
        >
          <GitCompareArrows className="size-4" />
          {compared ? "Added" : "Compare"}
        </Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-2 border-b border-border pb-4 text-sm xl:pb-5 xl:text-base">
        <dt className="text-muted-foreground">Last observed</dt>
        <dd className="text-right" title={formatEventDateTime(point.latestDate)}>
          {formatEventDateOnly(point.latestDate)}
        </dd>
        <dt className="text-muted-foreground">Source</dt>
        <dd className="text-right wrap-anywhere">
          {source?.url ? (
            <a className="hover:underline" target="_blank" rel="noreferrer" href={source.url}>
              {source.id} <ArrowUpRight className="inline size-4" />
            </a>
          ) : (
            point.sourceLabel
          )}
        </dd>
      </dl>
      {!point.primaryCoordinate && (
        <p className="mt-3 text-sm text-muted-foreground">No map coordinates available.</p>
      )}
      <h3 className="mt-4 flex justify-between gap-2 font-semibold xl:text-lg">
        Observation history
        {record && <span className="text-muted-foreground">{observations.length}</span>}
      </h3>
      {failed ? (
        <button className="my-3 text-sm text-primary" onClick={onRetry}>
          Could not load history · Retry
        </button>
      ) : !record ? (
        <p role="status" className="my-3 text-sm">
          Loading observations…
        </p>
      ) : (
        <ol
          aria-label="Observations in selected range"
          className="mt-1 divide-y divide-border text-xs tabular-nums sm:text-sm"
        >
          {observations.slice(0, 3).map(({ date, primaryCoordinate: coord }, index) => (
            <li key={index} className="flex justify-between gap-2 py-2.5 xl:py-3">
              <time title={formatEventDateTime(date)} className="text-muted-foreground">
                {formatEventDateOnly(date).split(",")[0]} {date?.slice(11, 16)}
              </time>
              <span>
                {coord
                  ? `${Math.abs(coord[1]).toFixed(2)}° ${coord[1] < 0 ? "S" : "N"}, ${Math.abs(coord[0]).toFixed(2)}° ${coord[0] < 0 ? "W" : "E"}`
                  : "No coordinates"}
              </span>
            </li>
          ))}
        </ol>
      )}
      <Link
        className="mt-3 inline-flex items-center gap-2 text-sm font-semibold !text-primary xl:text-base hover:underline"
        href={`/events/${encodeURIComponent(point.id)}`}
      >
        View details <ArrowRight className="size-4" />
      </Link>
    </aside>
  );
}
