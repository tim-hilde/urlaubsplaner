import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

async function renderApp() {
  render(<App />);
  await act(async () => {});
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('quota per year', () => {
  it('migrates the legacy quota and keeps it per year', async () => {
    const user = userEvent.setup();
    const Y = new Date().getFullYear();
    localStorage.setItem('urlaubsplaner.v1.year', JSON.stringify(Y));
    localStorage.setItem('urlaubsplaner.v1.quota', JSON.stringify(15));

    await renderApp();
    expect(screen.getByRole('spinbutton')).toHaveValue(15);

    await user.click(screen.getByRole('button', { name: 'Jahr vor' }));
    expect(screen.getByRole('spinbutton')).toHaveValue(30);

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '25' } });
    await user.click(screen.getByRole('button', { name: 'Jahr zurück' }));
    expect(screen.getByRole('spinbutton')).toHaveValue(15);

    expect(JSON.parse(localStorage.getItem('urlaubsplaner.v1.quotaByYear') ?? 'null')).toEqual({
      [Y]: 15,
      [Y + 1]: 25,
    });
    expect(localStorage.getItem('urlaubsplaner.v1.quota')).toBeNull();
  });
});
