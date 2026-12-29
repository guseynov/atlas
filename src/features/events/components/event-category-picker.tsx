import { useState } from "react";
import { Check, ChevronDown, Shapes } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { eventCategoryOptions } from "@/lib/api/event-query-builder";
import { getEventCategoryColor } from "../event-map-utils";
import { EventCategoryIcon } from "./event-category-icon";

export function EventCategoryPicker({
  categories,
  value,
  onChange,
}: {
  categories: Array<{ id: string; title: string }>;
  value: string;
  onChange: (category: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const options = categories.length
    ? [{ id: "all", title: "All categories" }, ...categories]
    : eventCategoryOptions.map(({ value: id, label: title }) => ({ id, title }));
  const title = options.find((item) => item.id === value)?.title ?? value;
  const icon = (id: string) =>
    id === "all" ? (
      <Shapes className="size-4 shrink-0" />
    ) : (
      <EventCategoryIcon
        className="size-5 shrink-0"
        categoryId={id}
        style={{ color: getEventCategoryColor(id) }}
      />
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Category: ${title}`}
        title={title}
        className="map-tool max-w-48 xl:max-w-64 aria-expanded:bg-secondary"
      >
        {icon(value)}
        <span className="hidden truncate sm:block">{title}</span>
        <ChevronDown className="hidden size-4 shrink-0 sm:block" />
      </PopoverTrigger>
      <PopoverContent
        collisionPadding={10}
        className="max-h-[min(65dvh,32rem)] w-60 overflow-y-auto p-1"
      >
        <div role="group" aria-label="Event categories">
          {options.map(({ id, title }) => (
            <button
              key={id}
              aria-pressed={value === id}
              className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-secondary aria-pressed:bg-primary/15"
              onClick={() => {
                onChange(id);
                setOpen(false);
              }}
            >
              {icon(id)}
              {title}
              {value === id && <Check className="ml-auto size-4 text-primary" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
