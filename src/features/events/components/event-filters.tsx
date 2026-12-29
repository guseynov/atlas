"use client";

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
