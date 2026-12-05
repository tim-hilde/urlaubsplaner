import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Masthead } from '../src/components/Masthead';
import { SyncButton } from '../src/components/SyncButton';
import { SyncDialog } from '../src/components/SyncDialog';
import { decodeSyncCode, encodeSyncCode, type SyncConfig } from '../src/lib/sync/code';
import type { SyncState } from '../src/lib/sync/engine';

const config: SyncConfig = { repo: 'tim-hilde/urlaubsplaner-data', token: 'tok', password: 'pw' };
const lastSyncedAt = new Date(2026, 11, 5, 14, 32).getTime();

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

function dialog(overrides: Partial<Parameters<typeof SyncDialog>[0]> = {}) {
  const props = {
    config: null,
    state: { status: 'off' } as SyncState,
    onConnect: vi.fn().mockResolvedValue({ ok: true }),
    onDisconnect: vi.fn(),
    onSyncNow: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  return { props, element: <SyncDialog {...props} /> };
}

describe('SyncButton', () => {
  it('labels the sync button per status', () => {
    const cases: [SyncState, string, string][] = [
      [{ status: 'off' }, 'sync aus', 'Nicht synchronisiert – klicken zum Einrichten'],
      [{ status: 'syncing' }, 'sync …', 'Wird synchronisiert'],
      [{ status: 'ok', lastSyncedAt }, 'sync', 'Synchronisiert · zuletzt 14:32'],
      [{ status: 'offline' }, 'sync offline', 'Keine Verbindung – Änderungen werden nachgeholt'],
      [{ status: 'error', message: 'Token abgelaufen' }, 'sync fehler', 'Token abgelaufen'],
    ];
    for (const [state, text, label] of cases) {
      const { unmount } = render(<SyncButton state={state} onClick={() => {}} />);
      const button = screen.getByRole('button', { name: label });
      expect(button.textContent).toBe(text);
      unmount();
    }
  });
});

describe('SyncDialog', () => {
  it('connects with a valid sync code', async () => {
    const user = userEvent.setup();
    const { props, element } = dialog();
    const { rerender } = render(element);
    await user.click(screen.getByLabelText('Sync-Code'));
    await user.paste(encodeSyncCode(config));
    await user.click(screen.getByRole('button', { name: 'Verbinden' }));
    expect(props.onConnect).toHaveBeenCalledWith(config);
    rerender(<SyncDialog {...props} config={config} />);
    expect(await screen.findByText('Verbunden mit tim-hilde/urlaubsplaner-data')).toBeTruthy();
  });

  it('shows the sync error in the connected view', () => {
    const OFFLINE = 'Keine Verbindung – Änderungen werden nachgeholt';
    const ERROR = 'Zugang abgelehnt – Token prüfen';
    const cases: [SyncState, string | null][] = [
      [{ status: 'error', message: ERROR }, ERROR],
      [{ status: 'offline' }, OFFLINE],
      [{ status: 'ok', lastSyncedAt }, null],
    ];
    for (const [state, text] of cases) {
      const { element } = dialog({ config, state });
      const { unmount } = render(element);
      for (const candidate of [ERROR, OFFLINE]) {
        expect(screen.queryByText(candidate) !== null).toBe(candidate === text);
      }
      unmount();
    }
  });

  it('rejects an invalid sync code', async () => {
    const user = userEvent.setup();
    const { props, element } = dialog();
    render(element);
    await user.click(screen.getByLabelText('Sync-Code'));
    await user.paste('kaputt');
    await user.click(screen.getByRole('button', { name: 'Verbinden' }));
    expect(await screen.findByText('Ungültiger Sync-Code')).toBeTruthy();
    expect(props.onConnect).not.toHaveBeenCalled();
  });

  it('shows the connect error', async () => {
    const user = userEvent.setup();
    const { element } = dialog({
      onConnect: vi.fn().mockResolvedValue({ ok: false, message: 'Passwort passt nicht zur Datei auf GitHub' }),
    });
    render(element);
    await user.click(screen.getByLabelText('Sync-Code'));
    await user.paste(encodeSyncCode(config));
    await user.click(screen.getByRole('button', { name: 'Verbinden' }));
    expect(await screen.findByText('Passwort passt nicht zur Datei auf GitHub')).toBeTruthy();
  });

  it('keeps showing the sync code after setup', async () => {
    const user = userEvent.setup();
    const { props, element } = dialog();
    const { rerender } = render(element);
    await user.type(screen.getByLabelText('Token'), 'tok');
    await user.type(screen.getByLabelText('Passwort'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Einrichten' }));
    rerender(<SyncDialog {...props} config={config} />);
    const text = await screen.findByText(/^Fertig\. Speichere diesen Sync-Code/);
    expect(text).toBeTruthy();
    const field = screen.getByLabelText('Sync-Code') as HTMLInputElement;
    expect(field.value.startsWith('UP1.')).toBe(true);
    expect(decodeSyncCode(field.value)).toEqual({ repo: config.repo, token: 'tok', password: 'pw' });
  });
});

describe('Masthead', () => {
  it('switches the title note when connected', () => {
    const props = {
      year: 2026, setYear: () => {}, state: 'BY' as const, setState: () => {}, quota: 30, setQuota: () => {},
      theme: 'system' as const, setTheme: () => {}, remaining: 30, over: 0, status: 'fresh' as const,
      onRefresh: () => {}, syncState: { status: 'ok' } as SyncState, onOpenSync: () => {},
    };
    const { rerender } = render(<Masthead {...props} syncConnected />);
    expect(screen.getByText('Verschlüsselt auf GitHub gesichert')).toBeTruthy();
    rerender(<Masthead {...props} syncConnected={false} />);
    expect(screen.getByText('Lokal in deinem Browser')).toBeTruthy();
  });
});
