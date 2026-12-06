import { loadJSON, saveJSON } from '../storage';
import type { SyncConfig } from './code';
import { DecryptError, decryptJSON, encryptJSON, newSalt, type EncryptedFile } from './crypto';
import { emptySyncDoc, normalizeSyncDoc, UnsupportedVersionError, type SyncDoc } from './doc';
import { GitHubError, getSyncFile, putSyncFile, type RemoteFile } from './github';
import { mergeDocs, sameDoc } from './merge';

export type SyncStatus = 'off' | 'syncing' | 'ok' | 'offline' | 'error';

export interface SyncState {
  status: SyncStatus;
  message?: string;
  lastSyncedAt?: number;
}

export interface SyncBase {
  sha: string | null;
  doc: SyncDoc;
}

export interface SyncEngine {
  pull(): Promise<void>;
  schedulePush(): void;
  syncNow(): Promise<void>;
  dispose(): void;
}

const MAX_PUT_ATTEMPTS = 3;

class Disposed extends Error {}

export function createSyncEngine(opts: {
  config: SyncConfig;
  getLocal: () => SyncDoc;
  apply: (doc: SyncDoc) => void;
  onState: (s: SyncState) => void;
  debounceMs?: number;
}): SyncEngine {
  const { config, getLocal, apply, onState } = opts;
  const { repo, token, password } = config;
  const debounceMs = opts.debounceMs ?? 2000;

  let base = loadJSON<SyncBase | null>('syncBase', null);
  let salt: string | null = null;
  let pulled = false;
  let disposed = false;
  let lastSyncedAt: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();

  function alive(): void {
    if (disposed) throw new Disposed();
  }

  async function step<T>(promise: Promise<T>): Promise<T> {
    const value = await promise;
    alive();
    return value;
  }

  function setBase(next: SyncBase): void {
    alive();
    base = next;
    saveJSON('syncBase', next);
  }

  function applyMerged(doc: SyncDoc): void {
    alive();
    apply(doc);
  }

  async function readRemote(file: RemoteFile): Promise<SyncDoc> {
    const remote = normalizeSyncDoc(await step(decryptJSON(file.content, password)));
    salt = (file.content as EncryptedFile).kdf.salt;
    return remote;
  }

  async function doPull(): Promise<void> {
    const before = getLocal();
    const file = await step(getSyncFile(repo, token));
    if (file === null) {
      salt ??= newSalt();
      setBase({ sha: null, doc: emptySyncDoc() });
    } else {
      const remote = await readRemote(file);
      if (base?.sha !== file.sha) {
        applyMerged(mergeDocs(base?.doc ?? before, getLocal(), remote));
        setBase({ sha: file.sha, doc: remote });
      }
    }
    pulled = true;
  }

  async function doPush(): Promise<void> {
    if (!pulled) await doPull();
    if (!base || !salt) return;
    let doc = getLocal();
    if (sameDoc(doc, base.doc)) return;
    for (let attempt = 0; attempt < MAX_PUT_ATTEMPTS; attempt++) {
      const content = await step(encryptJSON(doc, password, salt));
      try {
        const sha = await step(putSyncFile(repo, token, content, base.sha));
        setBase({ sha, doc });
        return;
      } catch (error) {
        if (!(error instanceof GitHubError && error.kind === 'conflict')) throw error;
      }
      const file = await step(getSyncFile(repo, token));
      if (file === null) {
        setBase({ sha: null, doc: emptySyncDoc() });
        doc = getLocal();
        continue;
      }
      const remote = await readRemote(file);
      applyMerged(mergeDocs(base.doc, getLocal(), remote));
      doc = getLocal();
      setBase({ sha: file.sha, doc: remote });
    }
    throw new GitHubError('conflict', 409);
  }

  function failureState(error: unknown): SyncState {
    if (error instanceof TypeError) return { status: 'offline', lastSyncedAt };
    if (error instanceof GitHubError) {
      const message = {
        unauthorized: 'Zugang abgelehnt – Token prüfen',
        'repo-not-found': 'Repo nicht gefunden oder Token hat keinen Zugriff',
        conflict: 'Abgleich fehlgeschlagen – bitte neu laden',
        http: `GitHub-Fehler (${error.status})`,
      }[error.kind];
      return { status: 'error', message, lastSyncedAt };
    }
    pulled = false;
    if (error instanceof DecryptError) {
      return { status: 'error', message: 'Passwort passt nicht zur Datei auf GitHub', lastSyncedAt };
    }
    if (error instanceof UnsupportedVersionError) {
      return { status: 'error', message: 'Datei stammt aus einer neueren Version der App', lastSyncedAt };
    }
    return { status: 'error', message: 'Unerwarteter Fehler beim Abgleich', lastSyncedAt };
  }

  function enqueue(job: () => Promise<void>): Promise<void> {
    const run = chain.then(async () => {
      if (disposed) return;
      onState({ status: 'syncing', lastSyncedAt });
      try {
        await job();
        if (disposed) return;
        lastSyncedAt = Date.now();
        onState({ status: 'ok', lastSyncedAt });
      } catch (error) {
        if (disposed) return;
        onState(failureState(error));
      }
    });
    chain = run.catch(() => {});
    return chain;
  }

  return {
    pull: () =>
      enqueue(async () => {
        await doPull();
        if (base && !sameDoc(getLocal(), base.doc)) await doPush();
      }),
    schedulePush() {
      if (disposed) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        if (pulled && base && sameDoc(getLocal(), base.doc)) return;
        void enqueue(doPush);
      }, debounceMs);
    },
    syncNow: () =>
      enqueue(async () => {
        await doPull();
        await doPush();
      }),
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}
