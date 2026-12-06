import { useEffect, useRef, useState } from 'react';
import { decodeSyncCode, encodeSyncCode, type SyncConfig } from '../lib/sync/code';
import type { SyncState } from '../lib/sync/engine';
import type { ConnectResult } from '../lib/sync/useSync';
import { formatTime } from './SyncButton';

interface SyncDialogProps {
  config: SyncConfig | null;
  state: SyncState;
  onConnect: (config: SyncConfig) => Promise<ConnectResult>;
  onDisconnect: () => void;
  onSyncNow: () => void;
  onClose: () => void;
}

const DEFAULT_REPO = 'tim-hilde/urlaubsplaner-data';
const GUIDE_URL = 'https://github.com/tim-hilde/urlaubsplaner#sync-einrichten';

function formatLastSynced(ts: number): string {
  const date = new Date(ts);
  const time = formatTime(ts);
  if (date.toDateString() === new Date().toDateString()) return `heute, ${time}`;
  const day = date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${day}, ${time}`;
}

function CodeField({ code }: { code: string }) {
  return (
    <div className="sync-code-row">
      <input className="sync-input" readOnly value={code} aria-label="Sync-Code" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="sync-btn" onClick={() => void navigator.clipboard?.writeText(code)}>
        Kopieren
      </button>
    </div>
  );
}

export function SyncDialog({ config, state, onConnect, onDisconnect, onSyncNow, onClose }: SyncDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [setupCode, setSetupCode] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [code, setCode] = useState('');
  const [repo, setRepo] = useState(DEFAULT_REPO);
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const close = () => ref.current?.close();

  const connect = async (next: SyncConfig, announce: boolean) => {
    setBusy(true);
    setError(null);
    const result = await onConnect(next);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (announce) setSetupCode(encodeSyncCode(next));
  };

  const connectWithCode = () => {
    const decoded = decodeSyncCode(code);
    if (!decoded) {
      setError('Ungültiger Sync-Code');
      return;
    }
    void connect(decoded, false);
  };

  const setup = () => {
    const next = { repo: repo.trim(), token: token.trim(), password };
    if (!decodeSyncCode(encodeSyncCode(next))) {
      setError('Bitte Repo (Nutzer/Name), Token und Passwort ausfüllen');
      return;
    }
    void connect(next, true);
  };

  let body;
  if (setupCode !== null) {
    body = (
      <>
        <p className="sync-text">
          Fertig. Speichere diesen Sync-Code in deinem Passwort-Manager. Damit verbindest du weitere Geräte und holst
          deine Daten nach einem gelöschten Browser-Cache zurück.
        </p>
        <CodeField code={setupCode} />
        <div className="sync-actions">
          <button type="button" className="sync-btn" onClick={close}>Schließen</button>
        </div>
      </>
    );
  } else if (config) {
    body = (
      <>
        <p className="sync-text">Verbunden mit {config.repo}</p>
        {state.lastSyncedAt !== undefined && (
          <p className="sync-meta">Zuletzt synchronisiert: {formatLastSynced(state.lastSyncedAt)}</p>
        )}
        {state.status === 'error' && <p className="sync-error">{state.message}</p>}
        {state.status === 'offline' && (
          <p className="sync-error">Keine Verbindung – Änderungen werden nachgeholt</p>
        )}
        <div className="sync-actions">
          <button type="button" className="sync-btn" onClick={onSyncNow}>Jetzt synchronisieren</button>
          <button type="button" className="sync-btn" onClick={() => setShowCode((v) => !v)}>Sync-Code anzeigen</button>
          <button type="button" className="sync-btn" onClick={onDisconnect}>Auf diesem Gerät trennen</button>
        </div>
        {showCode && <CodeField code={encodeSyncCode(config)} />}
        <div className="sync-actions">
          <button type="button" className="sync-btn" onClick={close}>Schließen</button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p className="sync-text">
          Deine Daten werden verschlüsselt in einem privaten GitHub-Repo gespeichert. Das Passwort verlässt nie diesen
          Browser.
        </p>
        <p className="sync-text">
          Liegen auf GitHub schon Daten, ersetzen sie beim Verbinden die Daten auf diesem Gerät.
        </p>
        <label className="sync-field">
          <span className="sync-label">Sync-Code</span>
          <input className="sync-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="UP1.…" />
        </label>
        <div className="sync-actions">
          <button type="button" className="sync-btn" onClick={connectWithCode} disabled={busy}>Verbinden</button>
        </div>
        <div className="sync-divider">oder neu einrichten</div>
        <label className="sync-field">
          <span className="sync-label">Repo</span>
          <input className="sync-input" value={repo} onChange={(e) => setRepo(e.target.value)} />
        </label>
        <label className="sync-field">
          <span className="sync-label">Token</span>
          <input className="sync-input" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" />
        </label>
        <label className="sync-field">
          <span className="sync-label">Passwort</span>
          <input className="sync-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <div className="sync-actions">
          <button type="button" className="sync-btn" onClick={setup} disabled={busy}>Einrichten</button>
        </div>
        {error && <p className="sync-error" role="alert">{error}</p>}
        <div className="sync-footer">
          <a href={GUIDE_URL} target="_blank" rel="noreferrer">Anleitung: Token anlegen →</a>
          <button type="button" className="sync-btn" onClick={close}>Schließen</button>
        </div>
      </>
    );
  }

  return (
    <dialog ref={ref} className="sync-dialog" onClose={onClose}>
      <h2 className="sync-title">Sync mit GitHub</h2>
      {body}
    </dialog>
  );
}
