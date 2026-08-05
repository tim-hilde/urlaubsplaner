import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

async function renderApp() {
  render(<App />);
  await act(async () => {});
}

interface MediaMock {
  mql: MediaQueryList;
  fire: (matches: boolean) => void;
}

function stubMatchMedia(matches: boolean): MediaMock {
  const listeners = new Set<() => void>();
  let current = matches;
  const mql = {
    get matches() { return current; },
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn((_type: string, cb: () => void) => listeners.add(cb)),
    removeEventListener: vi.fn((_type: string, cb: () => void) => listeners.delete(cb)),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
  } as unknown as MediaQueryList;
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  return { mql, fire: (next: boolean) => { current = next; listeners.forEach((cb) => cb()); } };
}

function themeButton() {
  return screen.getByRole('button', { name: /^Farbschema:/ });
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('dark mode', () => {
  it('defaults to system; light system renders light theme', async () => {
    stubMatchMedia(false);
    await renderApp();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('follows a dark system preference', async () => {
    stubMatchMedia(true);
    await renderApp();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('cycles Auto → Hell → Dunkel → Auto and applies the theme', async () => {
    const user = userEvent.setup();
    stubMatchMedia(false);
    await renderApp();

    await user.click(themeButton());
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(themeButton()).toHaveAccessibleName(/Hell/);

    await user.click(themeButton());
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(themeButton()).toHaveAccessibleName(/Dunkel/);

    await user.click(themeButton());
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(themeButton()).toHaveAccessibleName(/Auto/);
  });

  it('persists the chosen theme', async () => {
    const user = userEvent.setup();
    stubMatchMedia(false);
    await renderApp();
    await user.click(themeButton());
    await user.click(themeButton());
    expect(JSON.parse(localStorage.getItem('urlaubsplaner.v1.theme') ?? 'null')).toBe('dark');
  });

  it('re-uses the persisted theme on reload', async () => {
    stubMatchMedia(false);
    localStorage.setItem('urlaubsplaner.v1.theme', JSON.stringify('dark'));
    await renderApp();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(themeButton()).toHaveAccessibleName(/Dunkel/);
  });

  it('reacts live to system changes while in Auto mode', async () => {
    const mock = stubMatchMedia(false);
    await renderApp();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    mock.fire(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    mock.fire(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
