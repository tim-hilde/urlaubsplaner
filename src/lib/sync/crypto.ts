import { UnsupportedVersionError } from './doc';

export interface EncryptedFile {
  v: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  iv: string;
  ct: string;
}

export const PBKDF2_ITERATIONS = 600000;

export class DecryptError extends Error {
  constructor(message = 'Decryption failed') {
    super(message);
    this.name = 'DecryptError';
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function deriveKey(password: string, salt: string, iterations: number): Promise<CryptoKey> {
  const cacheKey = `${iterations}|${salt}|${password}`;
  const cached = keyCache.get(cacheKey);
  if (cached) return cached;
  const pending = (async () => {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
      'deriveKey',
    ]);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  })();
  keyCache.set(cacheKey, pending);
  pending.catch(() => keyCache.delete(cacheKey));
  return pending;
}

export function newSalt(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function encryptJSON(value: unknown, password: string, salt: string): Promise<EncryptedFile> {
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return {
    v: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS, salt },
    iv: toBase64(iv),
    ct: toBase64(ct),
  };
}

export async function decryptJSON(file: unknown, password: string): Promise<unknown> {
  const obj = file && typeof file === 'object' ? (file as Record<string, unknown>) : {};
  if (typeof obj.v === 'number' && obj.v !== 1) throw new UnsupportedVersionError(obj.v);
  const kdf = obj.kdf && typeof obj.kdf === 'object' ? (obj.kdf as Record<string, unknown>) : {};
  if (
    obj.v !== 1 ||
    kdf.name !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < 1 ||
    typeof kdf.salt !== 'string' ||
    typeof obj.iv !== 'string' ||
    typeof obj.ct !== 'string'
  ) {
    throw new DecryptError('Malformed encrypted file');
  }
  try {
    const key = await deriveKey(password, kdf.salt, kdf.iterations);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(obj.iv) }, key, fromBase64(obj.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new DecryptError();
  }
}
