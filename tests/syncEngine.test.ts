import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyncEngine, type SyncEngine, type SyncState } from '../src/lib/sync/engine';
import { emptySyncDoc, type SyncDoc } from '../src/lib/sync/doc';
import { decryptJSON, encryptJSON, newSalt } from '../src/lib/sync/crypto';
import { loadJSON, saveJSON } from '../src/lib/storage';
import { fakeGitHub } from './helpers/fakeGitHub';

const PASSWORD = 'geheim';
const SALT = newSalt();
const config = { repo: 'o/r', token: 't', password: PASSWORD };

const engines: SyncEngine[] = [];

function withDays(doc: SyncDoc, ...isos: string[]): SyncDoc {
  const vacByYear = structuredClone(doc.vacByYear);
  for (const iso of isos) (vacByYear[iso.slice(0, 4)] ??= {})[iso] = 'full';
  return { ...doc, vacByYear };
}

function days(doc: SyncDoc): string[] {
  return Object.values(doc.vacByYear)
    .flatMap((map) => Object.keys(map))
    .sort();
}

function encrypt(doc: unknown, password = PASSWORD) {
  return encryptJSON(doc, password, SALT);
}

async function remoteDoc(fake: ReturnType<typeof fakeGitHub>): Promise<SyncDoc> {
  return (await decryptJSON(fake.remote.content, PASSWORD)) as SyncDoc;
}

function install(fake: ReturnType<typeof fakeGitHub>) {
  vi.stubGlobal('fetch', fake.fetch);
}

function setup(initial: SyncDoc = emptySyncDoc()) {
  let local = initial;
  const states: SyncState[] = [];
  const apply = vi.fn((doc: SyncDoc) => {
    local = doc;
  });
  const onState = vi.fn((s: SyncState) => {
    states.push(s);
  });
  const engine = createSyncEngine({ config, getLocal: () => local, apply, onState, debounceMs: 10 });
  engines.push(engine);
  return {
    engine,
    apply,
    onState,
    states,
    get local() {
      return local;
    },
    set local(doc: SyncDoc) {
      local = doc;
    },
    last: () => states[states.length - 1],
  };
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const A = '2026-03-02';
const B = '2026-03-03';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
  vi.unstubAllGlobals();
});

describe('createSyncEngine', () => {
  it('creates the file on first push into an empty repo', async () => {
    const fake = fakeGitHub({ emptyRepo: true });
    install(fake);
    const s = setup(withDays(emptySyncDoc(), A));

    await s.engine.pull();

    expect(fake.puts).toBe(1);
    expect(await remoteDoc(fake)).toEqual(s.local);
    expect(s.last()).toMatchObject({ status: 'ok' });
  });

  it('restores remote data without writing', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A, B)));
    install(fake);
    const s = setup();

    await s.engine.pull();

    expect(days(s.local)).toEqual([A, B]);
    expect(fake.puts).toBe(0);
  });

  it('replaces local data with the GitHub file when there is no base', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), B)));
    install(fake);
    const s = setup(withDays({ ...emptySyncDoc(), state: 'NW' }, A));

    await s.engine.pull();

    expect(days(s.local)).toEqual([B]);
    expect(s.local.state).toBe('BY');
    expect(fake.puts).toBe(0);
  });

  it('merges a stale tab after a 409', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(emptySyncDoc()));
    install(fake);
    const s = setup();
    await s.engine.pull();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A)));
    s.local = withDays(s.local, B);

    s.engine.schedulePush();

    await vi.waitFor(() => expect(fake.puts).toBe(1));
    expect(days(await remoteDoc(fake))).toEqual([A, B]);
    expect(days(s.local)).toEqual([A, B]);
  });

  it('never writes after a wrong password', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A), 'anders'));
    install(fake);
    const s = setup(withDays(emptySyncDoc(), B));

    await s.engine.pull();
    await s.engine.syncNow();
    s.engine.schedulePush();
    await wait(50);

    await vi.waitFor(() =>
      expect(s.last()).toEqual({ status: 'error', message: 'Passwort passt nicht zur Datei auf GitHub' }),
    );
    expect(fake.puts).toBe(0);
  });

  it('pulls first when pushing before any successful pull', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A)));
    saveJSON('syncBase', { sha: 'stale-sha', doc: emptySyncDoc() });
    install(fake);
    const s = setup(withDays(emptySyncDoc(), B));

    s.engine.schedulePush();

    await vi.waitFor(() => expect(fake.puts).toBe(1));
    expect(days(await remoteDoc(fake))).toEqual([A, B]);
    expect(days(s.local)).toEqual([A, B]);
  });

  it('reports a revoked token', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(emptySyncDoc()));
    install(fake);
    const s = setup();
    await s.engine.pull();
    fake.failNext(401);
    s.local = withDays(s.local, A);

    await expect(s.engine.syncNow()).resolves.toBeUndefined();

    expect(s.last()).toMatchObject({ status: 'error', message: 'Zugang abgelehnt – Token prüfen' });
    expect(fake.puts).toBe(0);
  });

  it('goes offline on network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const s = setup(withDays(emptySyncDoc(), A));

    await s.engine.pull();

    expect(s.last()).toEqual({ status: 'offline' });
  });

  it('does not report success when a push has nothing to send', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A)));
    install(fake);
    const s = setup();
    await s.engine.pull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await s.engine.pull();
    expect(s.last().status).toBe('offline');

    s.engine.schedulePush();
    await wait(50);

    expect(s.last().status).toBe('offline');
  });

  it('does not push when only remote data was applied', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A)));
    install(fake);
    const s = setup();
    await s.engine.pull();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A, B)));

    await s.engine.pull();

    expect(days(s.local)).toEqual([A, B]);
    expect(fake.puts).toBe(0);
  });

  it('refuses files from a newer app version', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt({ ...withDays(emptySyncDoc(), A), v: 2 }));
    install(fake);
    const s = setup(withDays(emptySyncDoc(), B));

    await s.engine.pull();
    await s.engine.syncNow();

    expect(s.last()).toMatchObject({ status: 'error', message: 'Datei stammt aus einer neueren Version der App' });
    expect(fake.puts).toBe(0);
  });

  it('treats an unreadable remote file as an error and does not write', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(emptySyncDoc()));
    vi.stubGlobal('fetch', ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/contents/') && (init?.method ?? 'GET') === 'GET') {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({ sha: fake.remote.sha, content: btoa('{nope') }),
        } as unknown as Response);
      }
      return fake.fetch(input, init);
    }) as typeof fetch);
    const s = setup(withDays(emptySyncDoc(), A));

    await s.engine.pull();
    await s.engine.syncNow();

    expect(s.last()).toMatchObject({ status: 'error', message: 'Unerwarteter Fehler beim Abgleich' });
    expect(fake.puts).toBe(0);
  });

  it('gives up after three conflicts', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(emptySyncDoc()));
    saveJSON('syncBase', { sha: fake.remote.sha, doc: emptySyncDoc() });
    let putAttempts = 0;
    vi.stubGlobal('fetch', ((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        putAttempts++;
        return Promise.resolve({
          ok: false,
          status: 409,
          headers: { get: () => null },
          json: async () => ({ message: 'does not match' }),
        } as unknown as Response);
      }
      return fake.fetch(input, init);
    }) as typeof fetch);
    const s = setup(withDays(emptySyncDoc(), A));

    await s.engine.pull();

    expect(putAttempts).toBe(3);
    expect(s.last()).toMatchObject({ status: 'error', message: 'Abgleich fehlgeschlagen – bitte neu laden' });
  });

  it('debounces pushes', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(emptySyncDoc()));
    install(fake);
    const s = setup();
    await s.engine.pull();
    s.local = withDays(s.local, A);

    s.engine.schedulePush();
    await wait(2);
    s.engine.schedulePush();
    await wait(2);
    s.engine.schedulePush();

    await vi.waitFor(() => expect(fake.puts).toBe(1));
    await wait(50);
    expect(fake.puts).toBe(1);
  });

  it('ignores results after dispose', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A)));
    install(fake);
    const release = fake.holdNextGet();
    const s = setup(withDays(emptySyncDoc(), B));

    const pending = s.engine.pull();
    await vi.waitFor(() => expect(fake.apiCalls).toBe(1));
    const statesBeforeDispose = s.onState.mock.calls.length;
    s.engine.dispose();
    release();
    await pending;
    await wait(20);

    expect(s.apply).not.toHaveBeenCalled();
    expect(loadJSON('syncBase', null)).toBeNull();
    expect(fake.puts).toBe(0);
    expect(s.onState).toHaveBeenCalledTimes(statesBeforeDispose);
  });
  it('recreates the file from local data when it vanished during a conflict', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A)));
    install(fake);
    const s = setup();
    await s.engine.pull();
    fake.deleteRemote();
    s.local = withDays(s.local, B);

    s.engine.schedulePush();

    await vi.waitFor(() => expect(fake.puts).toBe(1));
    expect(days(s.local)).toEqual([A, B]);
    expect(days(await remoteDoc(fake))).toEqual([A, B]);
  });

  it('keeps working after onState throws once', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encrypt(withDays(emptySyncDoc(), A)));
    install(fake);
    const s = setup();
    s.onState.mockImplementationOnce(() => {
      throw new Error('boom');
    });

    await expect(s.engine.pull()).resolves.toBeUndefined();
    await expect(s.engine.pull()).resolves.toBeUndefined();

    expect(s.last()).toMatchObject({ status: 'ok' });
    expect(days(s.local)).toEqual([A]);
  });
});
