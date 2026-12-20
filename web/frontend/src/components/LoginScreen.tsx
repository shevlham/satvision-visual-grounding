import { useEffect, useRef, useState } from "react";
import Logo from "./Logo";

interface GoogleId {
  initialize: (o: { client_id: string; callback: (r: { credential?: string }) => void; auto_select?: boolean }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let gsiPromise: Promise<void> | null = null;
function loadGsi(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gsiPromise = null;
        reject(new Error("Tidak bisa memuat Google Sign-In. Periksa koneksi internet atau pemblokir iklan."));
      };
      document.head.appendChild(s);
    });
  }
  return gsiPromise;
}

interface Props {
  clientId: string;
  error: string | null;
  busy: boolean;
  onCredential: (credential: string) => void;
}

/** Layar masuk: tombol resmi "Sign in with Google". Server memeriksa tokennya, bukan browser. */
export default function LoginScreen({ clientId, error, busy, onCredential }: Props) {
  const btn = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [loadErr, setLoadErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadGsi()
      .then(() => {
        if (!alive || !btn.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (r) => r.credential && cb.current(r.credential),
        });
        window.google.accounts.id.renderButton(btn.current, {
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text: "signin_with",
          logo_alignment: "left",
          width: 280,
        });
      })
      .catch((e: unknown) => alive && setLoadErr(e instanceof Error ? e.message : "Gagal memuat Google Sign-In."));
    return () => {
      alive = false;
    };
  }, [clientId]);

  return (
    <div className="center-screen">
      <div className="card login-card">
        <Logo size={44} />
        <h2>
          SatVision <b className="grad">GIS</b>
        </h2>
        <p className="hint">Masuk dengan akun Google. Riwayat deteksimu tersimpan di akunmu sendiri dan tidak terlihat oleh pengguna lain.</p>
        <div className={`login-btn${busy ? " busy" : ""}`} ref={btn} />
        {busy && <p className="hint">Memeriksa akun…</p>}
        {(error || loadErr) && <p className="error">{error ?? loadErr}</p>}
      </div>
    </div>
  );
}
