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
import { Search } from "lucide-react";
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
  TRACK_SOURCE_ID, SOURCE_ID, SELECTED_SOURCE_ID, CLUSTER_LAYER_ID, POINT_LAYER_ID, addEventLayers, applyMapMode,
} from "./map-layers";
import type { ObservationTrack } from "./observation-track";
import { fitTrack, focusMapOnRequest, fitMapToEvents, getVisibleEventIds, motionDuration } from "./map-camera";
import { getPopupSafeAreaPadding, getPopupOffset, buildPopupHtml } from "./map-popup";

type EventsMapProps = {
  events: Event[];
  mode?: AtlasMapMode;
  track?: ObservationTrack;
  fullscreen?: boolean;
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
  mode = "hybrid",
  track,
  fullscreen,
  onSelectEvent,
  onSearchArea,
}: EventsMapProps) {
  const [ready, setReady] = useState(false);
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
  const focusRequestRef = useRef(focusRequest);
  const fitScopeTokenRef = useRef(fitScopeToken);
  const handledFitScopeTokenRef = useRef<symbol | null>(null);
  const lastFocusedRequestTokenRef = useRef<number | null>(null);
  const cameraIntentRef = useRef<CameraIntent>(null);

  const refitSelected = useEffectEvent(() => {
    const map = mapRef.current;
    if (!map || !ready || !focusRequest) return;
    if (track?.positions.length) fitTrack(map, track.positions);
    else focusMapOnRequest(map, events, focusRequest);
  });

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
    let timer: number | undefined;
    let first = true;
    const resizeObserver = new ResizeObserver(() => {
      updateBottomInset();
      if (!first) {
        window.clearTimeout(timer);
        timer = window.setTimeout(refitSelected, 100);
      }
      first = false;
    });

    resizeObserver.observe(mapContainer);
    const panel = document.querySelector(".explore-sheet");
    if (panel) resizeObserver.observe(panel);
    document
      .querySelectorAll<HTMLElement>("[data-map-overlay='timeline']")
      .forEach((element) => resizeObserver.observe(element));
    window.addEventListener("resize", updateBottomInset);
    updateBottomInset();

    return () => {
      window.clearTimeout(timer);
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

    const schedulePopupDismiss = () => {
      clearPopupDismiss();
      popupDismissTimeout = window.setTimeout(() => popup.remove(), 180);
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
      content?.addEventListener("mouseleave", schedulePopupDismiss);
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
      "bottom-right",
    );

    // MapLibre starts compact attribution expanded. Keep its toggle accessible
    // without covering the date control or the sheet on small screens.
    const compactCredits = () => {
      if (mapContainer.clientWidth < 1024) {
        mapContainer.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      }
    };
    map.on("resize", compactCredits);
    map.on("error", (event) => {
      if ("sourceId" in event && event.sourceId && event.sourceId !== SOURCE_ID && event.sourceId !== SELECTED_SOURCE_ID) {
        setTilesUnavailable(true);
      }
    });
    map.on("load", () => {
      compactCredits();
      addEventLayers(map, featureCollectionRef.current, selectedFeatureCollectionRef.current);
      mapContainer.dataset.ready = "true";
      setReady(true);

      map.on("click", POINT_LAYER_ID, (event) => {
        const feature = event.features?.[0];
        const id = feature?.properties?.id;

        if (typeof id === "string") {
          clearPopupDismiss();
          popup.remove();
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
        popup.options.padding = getPopupSafeAreaPadding(mapContainer);
        if (window.matchMedia("(hover: none)").matches || event.features?.[0]?.properties?.id === focusRequestRef.current?.id) return;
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
        schedulePopupDismiss();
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

    applyMapMode(map, mode);
  }, [mode, ready]);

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
    popupRef.current?.remove();
  }, [selectedEventId, fullscreen]);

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

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.getSource<maplibregl.GeoJSONSource>(TRACK_SOURCE_ID)?.setData(track?.path ?? { type: "FeatureCollection", features: [] });
    if (track?.positions.length) fitTrack(map, track.positions);
  }, [ready, track]);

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
      {supportsAtlasMapModes() && mode === "hybrid" && (
        <a href="https://www.esri.com/" target="_blank" rel="noreferrer"
          className="esri-credit">
          Powered by Esri
        </a>
      )}
      {tilesUnavailable && (
        <p role="status" className="absolute left-[var(--map-overlay-gutter)] top-24 z-10 rounded bg-black/80 px-2 py-1 text-xs text-white">
          Some map tiles are unavailable.
        </p>
      )}
      {isAreaSearchPending && !isMapMoving && !isLoading && !fullscreen && !selectedEventId ? (
        <div
          className="area-prompt"
        >
          <Button
            type="button"
            className="pointer-events-auto h-10 rounded-lg px-4"
            onClick={searchCurrentArea}
          >
            <Search aria-hidden="true" className="size-5" strokeWidth={2.25} />
            Search in this area
          </Button>
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {isAreaSearchPending && !isMapMoving && !isLoading && !fullscreen && !selectedEventId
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
