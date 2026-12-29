import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { getEventCategoryColor } from "../event-map-utils";
import { EventCategoryIcon } from "./event-category-icon";

import { eventCategoryOptions } from "@/lib/api/event-query-builder";

const names: Record<string, string> = {
  severeStorms: "Storms",
  seaLakeIce: "Sea & ice",
  dustHaze: "Dust & haze",
  earthquakes: "Quakes",
  manmade: "Human-caused",
};

export function EventCategoryPicker({
  categories,
  value,
  onChange,
}: {
  categories?: Array<{ id: string; title: string }>;
  value: string;
  onChange: (category: string) => void;
}) {
  const choices = (
    categories?.length
      ? categories.map(({ id, title }) => ({ value: id, label: title }))
      : eventCategoryOptions.filter((option) => option.value !== "all")
  ).map((item) => ({ ...item, label: names[item.value] ?? item.label }));
  const selectedChoice = choices.find((choice) => choice.value === value);
  const activeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const button = activeButton.current;
    const rail = button?.parentElement;
    if (!button || !rail) return;
    // The mobile list may be hidden when the URL is first opened.
    const reveal = () => {
      const bounds = rail.getBoundingClientRect();
      const item = button.getBoundingClientRect();
      if (item.left < bounds.left) rail.scrollLeft += item.left - bounds.left;
      else if (item.right > bounds.right) rail.scrollLeft += item.right - bounds.right;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    reveal();
    return () => observer.disconnect();
  }, [value]);

  return (
    <section
      aria-labelledby="event-category-heading"
      className="shrink-0 border-b border-border bg-[var(--surface-strong)] px-3 py-3"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 id="event-category-heading" className="text-sm font-semibold text-foreground">
            Browse by category
          </h2>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
            {selectedChoice
              ? `${selectedChoice.label} events are shown below.`
              : "Select one to load the event list."}
          </p>
        </div>
        {selectedChoice ? (
          <button
            type="button"
            onClick={() => onChange("all")}
            className="min-h-8 shrink-0 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Clear
          </button>
        ) : null}
      </div>

      <div
        className="flex gap-1.5 overflow-x-auto overscroll-x-contain pb-1"
        role="group"
        aria-label="Event categories"
      >
        {choices.map((choice) => {
          const selected = choice.value === value;
          const categoryColor = getEventCategoryColor(choice.value);

          return (
            <button
              key={choice.value}
              ref={selected ? activeButton : null}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(choice.value)}
              className={cn(
                "flex min-h-10 shrink-0 items-center gap-1.5 rounded-md border px-2 text-left text-xs font-medium transition-[color,background-color,border-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected
                  ? "border-primary bg-primary/12 text-[var(--brand-strong)]"
                  : "border-border bg-background/35 text-muted-foreground hover:border-border-strong hover:bg-secondary hover:text-foreground",
              )}
            >
              <EventCategoryIcon
                aria-hidden="true"
                categoryId={choice.value}
                className="size-4 shrink-0"
                strokeWidth={1.9}
                style={{ color: categoryColor }}
              />
              <span className="min-w-0 whitespace-nowrap">{choice.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
