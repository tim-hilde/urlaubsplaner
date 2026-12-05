import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHubError, SYNC_FILE_PATH, getSyncFile, putSyncFile } from '../src/lib/sync/github';
import { fakeGitHub } from './helpers/fakeGitHub';

function install(fake: ReturnType<typeof fakeGitHub>) {
  const spy = vi.fn(fake.fetch);
  vi.stubGlobal('fetch', spy);
  return spy;
}

async function kindOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(GitHubError);
    return (error as GitHubError).kind;
  }
  throw new Error('expected rejection');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getSyncFile', () => {
  it('reads and parses the file', async () => {
    const fake = fakeGitHub();
    fake.setRemote({ v: 1, note: 'Grüße aus Köln — ' + 'x'.repeat(200) });
    const spy = install(fake);

    const file = await getSyncFile('o/r', 't');

    expect(file).toEqual({ sha: fake.remote.sha, content: fake.remote.content });
    const [url, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(url.startsWith(`https://api.github.com/repos/o/r/contents/${SYNC_FILE_PATH}?_=`)).toBe(true);
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer t',
      Accept: 'application/vnd.github+json',
    });
    expect(init).not.toHaveProperty('cache');
  });

  it('returns null when the file is missing but the repo exists', async () => {
    install(fakeGitHub());
    expect(await getSyncFile('o/r', 't')).toBeNull();
    install(fakeGitHub({ emptyRepo: true }));
    expect(await getSyncFile('o/r', 't')).toBeNull();
  });

  it('throws repo-not-found when the repo is missing', async () => {
    install(fakeGitHub({ repoExists: false }));
    expect(await kindOf(getSyncFile('o/r', 't'))).toBe('repo-not-found');
  });

  it('throws unauthorized on 401 and 403', async () => {
    for (const status of [401, 403]) {
      const fake = fakeGitHub();
      install(fake);
      fake.failNext(status);
      expect(await kindOf(getSyncFile('o/r', 't'))).toBe('unauthorized');
    }
  });

  it('treats a rate-limit 403 and 429 as http errors', async () => {
    const fake = fakeGitHub();
    install(fake);
    fake.failNext(403, { 'x-ratelimit-remaining': '0' });
    expect(await kindOf(getSyncFile('o/r', 't'))).toBe('http');
    fake.failNext(429);
    expect(await kindOf(getSyncFile('o/r', 't'))).toBe('http');
  });
});

describe('putSyncFile', () => {
  it('creates without sha and returns the new sha', async () => {
    const fake = fakeGitHub();
    const spy = install(fake);

    const sha = await putSyncFile('o/r', 't', { hello: 'Wörld' }, null);

    expect(sha).toBe(fake.remote.sha);
    expect(fake.remote.content).toEqual({ hello: 'Wörld' });
    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('PUT');
    const body = JSON.parse(init.body as string);
    expect(body).not.toHaveProperty('sha');
    expect(body).not.toHaveProperty('branch');
    expect(body.message).toBe('Urlaubsplaner-Sync');
  });

  it('throws conflict on 409 and 422', async () => {
    const fake = fakeGitHub();
    fake.setRemote({ a: 1 });
    install(fake);
    expect(await kindOf(putSyncFile('o/r', 't', { a: 2 }, 'stale'))).toBe('conflict');
    expect(await kindOf(putSyncFile('o/r', 't', { a: 2 }, null))).toBe('conflict');
  });
});
