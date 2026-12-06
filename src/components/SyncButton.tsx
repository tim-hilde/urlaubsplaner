import type { SyncState } from '../lib/sync/engine';

interface SyncButtonProps {
  state: SyncState;
  onClick: () => void;
}

const LABELS: Record<SyncState['status'], string> = {
  off: 'sync aus',
  syncing: 'sync …',
  ok: 'sync',
  offline: 'sync offline',
  error: 'sync fehler',
};

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function tooltipFor(state: SyncState): string {
  switch (state.status) {
    case 'off':
      return 'Nicht synchronisiert – klicken zum Einrichten';
    case 'syncing':
      return 'Wird synchronisiert';
    case 'ok':
      return state.lastSyncedAt
        ? `Synchronisiert · zuletzt ${formatTime(state.lastSyncedAt)}`
        : 'Synchronisiert';
    case 'offline':
      return 'Keine Verbindung – Änderungen werden nachgeholt';
    case 'error':
      return state.message ?? 'Unbekannter Fehler';
  }
}

export function SyncButton({ state, onClick }: SyncButtonProps) {
  const tooltip = tooltipFor(state);
  return (
    <button
      type="button"
      className="status-badge sync-badge"
      onClick={onClick}
      data-tip={tooltip}
      aria-label={tooltip}
    >
      <span className={`dot ${state.status}`} />
      <span>{LABELS[state.status]}</span>
    </button>
  );
}
