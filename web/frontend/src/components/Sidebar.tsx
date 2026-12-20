import Logo from "./Logo";
import type { AppConfig, ImageItem, User } from "../types";
import { thumb } from "../util";
import type { View } from "./HomePage";

interface Props {
  view: View;
  config: AppConfig;
  items: ImageItem[];
  total: number;
  loading: boolean;
  error: string | null;
  selectedId: number | null;
  q: string;
  open: boolean;
  onQ: (v: string) => void;
  onNavigate: (v: View) => void;
  onSelect: (img: ImageItem) => void;
  onClose: () => void;
  user: User | null;
  onLogout: (() => void) | null;
}

const NAV: { view: View; label: string; icon: string }[] = [
  { view: "map", label: "Deteksi dari peta", icon: "M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 7zM9 4v13M15 7v12.5" },
  { view: "dataset", label: "Dataset", icon: "M4 6h16M4 12h16M4 18h10" },
  { view: "models", label: "Performa model", icon: "M5 20V10M12 20V4M19 20v-7" },
  { view: "ranking", label: "Peringkat", icon: "M12 3l2.6 5.5 6 .8-4.4 4.1 1.1 6L12 16.6 6.7 19.4l1.1-6L3.4 9.3l6-.8z" },
  { view: "history", label: "Kelola riwayat", icon: "M12 8v4l3 2M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export default function Sidebar({ view, config, items, total, loading, error, selectedId, q, open, onQ, onNavigate, onSelect, onClose, user, onLogout }: Props) {
  return (
    <>
      {open && <div className="scrim" onClick={onClose} />}
      <aside className={`side${open ? " open" : ""}`}>
        <button type="button" className="side-brand" onClick={() => onNavigate("home")} aria-label="Ke beranda">
          <Logo size={30} />
          <span className="brand-name">SatVision <b>GIS</b></span>
        </button>

        <button type="button" className={`side-new${view === "home" ? " active" : ""}`} onClick={() => onNavigate("home")}>
          <Icon d="M12 5v14M5 12h14" />
          Deteksi baru
        </button>

        <nav className="side-nav" aria-label="Menu">
          {NAV.map((n) => (
            <button key={n.view} type="button" className={view === n.view ? "active" : ""} onClick={() => onNavigate(n.view)}>
              <Icon d={n.icon} />
              {n.label}
            </button>
          ))}
        </nav>

        <div className="side-label">
          <span>Riwayat</span>
          <span className="side-count">{loading ? "…" : total}</span>
        </div>
        <input className="side-search" type="search" value={q} onChange={(e) => onQ(e.target.value)} placeholder="Cari gambar" aria-label="Cari gambar" />
        {error && <p className="error pad">{error}</p>}
        <ul className="side-list">
          {items.map((img) => (
            <li key={img.id}>
              <button type="button" className={`side-item${view === "workspace" && img.id === selectedId ? " active" : ""}`} onClick={() => onSelect(img)} title={img.title}>
                <img src={thumb(img.url, 64)} alt="" loading="lazy" />
                <span className="side-item-text">{img.title}</span>
                {img.prediction_count > 0 && <span className="side-item-n">{img.prediction_count}</span>}
              </button>
            </li>
          ))}
          {!loading && items.length === 0 && !error && <li className="side-empty">{q ? "Tidak ada yang cocok." : "Belum ada gambar."}</li>}
        </ul>

        {user && (
          <div className="side-user" title={user.email}>
            {user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : <span className="avatar">{(user.name || user.email)[0].toUpperCase()}</span>}
            <div className="side-user-text">
              <strong>{user.name || user.email}</strong>
              <span>{user.email}</span>
            </div>
          </div>
        )}
        <div className="side-foot">
          <span className="pill" title="Model yang dipakai">
            {config.model}
          </span>
          {onLogout && (
            <button type="button" className="ghost" onClick={onLogout}>
              Keluar
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
