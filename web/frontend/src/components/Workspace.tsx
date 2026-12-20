import { useEffect, useState } from "react";
import { api, ApiError, downloadExport } from "../api";
import type { AppConfig, Box, ImageItem, ImagePatch, ManualPrediction, Prediction, PredictionPatch } from "../types";
import InfoPanel from "./InfoPanel";
import MapPanel from "./MapPanel";
import PredictionPanel from "./PredictionPanel";
import Viewer from "./Viewer";

interface Props {
  image: ImageItem;
  focusPredId?: number | null;
  config: AppConfig;
  onChanged: () => void;
  onDeleted: () => void;
  onUnauthorized: () => void;
}

export default function Workspace({ image, focusPredId = null, config, onChanged, onDeleted, onUnauthorized }: Props) {
  const [preds, setPreds] = useState<Prediction[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(focusPredId);
  const [stageTab, setStageTab] = useState<"image" | "map">("image");
  const [panelTab, setPanelTab] = useState<"pred" | "info">("pred");
  const [drawMode, setDrawMode] = useState(false);
  const [draft, setDraft] = useState<Box | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fail(e: unknown) {
    if (e instanceof ApiError && e.status === 401) onUnauthorized();
    else setError(e instanceof Error ? e.message : "Terjadi kesalahan.");
  }

  useEffect(() => {
    let alive = true;
    api
      .predictions(image.id)
      .then((r) => alive && setPreds(r))
      .catch((e) => alive && fail(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image.id]);

  async function predict(text: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const p = await api.predict(image.id, text);
      setPreds((l) => [...l, p]);
      setSelectedId(p.id);
      onChanged();
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function updatePrediction(id: number, patch: PredictionPatch): Promise<boolean> {
    setError(null);
    try {
      const p = await api.updatePrediction(id, patch);
      setPreds((l) => l.map((x) => (x.id === id ? p : x)));
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }

  async function removePrediction(id: number): Promise<void> {
    setError(null);
    try {
      await api.deletePrediction(id);
      setPreds((l) => l.filter((x) => x.id !== id));
      setSelectedId((s) => (s === id ? null : s));
      onChanged();
    } catch (e) {
      fail(e);
    }
  }

  async function saveDraft(body: ManualPrediction): Promise<boolean> {
    setError(null);
    try {
      const p = await api.createPrediction(image.id, body);
      setPreds((l) => [...l, p]);
      setSelectedId(p.id);
      setDraft(null);
      onChanged();
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }

  async function saveInfo(patch: ImagePatch): Promise<boolean> {
    setError(null);
    try {
      await api.updateImage(image.id, patch);
      onChanged();
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }

  async function removeImage(): Promise<void> {
    setError(null);
    try {
      await api.deleteImage(image.id);
      onDeleted();
    } catch (e) {
      fail(e);
    }
  }

  async function exportAs(fmt: "geojson" | "json" | "csv"): Promise<void> {
    setError(null);
    try {
      await downloadExport(image.id, fmt);
    } catch (e) {
      fail(e);
    }
  }

  return (
    <div className="workspace">
      <section className="stage">
        <div className="stage-bar">
          <div className="seg">
            <button type="button" className={stageTab === "image" ? "on" : ""} onClick={() => setStageTab("image")}>
              Gambar
            </button>
            <button type="button" className={stageTab === "map" ? "on" : ""} onClick={() => setStageTab("map")}>
              Peta{image.bounds ? "" : " (belum ada koordinat)"}
            </button>
          </div>
          <span className="stage-title" />
          <span className="hint">
            {image.width} × {image.height} px
          </span>
        </div>
        {error && (
          <div className="banner">
            <span>{error}</span>
            <button type="button" className="ghost" onClick={() => setError(null)} aria-label="Tutup pesan">
              ✕
            </button>
          </div>
        )}
        <div className="stage-body">
          {stageTab === "image" ? (
            <Viewer
              image={image}
              preds={preds}
              selectedId={selectedId}
              onSelect={setSelectedId}
              drawMode={drawMode}
              draft={draft}
              onDraft={setDraft}
            />
          ) : (
            <MapPanel image={image} preds={preds} selectedId={selectedId} onSelect={setSelectedId} />
          )}
        </div>
      </section>

      <aside className="panel">
        <div className="seg tabs">
          <button type="button" className={panelTab === "pred" ? "on" : ""} onClick={() => setPanelTab("pred")}>
            Prediksi ({preds.length})
          </button>
          <button type="button" className={panelTab === "info" ? "on" : ""} onClick={() => setPanelTab("info")}>
            Info &amp; ekspor
          </button>
        </div>
        {panelTab === "pred" ? (
          <PredictionPanel
            image={image}
            config={config}
            preds={preds}
            selectedId={selectedId}
            onSelect={setSelectedId}
            busy={busy}
            onPredict={predict}
            onUpdate={updatePrediction}
            onDelete={removePrediction}
            drawMode={drawMode}
            setDrawMode={(v) => {
              setDrawMode(v);
              if (v) setStageTab("image");
            }}
            draft={draft}
            onSaveDraft={saveDraft}
            onCancelDraft={() => setDraft(null)}
            readOnly={image.read_only}
          />
        ) : (
          <InfoPanel image={image} onSave={saveInfo} onDelete={removeImage} onExport={exportAs} readOnly={image.read_only} />
        )}
      </aside>
    </div>
  );
}
