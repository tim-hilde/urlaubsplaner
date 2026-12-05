export interface SyncConfig {
  repo: string;
  token: string;
  password: string;
}

const PREFIX = 'UP1.';
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

function toBase64Url(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeSyncCode(c: SyncConfig): string {
  return PREFIX + toBase64Url(JSON.stringify({ repo: c.repo, token: c.token, password: c.password }));
}

export function decodeSyncCode(code: string): SyncConfig | null {
  const trimmed = code.trim();
  if (!trimmed.startsWith(PREFIX)) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(trimmed.slice(PREFIX.length)));
    if (!parsed || typeof parsed !== 'object') return null;
    const { repo, token, password } = parsed as Record<string, unknown>;
    if (typeof repo !== 'string' || typeof token !== 'string' || typeof password !== 'string') return null;
    if (!repo || !token || !password || !REPO_PATTERN.test(repo)) return null;
    return { repo, token, password };
  } catch {
    return null;
  }
}
