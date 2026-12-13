"use client";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

/**
 * Free street map for "Use my location" and the optional pin on a new place (M-092).
 * OpenFreeMap serves OpenStreetMap vector tiles with no key, no account and no usage limits;
 * MapLibre adds the required OpenStreetMap credit itself. The worker file is served from our own
 * origin (scripts/copy-map-worker.mjs) so the CSP stays tight. Nothing here stores a position:
 * the caller decides what, if anything, is sent to the server.
 */
export const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

export type MapPoint = { latitude: number; longitude: number };
export type MapPlace = MapPoint & { id: string; name: string };

let workerSet = false;
function prepareWorker() {
  if (workerSet) return;
  maplibregl.setWorkerUrl(`/maplibre/maplibre-gl-worker-${maplibregl.getVersion()}.js`);
  workerSet = true;
}

export default function LocationMap({ center, zoom = 14, device, places = [], pin, onPin, onChoosePlace, label }: {
  center: MapPoint;
  zoom?: number;
  /** The device's position, shown as a dot. */
  device?: MapPoint | null;
  places?: MapPlace[];
  /** A pin the member can drag, or move by tapping the map. */
  pin?: MapPoint | null;
  onPin?(point: MapPoint): void;
  onChoosePlace?(id: string): void;
  label: string;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pinMarker = useRef<maplibregl.Marker | null>(null);
  const others = useRef<maplibregl.Marker[]>([]);
  const callbacks = useRef({ onPin, onChoosePlace });
  callbacks.current = { onPin, onChoosePlace };
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    let created: maplibregl.Map;
    try {
      prepareWorker();
      created = new maplibregl.Map({
        container: container.current,
        style: MAP_STYLE,
        center: [center.longitude, center.latitude],
        zoom,
        attributionControl: { compact: true },
        cooperativeGestures: false,
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch {
      // No WebGL, or the browser refused the map. The list beside it still works.
      setFailed(true);
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    let loaded = false;
    created.on("load", () => { loaded = true; });
    created.on("error", () => { if (!loaded) setFailed(true); });
    created.on("click", (event) => {
      if (!callbacks.current.onPin) return;
      callbacks.current.onPin({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
    });
    map.current = created;
    return () => { created.remove(); map.current = null; pinMarker.current = null; others.current = []; };
    // The map is created once; later changes move markers and the view instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { map.current?.easeTo({ center: [center.longitude, center.latitude], zoom }); }, [center.latitude, center.longitude, zoom]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    for (const marker of others.current) marker.remove();
    others.current = [];
    if (device) {
      const dot = document.createElement("span");
      dot.className = "ct-map-device";
      dot.setAttribute("aria-hidden", "true");
      others.current.push(new maplibregl.Marker({ element: dot }).setLngLat([device.longitude, device.latitude]).addTo(current));
    }
    for (const place of places) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ct-map-place";
      button.textContent = place.name;
      button.addEventListener("click", (event) => { event.stopPropagation(); callbacks.current.onChoosePlace?.(place.id); });
      others.current.push(new maplibregl.Marker({ element: button, anchor: "bottom" }).setLngLat([place.longitude, place.latitude]).addTo(current));
    }
  }, [device?.latitude, device?.longitude, places]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    if (!pin) { pinMarker.current?.remove(); pinMarker.current = null; return; }
    if (!pinMarker.current) {
      const marker = new maplibregl.Marker({ color: "#7b2d5c", draggable: Boolean(onPin) }).setLngLat([pin.longitude, pin.latitude]).addTo(current);
      marker.on("dragend", () => { const at = marker.getLngLat(); callbacks.current.onPin?.({ latitude: at.lat, longitude: at.lng }); });
      pinMarker.current = marker;
    } else pinMarker.current.setLngLat([pin.longitude, pin.latitude]);
  }, [pin?.latitude, pin?.longitude, onPin]);

  if (failed) return <p className="ct-field-note" role="status">The map could not load on this device. You can still choose or add your place without it.</p>;
  return <div ref={container} className="ct-location-map" role="region" aria-label={label} />;
}
