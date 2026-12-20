import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError, getToken, setToken } from "./api";
import DatasetPage from "./components/DatasetPage";
import HistoryPage from "./components/HistoryPage";
import HomePage from "./components/HomePage";
import type { View } from "./components/HomePage";
import LoginScreen from "./components/LoginScreen";
import MapDetectPage from "./components/MapDetectPage";
import ModelsPage from "./components/ModelsPage";
import RankingPage from "./components/RankingPage";
import StatusPill from "./components/StatusPill";
import Sidebar from "./components/Sidebar";
import Workspace from "./components/Workspace";
import type { AppConfig, ImageItem, User } from "./types";

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [items, setItems] = useState<ImageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ImageItem | null>(null);
  const [focusPredId, setFocusPredId] = useState<number | null>(null);
  const [view, setView] = useState<View>("home");
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sv-side-collapsed") === "1";
    } catch {
      return false;
    }
  });
  function toggleSide() {
    if (window.matchMedia("(max-width: 960px)").matches) return setMenu((v) => !v);
    setCollapsed((v) => {
      try {
        localStorage.setItem("sv-side-collapsed", v ? "0" : "1");
      } catch {
        /* abaikan */
      }
      return !v;
    });
  }
  const [needToken, setNeedToken] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  /** Sesi/token ditolak server: minta masuk lagi. */
  const unauthorized = useCallback(() => {
    setToken("");
    setUser(null);
    setNeedToken(true);
  }, []);

  useEffect(() => {
    api
      .config()
      .then((c) => {
        setConfig(c);
        if (c.auth_mode === "google") {
          if (!getToken()) return setAuthChecked(true);
          api
            .me()
            .then(setUser)
            .catch(() => setToken(""))
            .finally(() => setAuthChecked(true));
        } else {
          setAuthChecked(true);
          if (c.auth_required && !getToken()) unauthorized();
        }
      })
      .catch((e) => setFatal(e instanceof Error ? e.message : "Tidak bisa memuat konfigurasi."));
  }, []);

  async function googleCredential(credential: string) {
    setLoginBusy(true);
    setLoginErr(null);
    try {
      const r = await api.googleLogin(credential);
      setToken(r.token);
      setItems([]);
      setSelected(null);
      setView("home");
      setUser(r.user);
      setNeedToken(false);
    } catch (e) {
      setLoginErr(e instanceof Error ? e.message : "Gagal masuk.");
    } finally {
      setLoginBusy(false);
    }
  }

  function logout() {
    setToken("");
    setUser(null);
    setItems([]);
    setTotal(0);
    setSelected(null);
    setView("home");
    setNeedToken(true);
  }

  const load = useCallback(async (query: string) => {
    setLoading(true);
    try {
      const res = await api.images(query);
      setItems(res.items);
      setTotal(res.total);
      setListError(null);
      // Perbarui data gambar yang sedang dibuka (judul, jumlah prediksi, koordinat)
      setSelected((prev) => (prev ? (res.items.find((i) => i.id === prev.id) ?? prev) : prev));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) unauthorized();
      else setListError(e instanceof Error ? e.message : "Gagal memuat daftar gambar.");
    } finally {
      setLoading(false);
    }
  }, [unauthorized]);

  useEffect(() => {
    if (!config || needToken || (config.auth_mode === "google" && !user)) return;
    const t = setTimeout(() => void load(q), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [config, needToken, user, q, load]);

  function openImage(img: ImageItem, predId: number | null) {
    setSelected(img);
    setFocusPredId(predId);
    setView("workspace");
    void load(q);
  }

  /** Setelah ubah/hapus di Riwayat: muat ulang daftar dan lepas pilihan kalau gambarnya sudah tidak ada. */
  async function afterHistoryChange() {
    await load(q);
    if (selected) {
      try {
        setSelected(await api.image(selected.id));
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) setSelected(null);
      }
    }
  }

  async function openFromRanking(imageId: number, predId: number) {
    try {
      const img = await api.image(imageId);
      setSelected(img);
      setFocusPredId(predId);
      setView("workspace");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) unauthorized();
      else setListError(e instanceof Error ? e.message : "Gagal membuka gambar.");
    }
  }

  function submitToken(e: FormEvent) {
    e.preventDefault();
    setToken(tokenInput.trim());
    setTokenInput("");
    setNeedToken(false);
    void load(q);
  }

  if (fatal) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h2>Server tidak terjangkau</h2>
          <p className="error">{fatal}</p>
          <p className="hint">Pastikan container berjalan: docker compose ps</p>
        </div>
      </div>
    );
  }
  if (!config || !authChecked) return <div className="center-screen hint">Memuat…</div>;

  if (config.auth_mode === "google" && !user) {
    return <LoginScreen clientId={config.google_client_id ?? ""} error={loginErr} busy={loginBusy} onCredential={(c) => void googleCredential(c)} />;
  }

  if (needToken && config.auth_mode !== "google") {
    return (
      <div className="center-screen">
        <form className="card narrow stack" onSubmit={submitToken}>
          <h2>Masuk</h2>
          <p className="hint">Masukkan token akses yang diatur di API_TOKENS.</p>
          <label className="field">
            <span>Token</span>
            <input type="password" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} autoFocus />
          </label>
          {getToken() && <p className="error">Token sebelumnya ditolak server.</p>}
          <button type="submit" disabled={!tokenInput.trim()}>
            Masuk
          </button>
        </form>
      </div>
    );
  }

  const TITLES: Record<View, string> = {
    home: "Deteksi baru",
    workspace: selected?.title ?? "Ruang kerja",
    history: "Kelola riwayat",
    ranking: "Peringkat deteksi",
    map: "Deteksi dari peta",
    dataset: "Dataset contoh",
    models: "Performa model",
  };

  function go(v: View) {
    setView(v);
    setMenu(false);
  }

  return (
    <div className={`shell${collapsed ? " collapsed" : ""}`}>
      <Sidebar
        view={view}
        config={config}
        items={items}
        total={total}
        loading={loading}
        error={listError}
        selectedId={selected?.id ?? null}
        q={q}
        open={menu}
        onQ={setQ}
        onNavigate={go}
        onSelect={(img) => {
          setMenu(false);
          openImage(img, null);
        }}
        onClose={() => setMenu(false)}
        user={user}
        onLogout={config.auth_required ? logout : null}
      />

      <div className="main-col">
        <header className="top">
          <button type="button" className="ghost menu-btn" onClick={toggleSide} aria-label={collapsed ? "Buka sidebar" : "Tutup sidebar"} title={collapsed ? "Buka sidebar" : "Tutup sidebar"}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
              <path d="M9.5 4.5v15" />
            </svg>
          </button>
          <h1>{TITLES[view]}</h1>
          <StatusPill />
          {user ? (
            <div className="top-user" title={user.email}>
              {user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : <span className="avatar">{(user.name || user.email)[0].toUpperCase()}</span>}
              <span className="top-user-name">{(user.name || user.email).split(" ")[0]}</span>
              {config.auth_required && (
                <button type="button" className="ghost small" onClick={logout}>
                  Keluar
                </button>
              )}
            </div>
          ) : (
            <span className="top-user off" title="Isi GOOGLE_CLIENT_ID di .env server untuk mengaktifkan login Google.">
              Login Google belum aktif
            </span>
          )}
        </header>

        <div className={`content${view === "workspace" || view === "map" ? " fill" : ""}`}>
          {view === "home" && (
            <HomePage
              config={config}
              onOpenImage={(img, predId) => openImage(img, predId)}
              onListChanged={() => void load(q)}
              onUnauthorized={() => unauthorized()}
              onNavigate={go}
            />
          )}
          {view === "history" && (
            <HistoryPage
              items={items}
              total={total}
              loading={loading}
              error={listError}
              q={q}
              onQ={setQ}
              onOpen={(img) => openImage(img, null)}
              onChanged={() => void afterHistoryChange()}
              onUnauthorized={() => unauthorized()}
            />
          )}
          {view === "map" && (
            <MapDetectPage config={config} onOpenImage={(img, predId) => openImage(img, predId)} onSaved={() => void load(q)} onUnauthorized={unauthorized} />
          )}
          {view === "dataset" && <DatasetPage onOpen={(i, p) => void openFromRanking(i, p)} onUnauthorized={() => unauthorized()} />}
          {view === "models" && <ModelsPage />}
          {view === "ranking" && <RankingPage onOpen={(i, p) => void openFromRanking(i, p)} onUnauthorized={() => unauthorized()} />}
          {view === "workspace" &&
            (selected ? (
              <Workspace
                key={`${selected.id}:${focusPredId ?? ""}`}
                image={selected}
                focusPredId={focusPredId}
                config={config}
                onChanged={() => void load(q)}
                onDeleted={() => {
                  setSelected(null);
                  setView("home");
                  void load(q);
                }}
                onUnauthorized={() => unauthorized()}
              />
            ) : (
              <div className="empty-main">
                <h2>Pilih gambar dari riwayat</h2>
                <p className="hint">Atau mulai deteksi baru dari beranda.</p>
                <button type="button" onClick={() => go("home")}>
                  Deteksi baru
                </button>
              </div>
            ))}
        </div>
      </div>

    </div>
  );
}
