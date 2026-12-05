import { StrictMode } from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { decryptJSON, encryptJSON, newSalt } from '../src/lib/sync/crypto';
import { emptySyncDoc, type SyncDoc } from '../src/lib/sync/doc';
import { fakeGitHub } from './helpers/fakeGitHub';

const PASSWORD = 'geheim';
const SALT = newSalt();
const config = { repo: 'o/r', token: 't', password: PASSWORD };

function seed(withConfig = true) {
  localStorage.setItem('urlaubsplaner.v1.year', JSON.stringify(2026));
  if (withConfig) localStorage.setItem('urlaubsplaner.v1.sync', JSON.stringify(config));
}

function withDays(...isos: string[]): SyncDoc {
  const doc = emptySyncDoc();
  for (const iso of isos) (doc.vacByYear[iso.slice(0, 4)] ??= {})[iso] = 'full';
  return doc;
}

async function remoteDays(fake: ReturnType<typeof fakeGitHub>): Promise<Record<string, string>> {
  if (fake.remote.content === null) return {};
  const doc = (await decryptJSON(fake.remote.content, PASSWORD)) as SyncDoc;
  return doc.vacByYear['2026'] ?? {};
}

function cell(iso: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-iso="${iso}"]`);
  if (!el) throw new Error(`cell ${iso} not found`);
  return el;
}

function install(fake: ReturnType<typeof fakeGitHub>) {
  vi.stubGlobal('fetch', fake.fetch);
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App sync', () => {
  it('restores days from GitHub after a cleared browser', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encryptJSON(withDays('2026-07-14'), PASSWORD, SALT));
    install(fake);
    seed();

    render(<App />);

    await waitFor(() => expect(cell('2026-07-14').className).toContain('urlaub'), { timeout: 4000 });
    expect(fake.puts).toBe(0);
  });

  it('pushes an edit', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encryptJSON(emptySyncDoc(), PASSWORD, SALT));
    install(fake);
    seed();

    render(<App />);
    await waitFor(() => expect(fake.apiCalls).toBeGreaterThan(0), { timeout: 4000 });
    fireEvent.click(cell('2026-07-14'));

    await waitFor(async () => expect(await remoteDays(fake)).toEqual({ '2026-07-14': 'full' }), {
      timeout: 4000,
    });
  });

  it('keeps an edit made while a pull is in flight', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encryptJSON(withDays('2026-08-03'), PASSWORD, SALT));
    const release = fake.holdNextGet();
    install(fake);
    seed();

    render(<App />);
    await waitFor(() => expect(fake.apiCalls).toBeGreaterThan(0), { timeout: 4000 });
    fireEvent.click(cell('2026-07-14'));
    release();

    await waitFor(
      () => {
        expect(cell('2026-07-14').className).toContain('urlaub');
        expect(cell('2026-08-03').className).toContain('urlaub');
      },
      { timeout: 4000 },
    );
    await waitFor(
      async () =>
        expect(await remoteDays(fake)).toEqual({ '2026-07-14': 'full', '2026-08-03': 'full' }),
      { timeout: 4000 },
    );
  });

  it('stays off without config', async () => {
    const fake = fakeGitHub();
    install(fake);
    seed(false);

    render(<App />);
    await act(async () => {});

    expect(fake.apiCalls).toBe(0);
  });

  it('runs exactly one engine under StrictMode and none after unmount', async () => {
    const fake = fakeGitHub();
    fake.setRemote(await encryptJSON(emptySyncDoc(), PASSWORD, SALT));
    install(fake);
    seed();

    const { unmount } = render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await waitFor(() => expect(fake.apiCalls).toBeGreaterThan(0), { timeout: 4000 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    const settled = fake.apiCalls;

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(fake.apiCalls).toBe(settled + 1), { timeout: 4000 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(fake.apiCalls).toBe(settled + 1);

    unmount();
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(fake.apiCalls).toBe(settled + 1);
  });
});
