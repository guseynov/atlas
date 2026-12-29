"use client";

import { Component, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";

export const LazyEventsMap = dynamic(() => import("./events-map").then((module) => module.EventsMap), {
  loading: () => (
    <div role="status" className="p-5">
      Loading map…
    </div>
  ),
});

export class MapBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
        <h2 className="text-lg font-semibold">Map unavailable</h2>
        <p className="text-sm text-muted-foreground">
          Use the list to explore events while the map is unavailable.
        </p>
        <Button type="button" variant="outline" onClick={() => this.setState({ failed: false })}>
          Retry map
        </Button>
      </div>
    );
  }
}
