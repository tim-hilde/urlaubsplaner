import type { BundeslandCode, HolidayStatus } from '../lib/holidays/types';
import { BundeslandSelect } from './BundeslandSelect';
import type { SyncState } from '../lib/sync/engine';
import { StatusBadge } from './StatusBadge';
import { SyncButton } from './SyncButton';
import { ThemeToggle, type ThemeMode } from './ThemeToggle';

interface MastheadProps {
  year: number;
  setYear: (y: number) => void;
  state: BundeslandCode;
  setState: (s: BundeslandCode) => void;
  quota: number;
  setQuota: (q: number) => void;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  remaining: number;
  over: number;
  status: HolidayStatus;
  fetchedAt?: number;
  error?: Error;
  onRefresh: () => void;
  syncState: SyncState;
  syncConnected: boolean;
  onOpenSync: () => void;
}

const numberFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

export function Masthead(props: MastheadProps) {
  const { year, setYear, state, setState, quota, setQuota, theme, setTheme, remaining, over, status, fetchedAt, error, onRefresh, syncState, syncConnected, onOpenSync } = props;
  return (
    <header className="masthead">
      <div className="title-row">
        <div className="title-block">
          <h1 className="title">Urlaubs<em>planer</em></h1>
          <p className="title-note">
            {syncConnected ? 'Verschlüsselt auf GitHub gesichert' : 'Lokal in deinem Browser'}
          </p>
        </div>
        <div className="title-actions">
          <ThemeToggle theme={theme} onChange={setTheme} />
          <SyncButton state={syncState} onClick={onOpenSync} />
          <StatusBadge status={status} fetchedAt={fetchedAt} error={error} onRefresh={onRefresh} />
        </div>
      </div>

      <div className="strip">
        <div className="cell">
          <div className="label">Jahr</div>
          <div className="year-stepper">
            <button type="button" onClick={() => setYear(year - 1)} aria-label="Jahr zurück">←</button>
            <span className="num">{year}</span>
            <button type="button" onClick={() => setYear(year + 1)} aria-label="Jahr vor">→</button>
          </div>
        </div>

        <div className="cell indent">
          <div className="label">Bundesland</div>
          <BundeslandSelect value={state} onChange={setState} />
        </div>

        <div className="cell indent">
          <div className="label">Urlaubsanspruch · Tage</div>
          <input
            className="inline num"
            type="number"
            min={0}
            max={365}
            value={quota}
            onChange={(e) => setQuota(Math.max(0, Math.min(365, Number(e.target.value) || 0)))}
          />
        </div>

        <div className="cell indent">
          <div className="label">Resturlaub</div>
          <div className="value mono" style={{ color: over > 0 ? 'var(--rot)' : remaining === 0 ? 'var(--rot)' : 'var(--gold)' }}>
            {over > 0 ? `−${numberFormat.format(over)}` : numberFormat.format(remaining)}
            <span style={{ fontSize: 14, color: 'var(--ink-3)', marginLeft: 8 }}>
              von {numberFormat.format(quota)}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
