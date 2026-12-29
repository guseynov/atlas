"use client";

import { Layers, Map as MapIcon, Maximize, Satellite, Search, SlidersHorizontal } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supportsAtlasMapModes, type AtlasMapMode } from "../map-config";
import { EventCategoryPicker } from "./event-category-picker";
import { useEffect, useState } from "react";
import {
  MAX_SEARCH_LENGTH,
  EventStatusFilter,
  type EventListQueryParams,
} from "@/lib/api/event-query-builder";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type EventFiltersProps = {
  filters: EventListQueryParams;
  onChange: (updates: Partial<EventListQueryParams>) => void;
};

export function EventFilters({ filters, onChange }: EventFiltersProps) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-muted-foreground">Status</div>
      <ToggleGroup
        type="single"
        value={filters.status}
        onValueChange={(status) => {
          if (status) {
            onChange({ status: status as EventListQueryParams["status"] });
          }
        }}
      >
        {[EventStatusFilter.All, EventStatusFilter.Active, EventStatusFilter.Closed].map((status) => (
          <ToggleGroupItem key={status} value={status}>
            {status === EventStatusFilter.All
              ? "All"
              : status === EventStatusFilter.Active
                ? "Open"
                : "Closed"}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

type EventSearchInputProps = {
  initialValue: string;
  onCommit: (search: string) => void;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
};

export function EventSearchField({
  initialValue,
  onCommit,
  className,
  disabled = false,
  placeholder = "Search events",
}: EventSearchInputProps) {
  const [previous, setPrevious] = useState(initialValue);
  const [draftSearch, setDraftSearch] = useState(initialValue);
  if (previous !== initialValue) {
    setPrevious(initialValue);
    setDraftSearch(initialValue);
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      if (draftSearch !== initialValue) {
        onCommit(draftSearch);
      }
    }, 180);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [draftSearch, initialValue, onCommit]);

  return (
    <Input
      aria-label="Event search"
      maxLength={MAX_SEARCH_LENGTH}
      disabled={disabled}
      value={draftSearch}
      onChange={(event) => setDraftSearch(event.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );
}

export function ExploreToolbar({
  filters,
  categories,
  onChange,
  onReset,
  mode,
  onMode,
  onFullscreen,
}: EventFiltersProps & {
  categories: Array<{ id: string; title: string }>;
  onReset: () => void;
  mode: AtlasMapMode;
  onMode: (mode: AtlasMapMode) => void;
  onFullscreen: () => void;
}) {
  const filtered = filters.status !== "all";
  return (
    <div className="explore-tools">
      <div className="map-surface flex min-w-0 items-center divide-x divide-border">
        <div className="relative min-w-0 sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <EventSearchField
            initialValue={filters.search}
            onCommit={(search) => onChange({ search })}
            className="h-11 border-none bg-transparent pr-2 pl-9 shadow-none placeholder:text-muted-foreground sm:text-sm"
            placeholder="Search"
          />
        </div>
        <EventCategoryPicker
          categories={categories}
          value={filters.category}
          onChange={(category) => onChange({ category })}
        />
        <Popover>
          <PopoverTrigger
            className="map-tool"
            aria-label={filtered ? `Filters: ${filters.status}` : "Filters"}
          >
            <SlidersHorizontal className={filtered ? "size-4 text-primary" : "size-4"} />
            <span className="hidden md:inline">
              {filtered ? (filters.status === "active" ? "Open" : "Closed") : "Filters"}
            </span>
          </PopoverTrigger>
          <PopoverContent collisionPadding={10} className="w-72 p-4">
            <EventFilters filters={filters} onChange={onChange} />
            <button className="mt-4 text-sm text-primary hover:underline" onClick={onReset}>
              Reset filters
            </button>
          </PopoverContent>
        </Popover>
      </div>
      {supportsAtlasMapModes() && (
        <Popover>
          <PopoverTrigger className="map-surface map-tool" aria-label="Layers">
            <Layers className="size-5" />
            <span className="hidden xl:inline">Layers</span>
          </PopoverTrigger>
          <PopoverContent className="w-40 p-1" collisionPadding={10}>
            {(
              [
                { value: "hybrid", Icon: Satellite },
                { value: "atlas", Icon: MapIcon },
              ] as const
            ).map(({ value, Icon }) => (
              <button
                key={value}
                aria-pressed={value === mode}
                onClick={() => onMode(value)}
                className="flex h-10 w-full items-center gap-2 rounded-md px-3 text-sm capitalize hover:bg-secondary aria-pressed:bg-primary/15 aria-pressed:text-primary"
              >
                <Icon className="size-4" />
                {value}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
      <button
        aria-label="Full screen"
        title="Full screen"
        className="map-surface map-tool"
        onClick={onFullscreen}
      >
        <Maximize className="size-4" />
      </button>
    </div>
  );
}
