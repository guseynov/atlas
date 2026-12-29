"use client";

import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import maplibregl from "maplibre-gl";
import { Map as MapIcon, Satellite, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EventPoint as Event } from "@/lib/api/event-schemas";
import {
  createEventFeatureCollection,
  createSelectedEventFeatureCollection,
} from "../event-map-utils";
import {
  getMapStyleUrl,
  MAX_MAP_ZOOM,
  supportsAtlasMapModes,
  type AtlasMapMode,
} from "../map-config";

import {
  SOURCE_ID, SELECTED_SOURCE_ID, CLUSTER_LAYER_ID, POINT_LAYER_ID, addEventLayers, applyMapMode,
} from "./map-layers";
import { focusMapOnRequest, fitMapToEvents, getVisibleEventIds, motionDuration } from "./map-camera";
import { syncPersistentPopup, getPopupSafeAreaPadding, getPopupOffset, buildPopupHtml } from "./map-popup";

type EventsMapProps = {
  events: Event[];
  selectedEventId: string | null;
  fitScopeToken: symbol;
  focusRequest: {
    id: string;
    token: number;
  } | null;
  isLoading?: boolean;
  onSelectEvent: (id: string) => void;
  onSearchArea?: (eventIds: string[]) => void;
};

type CameraIntent = "scope-fit" | "browse" | null;

export function EventsMap({
  events,
  selectedEventId,
  fitScopeToken,
  focusRequest,
  isLoading = false,
  onSelectEvent,
  onSearchArea,
}: EventsMapProps) {
  const [mapMode, setMapMode] = useState<AtlasMapMode>("hybrid");
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const [isMapMoving, setIsMapMoving] = useState(false);
  const [isAreaSearchPending, setIsAreaSearchPending] = useState(false);
  const [mapOverlayBottomInset, setMapOverlayBottomInset] = useState(170);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const featureCollection = useMemo(
    () => createEventFeatureCollection(events),
    [events],
  );
  const selectedFeatureCollection = useMemo(
    () => createSelectedEventFeatureCollection(events, selectedEventId),
    [events, selectedEventId],
  );
  const eventsRef = useRef(events);
  const loadingRef = useRef(isLoading);
  const featureCollectionRef = useRef(featureCollection);
  const selectedFeatureCollectionRef = useRef(selectedFeatureCollection);
  const selectedEventIdRef = useRef(selectedEventId);
  const focusRequestRef = useRef(focusRequest);
  const fitScopeTokenRef = useRef(fitScopeToken);
  const handledFitScopeTokenRef = useRef<symbol | null>(null);
  const lastFocusedRequestTokenRef = useRef<number | null>(null);
  const cameraIntentRef = useRef<CameraIntent>(null);

  useEffect(() => {
    const mapContainer = containerRef.current;

    if (!mapContainer || typeof ResizeObserver === "undefined") {
      return;
    }

    const updateBottomInset = () => {
      const padding = getPopupSafeAreaPadding(mapContainer);
      const nextBottomInset = typeof padding === "number" ? padding : padding.bottom;

      setMapOverlayBottomInset((currentInset) =>
        currentInset === nextBottomInset ? currentInset : nextBottomInset,
      );
    };
    const resizeObserver = new ResizeObserver(updateBottomInset);

    resizeObserver.observe(mapContainer);
    document
      .querySelectorAll<HTMLElement>("[data-map-overlay='timeline']")
      .forEach((element) => resizeObserver.observe(element));
    window.addEventListener("resize", updateBottomInset);
    updateBottomInset();

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateBottomInset);
    };
  }, []);

  const selectEvent = useEffectEvent((id: string) => {
    onSelectEvent(id);
  });

  useEffect(() => {
    eventsRef.current = events;
    loadingRef.current = isLoading;
    featureCollectionRef.current = featureCollection;
    selectedFeatureCollectionRef.current = selectedFeatureCollection;
    selectedEventIdRef.current = selectedEventId;
    focusRequestRef.current = focusRequest;
    fitScopeTokenRef.current = fitScopeToken;
  }, [
    isLoading,
    events,
    featureCollection,
    selectedFeatureCollection,
    selectedEventId,
    focusRequest,
    fitScopeToken,
  ]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const mapContainer = containerRef.current;
    const map = new maplibregl.Map({
      container: mapContainer,
      style: getMapStyleUrl(),
      center: [12, 18],
      zoom: 1.05,
      minZoom: 0.6,
      maxZoom: MAX_MAP_ZOOM,
      attributionControl: false,
      renderWorldCopies: false,
    });
    let popupDismissTimeout: number | null = null;

    const clearPopupDismiss = () => {
      if (popupDismissTimeout !== null) {
        window.clearTimeout(popupDismissTimeout);
        popupDismissTimeout = null;
      }
    };

    const restorePersistentPopup = () => {
      clearPopupDismiss();
      syncPersistentPopup(
        map,
        eventsRef.current,
        selectedEventIdRef.current,
        popupRef.current,
      );
    };

    const schedulePopupRestore = () => {
      clearPopupDismiss();
      popupDismissTimeout = window.setTimeout(restorePersistentPopup, 180);
    };

    mapRef.current = map;
    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: getPopupOffset(14),
      focusAfterOpen: false,
      padding: getPopupSafeAreaPadding(containerRef.current),
      className: "event-map-popup",
    });
    popup.on("open", () => {
      const content = popup.getElement().querySelector<HTMLElement>(".maplibregl-popup-content");

      content?.addEventListener("mouseenter", clearPopupDismiss);
      content?.addEventListener("mouseleave", schedulePopupRestore);
    });
    popupRef.current = popup;

    map.addControl(
      new maplibregl.NavigationControl({
        showCompass: false,
      }),
      "bottom-left",
    );
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "top-right",
    );

    map.on("error", (event) => {
      if ("sourceId" in event && event.sourceId && event.sourceId !== SOURCE_ID && event.sourceId !== SELECTED_SOURCE_ID) {
        setTilesUnavailable(true);
      }
    });
    map.on("load", () => {
      addEventLayers(map, featureCollectionRef.current, selectedFeatureCollectionRef.current);
      mapContainer.dataset.ready = "true";

      map.on("click", POINT_LAYER_ID, (event) => {
        const feature = event.features?.[0];
        const id = feature?.properties?.id;

        if (typeof id === "string") {
          clearPopupDismiss();
          selectedEventIdRef.current = id;
          selectEvent(id);
        }
      });

      map.on("click", CLUSTER_LAYER_ID, (event) => {
        const center = event.lngLat;

        cameraIntentRef.current = "browse";
        map.easeTo({
          center,
          zoom: Math.min(map.getZoom() + 2, MAX_MAP_ZOOM),
          duration: motionDuration(650),
        });
      });

      map.on("mouseenter", POINT_LAYER_ID, (event) => {
        clearPopupDismiss();
        map.getCanvas().style.cursor = "pointer";
        const feature = event.features?.[0];
        const coordinates = feature?.geometry?.type === "Point"
          ? (feature.geometry.coordinates as [number, number])
          : null;

        if (!feature || !coordinates || !popupRef.current) {
          return;
        }

        popupRef.current
          .setOffset(getPopupOffset(14))
          .setLngLat(coordinates)
          .setHTML(buildPopupHtml(feature.properties))
          .addTo(map);
      });

      map.on("mouseleave", POINT_LAYER_ID, () => {
        map.getCanvas().style.cursor = "";
        schedulePopupRestore();
      });

      const markUserCameraIntent = (event?: unknown) => {
        const originalEvent = event && typeof event === "object" && "originalEvent" in event
          ? (event as { originalEvent?: unknown }).originalEvent
          : null;

        if (originalEvent) {
          cameraIntentRef.current = "browse";
        }
      };
      const handleMoveStart = () => {
        cameraIntentRef.current ??= "browse";
        setIsMapMoving(true);
      };
      const handleMoveEnd = () => {
        const completedIntent = cameraIntentRef.current;

        cameraIntentRef.current = null;
        setIsMapMoving(false);

        if (completedIntent) {
          setIsAreaSearchPending(completedIntent !== "scope-fit");
        }
      };
      const handleResize = () => {
        if (cameraIntentRef.current !== "scope-fit") {
          setIsAreaSearchPending(true);
        }
      };

      map.on("dragstart", markUserCameraIntent);
      map.on("zoomstart", markUserCameraIntent);
      map.on("rotatestart", markUserCameraIntent);
      map.on("movestart", handleMoveStart);
      map.on("moveend", handleMoveEnd);
      map.on("resize", handleResize);

      const initialFocusRequest = focusRequestRef.current;

      if (initialFocusRequest) {
        cameraIntentRef.current = "browse";
        if (focusMapOnRequest(map, eventsRef.current, initialFocusRequest)) {
          lastFocusedRequestTokenRef.current = initialFocusRequest.token;
        }
        handledFitScopeTokenRef.current = fitScopeTokenRef.current;
      } else if (!loadingRef.current) {
        cameraIntentRef.current = "scope-fit";

        if (fitMapToEvents(map, eventsRef.current)) {
          handledFitScopeTokenRef.current = fitScopeTokenRef.current;
        }
      }

      if (!map.isMoving()) {
        cameraIntentRef.current = null;
      }

      syncPersistentPopup(
        map,
        eventsRef.current,
        selectedEventIdRef.current,
        popupRef.current,
      );
    });

    return () => {
      clearPopupDismiss();
      popupRef.current?.remove();
      popupRef.current = null;
      delete mapContainer.dataset.ready;
      map.remove();
      mapRef.current = null;
      cameraIntentRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    applyMapMode(map, mapMode);
  }, [mapMode]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;

    if (!source) {
      return;
    }

    source.setData({
      ...featureCollection,
    });
  }, [featureCollection]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    const source = map.getSource(SELECTED_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;

    if (!source) {
      return;
    }

    source.setData({
      ...selectedFeatureCollection,
    });
  }, [selectedFeatureCollection]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    syncPersistentPopup(
      map,
      events,
      selectedEventId,
      popupRef.current,
    );
  }, [events, selectedEventId]);

  useEffect(() => {
    const map = mapRef.current;

    if (
      !map
      || !focusRequest
      || lastFocusedRequestTokenRef.current === focusRequest.token
    ) {
      return;
    }

    cameraIntentRef.current = "browse";

    if (focusMapOnRequest(map, events, focusRequest)) {
      handledFitScopeTokenRef.current = fitScopeTokenRef.current;
      lastFocusedRequestTokenRef.current = focusRequest.token;
    } else if (!map.isMoving()) {
      cameraIntentRef.current = null;
    }
  }, [events, focusRequest]);

  useEffect(() => {
    const map = mapRef.current;

    if (
      !map
      || isLoading
      || !map.getSource(SOURCE_ID)
      || handledFitScopeTokenRef.current === fitScopeToken
    ) {
      return;
    }

    map.stop();
    cameraIntentRef.current = "scope-fit";
    setIsAreaSearchPending(false);

    if (events.length === 0) {
      cameraIntentRef.current = null;
      return;
    }

    if (fitMapToEvents(map, events)) {
      handledFitScopeTokenRef.current = fitScopeToken;
    }

    if (!map.isMoving()) {
      cameraIntentRef.current = null;
    }
  }, [events, fitScopeToken, isLoading]);

  const searchCurrentArea = () => {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    onSearchArea?.(getVisibleEventIds(map, eventsRef.current));
    setIsAreaSearchPending(false);
  };

  return (
    <div
      className="event-map-shell relative h-full w-full overflow-hidden bg-background"
      style={{
        "--map-overlay-bottom": `${mapOverlayBottomInset}px`,
      } as CSSProperties}
    >
      <div
        ref={containerRef}
        role="region"
        aria-label="Event map"
        data-testid="events-map"
        className="h-full w-full"
      />
      {supportsAtlasMapModes() && mapMode === "hybrid" && (
        <a href="https://www.esri.com/" target="_blank" rel="noreferrer"
          className="absolute left-[var(--map-overlay-gutter)] top-16 z-10 rounded bg-black/80 px-2 py-1 text-xs text-white hover:underline">
          Powered by Esri
        </a>
      )}
      {supportsAtlasMapModes() ? (
        <div
          aria-label="Map appearance"
          className="absolute left-[var(--map-overlay-gutter)] top-4 z-20 flex overflow-hidden rounded-lg border border-border bg-[var(--panel-strong)] p-1 shadow-md"
          role="group"
        >
          {([
            { mode: "hybrid", Icon: Satellite },
            { mode: "atlas", Icon: MapIcon },
          ] as const).map(({ mode, Icon }) => (
            <button
              key={mode}
              type="button"
              aria-pressed={mapMode === mode}
              onClick={() => setMapMode(mode)}
              className="flex min-h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold capitalize text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-[var(--brand)] aria-pressed:text-primary-foreground"
            >
              <Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.8} />
              {mode}
            </button>
          ))}
        </div>
      ) : null}
      {tilesUnavailable && (
        <p role="status" className="absolute left-[var(--map-overlay-gutter)] top-44 sm:top-24 z-10 rounded bg-black/80 px-2 py-1 text-xs text-white">
          Some map tiles are unavailable.
        </p>
      )}
      {isAreaSearchPending && !isMapMoving && !isLoading ? (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))_+_4.75rem)] z-30 flex justify-center px-4 lg:bottom-[var(--map-overlay-bottom)]"
        >
          <Button
            type="button"
            className="pointer-events-auto h-12 rounded-lg border-[var(--brand-strong)] px-6 text-base shadow-[0_4px_8px_rgba(0,0,0,0.42)]"
            onClick={searchCurrentArea}
          >
            <Search aria-hidden="true" className="size-5" strokeWidth={2.25} />
            Search in this area
          </Button>
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {isAreaSearchPending && !isMapMoving && !isLoading
          ? "Map moved. Search in this area to update event results."
          : ""}
      </p>
      {isLoading ? (
        <div className="pointer-events-none absolute inset-0 bg-black/20">
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-muted-foreground">
            Updating events
          </div>
        </div>
      ) : null}
    </div>
  );
}
