import { useCallback, useEffect, useRef, useState } from 'react';
import { loadJSON, removeKey, saveJSON } from '../storage';
import type { SyncConfig } from './code';
import type { SyncDoc } from './doc';
import { createSyncEngine, type SyncEngine, type SyncState } from './engine';

export type ConnectResult = { ok: true } | { ok: false; message: string };

export interface UseSync {
  state: SyncState;
  config: SyncConfig | null;
  connect(config: SyncConfig): Promise<ConnectResult>;
  disconnect(): void;
  syncNow(): void;
}

function loadConfig(): SyncConfig | null {
  const raw = loadJSON<unknown>('sync', null);
  if (!raw || typeof raw !== 'object') return null;
  const { repo, token, password } = raw as Record<string, unknown>;
  if (typeof repo !== 'string' || typeof token !== 'string' || typeof password !== 'string') return null;
  if (!repo || !token || !password) return null;
  return { repo, token, password };
}

export function useSync(getLocal: () => SyncDoc, local: SyncDoc, apply: (doc: SyncDoc) => void): UseSync {
  const [config, setConfig] = useState<SyncConfig | null>(loadConfig);
  const [state, setState] = useState<SyncState>(() => ({ status: config ? 'syncing' : 'off' }));
  const engineRef = useRef<SyncEngine | null>(null);

  const onState = useCallback((s: SyncState) => setState((prev) => ({ ...prev, ...s })), []);

  useEffect(() => {
    if (!config) return;
    const engine = createSyncEngine({ config, getLocal, apply, onState });
    engineRef.current = engine;
    void engine.pull();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void engine.pull();
    };
    const onOnline = () => void engine.pull();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [config]);

  useEffect(() => {
    engineRef.current?.schedulePush();
  }, [local]);

  const connect = useCallback(
    async (next: SyncConfig): Promise<ConnectResult> => {
      removeKey('syncBase');
      let last: SyncState = { status: 'syncing' };
      const probe = createSyncEngine({
        config: next,
        getLocal,
        apply,
        onState: (s) => {
          last = s;
        },
      });
      try {
        await probe.pull();
      } finally {
        probe.dispose();
      }
      if (last.status === 'error') return { ok: false, message: last.message ?? '' };
      if (last.status === 'offline') return { ok: false, message: 'Keine Verbindung zu GitHub' };
      saveJSON('sync', next);
      setConfig(next);
      return { ok: true };
    },
    [getLocal, apply],
  );

  const disconnect = useCallback(() => {
    engineRef.current?.dispose();
    engineRef.current = null;
    removeKey('sync');
    removeKey('syncBase');
    setConfig(null);
    setState({ status: 'off' });
  }, []);

  const syncNow = useCallback(() => {
    void engineRef.current?.syncNow();
  }, []);

  return { state, config, connect, disconnect, syncNow };
}
