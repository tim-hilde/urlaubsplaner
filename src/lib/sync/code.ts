import { base64ToBytes, bytesToBase64 } from './base64';

export interface SyncConfig {
  repo: string;
  token: string;
  password: string;
}

const PREFIX = 'UP1.';
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

function toBase64Url(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  return new TextDecoder().decode(base64ToBytes(text.replace(/-/g, '+').replace(/_/g, '/')));
}

export function encodeSyncCode(c: SyncConfig): string {
  return PREFIX + toBase64Url(JSON.stringify({ repo: c.repo, token: c.token, password: c.password }));
}

export function parseSyncConfig(raw: unknown): SyncConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const { repo, token, password } = raw as Record<string, unknown>;
  if (typeof repo !== 'string' || typeof token !== 'string' || typeof password !== 'string') return null;
  if (!repo || !token || !password || !REPO_PATTERN.test(repo)) return null;
  return { repo, token, password };
}

export function decodeSyncCode(code: string): SyncConfig | null {
  const trimmed = code.trim();
  if (!trimmed.startsWith(PREFIX)) return null;
  try {
    return parseSyncConfig(JSON.parse(fromBase64Url(trimmed.slice(PREFIX.length))));
  } catch {
    return null;
  }
}
