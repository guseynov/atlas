import { eventCountLabel } from "@/lib/formatters";
import { useRef, type ReactNode, type PointerEvent } from "react";
import { ChevronDown, ChevronUp, List } from "lucide-react";

export type Snap = "peek" | "half" | "full";

export function ExplorerSheet({
  snap,
  onSnap,
  count,
  children,
  preview,
}: {
  snap: Snap;
  onSnap: (next: Snap) => void;
  count: number;
  children: ReactNode;
  preview: boolean;
}) {
  const start = useRef<number | null>(null);
  const drag = useRef(false);
  const open = snap !== "peek";
  const up = snap === "peek" ? "half" : "full";
  const down = snap === "full" ? "half" : "peek";
  function end(event: PointerEvent<HTMLButtonElement>) {
    if (start.current === null) return;
    const delta = event.clientY - start.current;
    start.current = null;
    if (Math.abs(delta) > 28) {
      drag.current = true;
      onSnap(delta < 0 ? up : down);
    }
  }

  return (
    <div
      className="explore-sheet map-surface"
      data-snap={snap}
      data-preview={preview}
      data-explore-panel={open ? "" : undefined}
    >
      <button
        className="sheet-handle"
        aria-expanded={open}
        aria-label={
          open ? (snap === "full" ? "Reduce panel" : "Expand panel") : `Show ${eventCountLabel(count)}`
        }
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = event.clientY;
          drag.current = false;
        }}
        onPointerUp={end}
        onPointerCancel={() => {
          start.current = null;
        }}
        onClick={(event) => {
          if (!drag.current || !event.detail) onSnap(snap === "full" ? down : up);
          drag.current = false;
        }}
      >
        {open ? (
          snap === "full" ? (
            <ChevronDown className="size-5" />
          ) : (
            <ChevronUp className="size-5" />
          )
        ) : (
          <>
            <List className="size-4" />
            {eventCountLabel(count)}
          </>
        )}
      </button>
      {open && children}
    </div>
  );
}
