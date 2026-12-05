import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptJSON, newSalt } from '../src/lib/sync/crypto';
import { emptySyncDoc, type SyncDoc } from '../src/lib/sync/doc';
import { useSync } from '../src/lib/sync/useSync';
import { loadJSON, saveJSON } from '../src/lib/storage';
import { fakeGitHub } from './helpers/fakeGitHub';

const PASSWORD = 'geheim';
const SALT = newSalt();
const config = { repo: 'o/r', token: 't', password: PASSWORD };

function renderSync() {
  let local: SyncDoc = emptySyncDoc();
  const getLocal = () => local;
  const apply = (doc: SyncDoc) => {
    local = doc;
  };
  return renderHook(() => useSync(getLocal, local, apply));
}

async function fakeWithFile() {
  const fake = fakeGitHub();
  fake.setRemote(await encryptJSON(emptySyncDoc(), PASSWORD, SALT));
  vi.stubGlobal('fetch', fake.fetch);
  return fake;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSync', () => {
  it('drops the error message once a later sync succeeds', async () => {
    const fake = await fakeWithFile();
    saveJSON('sync', config);
    fake.failNext(401);

    const { result } = renderSync();
    await waitFor(() => expect(result.current.state.status).toBe('error'), { timeout: 4000 });
    expect(result.current.state.message).toBe('Zugang abgelehnt – Token prüfen');

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(result.current.state.status).toBe('ok'), { timeout: 4000 });
    expect(result.current.state.message).toBeUndefined();
  });

  it('rejects a wrong password without saving the config', async () => {
    await fakeWithFile();
    const { result } = renderSync();

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.connect({ ...config, password: 'falsch' });
    });

    expect(outcome).toEqual({ ok: false, message: 'Passwort passt nicht zur Datei auf GitHub' });
    expect(loadJSON('sync', null)).toBeNull();
    expect(result.current.config).toBeNull();
  });

  it('reports no connection when GitHub is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const { result } = renderSync();

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.connect(config);
    });

    expect(outcome).toEqual({ ok: false, message: 'Keine Verbindung zu GitHub' });
    expect(loadJSON('sync', null)).toBeNull();
  });

  it('connects with the right password and replaces an old sync base', async () => {
    const fake = await fakeWithFile();
    saveJSON('syncBase', { sha: 'other-repo-sha', doc: emptySyncDoc() });
    const { result } = renderSync();

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.connect(config);
    });

    expect(outcome).toEqual({ ok: true });
    expect(loadJSON('sync', null)).toEqual(config);
    expect(result.current.config).toEqual(config);
    expect(loadJSON<{ sha: string } | null>('syncBase', null)?.sha).toBe(fake.remote.sha);
    await waitFor(() => expect(result.current.state.status).toBe('ok'), { timeout: 4000 });
  });

  it('disconnects and stops talking to GitHub', async () => {
    const fake = await fakeWithFile();
    saveJSON('sync', config);
    const { result } = renderSync();
    await waitFor(() => expect(result.current.state.status).toBe('ok'), { timeout: 4000 });

    act(() => result.current.disconnect());
    const calls = fake.apiCalls;

    expect(result.current.state).toEqual({ status: 'off' });
    expect(result.current.config).toBeNull();
    expect(loadJSON('sync', null)).toBeNull();
    expect(loadJSON('syncBase', null)).toBeNull();

    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(fake.apiCalls).toBe(calls);
  });
});
