import { describe, expect, it } from 'vitest';
import { decodeSyncCode, encodeSyncCode, parseSyncConfig } from '../src/lib/sync/code';
import { DecryptError, decryptJSON, encryptJSON, newSalt } from '../src/lib/sync/crypto';
import { UnsupportedVersionError } from '../src/lib/sync/doc';

function base64url(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

describe('encryptJSON / decryptJSON', () => {
  it('round-trips JSON with a non-ASCII password', async () => {
    const password = 'Grüße äöü 🙂';
    const value = { a: 'Brückentag' };
    const file = await encryptJSON(value, password, newSalt());
    expect(await decryptJSON(file, password)).toEqual(value);
  });

  it('rejects a wrong password', async () => {
    const file = await encryptJSON({ a: 1 }, 'richtig', newSalt());
    await expect(decryptJSON(file, 'falsch')).rejects.toBeInstanceOf(DecryptError);
  });

  it('uses a fresh IV per encryption and keeps salt and iterations', async () => {
    const salt = newSalt();
    const first = await encryptJSON({ a: 1 }, 'pw', salt);
    const second = await encryptJSON({ a: 1 }, 'pw', salt);
    expect(second.iv).not.toBe(first.iv);
    expect(second.ct).not.toBe(first.ct);
    expect(second.kdf.salt).toBe(first.kdf.salt);
    expect(first.kdf.salt).toBe(salt);
    expect(first.kdf.iterations).toBe(600000);
  });

  it('rejects unknown versions and malformed files', async () => {
    const file = await encryptJSON({ a: 1 }, 'pw', newSalt());
    await expect(decryptJSON({ ...file, v: 2 }, 'pw')).rejects.toBeInstanceOf(UnsupportedVersionError);
    await expect(decryptJSON({}, 'pw')).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('sync code', () => {
  it('round-trips a sync code', () => {
    const config = { repo: 'tim-hilde/urlaubsplaner-data', token: 'github_pat_x', password: 'Grüße' };
    const code = encodeSyncCode(config);
    expect(code.startsWith('UP1.')).toBe(true);
    expect(code).toMatch(/^UP1\.[A-Za-z0-9_-]+$/);
    expect(decodeSyncCode('  ' + code + '\n')).toEqual(config);
  });

  it('rejects invalid configs when parsing', () => {
    expect(parseSyncConfig({ repo: 'kein-slash', token: 't', password: 'p' })).toBeNull();
    expect(parseSyncConfig({ repo: 'a/b', token: 't', password: '' })).toBeNull();
    expect(parseSyncConfig({ repo: 'a/b', token: 't', password: 'p' })).toEqual({ repo: 'a/b', token: 't', password: 'p' });
  });

  it('rejects invalid sync codes', () => {
    expect(decodeSyncCode('xyz')).toBeNull();
    expect(decodeSyncCode('UP1.' + base64url('{"repo":"a/b"}'))).toBeNull();
    const bad = { repo: 'kein-slash', token: 't', password: 'p' };
    expect(decodeSyncCode('UP1.' + base64url(JSON.stringify(bad)))).toBeNull();
  });
});
