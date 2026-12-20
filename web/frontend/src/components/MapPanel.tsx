import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Bounds, ImageItem, Prediction } from "../types";
import { boxToRing } from "../util";

interface Props {
  image: ImageItem;
  preds: Prediction[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}

function collection(preds: Prediction[], b: Bounds, selectedId: number | null) {
  return {
    type: "FeatureCollection",
    features: preds.map((p) => ({
      type: "Feature",
      properties: { id: p.id, text: p.query_text, selected: p.id === selectedId ? 1 : 0 },
      geometry: { type: "Polygon", coordinates: [boxToRing(p.box, b)] },
    })),
  };
}

export default function MapPanel(props: Props) {
  const b = props.image.bounds;
  if (!b) {
    return (
      <div className="empty-note">
        <strong>Peta belum tersedia</strong>
        <p>Isi koordinat gambar di tab “Info” (west, south, east, north) untuk menampilkan gambar dan kotaknya di peta.</p>
      </div>
    );
  }
  // key: peta dibuat ulang kalau gambar atau koordinatnya berganti
  return <MapInner key={`${props.image.id}:${b.west},${b.south},${b.east},${b.north}`} {...props} bounds={b} />;
}

function MapInner({ image, preds, selectedId, onSelect, bounds: b }: Props & { bounds: Bounds }) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!el.current) return;
    const map = new maplibregl.Map({
      container: el.current,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: "raster",
            tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
            tileSize: 256,
            maxzoom: 17,
            attribution: "Basemap © Esri, Maxar, Earthstar Geographics",
          },
        },
        layers: [{ id: "basemap", type: "raster", source: "basemap" }],
      },
      bounds: [
        [b.west, b.south],
        [b.east, b.north],
      ],
      fitBoundsOptions: { padding: 40 },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

    map.on("load", () => {
      map.addSource("photo", {
        type: "image",
        url: image.url,
        coordinates: [
          [b.west, b.north],
          [b.east, b.north],
          [b.east, b.south],
          [b.west, b.south],
        ],
      });
      map.addLayer({ id: "photo", type: "raster", source: "photo", paint: { "raster-opacity": 0.9 } });
      map.addSource("preds", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "preds-fill",
        type: "fill",
        source: "preds",
        paint: { "fill-color": ["case", ["==", ["get", "selected"], 1], "#fbbf24", "#5b8cff"], "fill-opacity": 0.25 },
      });
      map.addLayer({
        id: "preds-line",
        type: "line",
        source: "preds",
        paint: { "line-color": ["case", ["==", ["get", "selected"], 1], "#fbbf24", "#5b8cff"], "line-width": 2 },
      });
      map.on("click", "preds-fill", (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === "number") onSelectRef.current(id);
      });
      map.on("mouseenter", "preds-fill", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "preds-fill", () => (map.getCanvas().style.cursor = ""));
      setReady(true);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    const src = mapRef.current?.getSource("preds") as { setData: (d: unknown) => void } | undefined;
    src?.setData(collection(preds, b, selectedId));
  }, [ready, preds, selectedId, b]);

  return <div ref={el} className="map" />;
}
