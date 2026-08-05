import { fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

function seed(year: number, vacation: Record<string, string>) {
  localStorage.setItem('urlaubsplaner.v1.year', JSON.stringify(year));
  localStorage.setItem('urlaubsplaner.v1.vacByYear', JSON.stringify({ [year]: vacation }));
}

function getCell(iso: string): HTMLElement {
  const el = document.querySelector(`[data-iso="${iso}"]`);
  if (!el) throw new Error(`cell ${iso} not found`);
  return el as HTMLElement;
}

function stubElementFromPoint(map: Record<string, string>) {
  document.elementFromPoint = ((x: number, y: number) => {
    const iso = map[`${x},${y}`];
    if (!iso) return null;
    return document.querySelector(`[data-iso="${iso}"]`);
  }) as typeof document.elementFromPoint;
}

function expectUrlaub(iso: string, expected: boolean) {
  const cls = getCell(iso).className;
  if (expected) expect(cls).toContain('urlaub');
  else expect(cls).not.toContain('urlaub');
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  class MockPointerEvent extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  vi.stubGlobal('PointerEvent', MockPointerEvent);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('drag selection (range mode)', () => {
  it('fills the range between start and drag target', async () => {
    seed(2026, {});
    render(<App />);
    stubElementFromPoint({
      '100,100': '2026-02-03',
      '200,100': '2026-02-04',
      '300,100': '2026-02-05',
    });

    fireEvent.pointerDown(getCell('2026-02-03'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100, buttons: 1 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 100, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 300, clientY: 100 });

    await waitFor(() => {
      expectUrlaub('2026-02-03', true);
      expectUrlaub('2026-02-04', true);
      expectUrlaub('2026-02-05', true);
    });
  });

  it('marks every day between two weeks, not just the cells crossed', async () => {
    seed(2026, {});
    render(<App />);
    stubElementFromPoint({ '100,100': '2026-02-11', '200,100': '2026-02-18' });

    fireEvent.pointerDown(getCell('2026-02-11'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 200, clientY: 100 });

    await waitFor(() => {
      for (const iso of ['2026-02-11', '2026-02-12', '2026-02-13', '2026-02-16', '2026-02-17', '2026-02-18']) {
        expectUrlaub(iso, true);
      }
    });
    expectUrlaub('2026-02-14', false);
    expectUrlaub('2026-02-15', false);
  });

  it('handles dragging in reverse direction', async () => {
    seed(2026, {});
    render(<App />);
    stubElementFromPoint({ '100,100': '2026-02-13', '200,100': '2026-02-11' });

    fireEvent.pointerDown(getCell('2026-02-13'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 200, clientY: 100 });

    await waitFor(() => {
      for (const iso of ['2026-02-13', '2026-02-12', '2026-02-11']) {
        expectUrlaub(iso, true);
      }
    });
  });

  it('removes days in the range when starting on a marked day', async () => {
    seed(2026, { '2026-02-03': 'full', '2026-02-04': 'full' });
    render(<App />);
    stubElementFromPoint({
      '100,100': '2026-02-03',
      '200,100': '2026-02-04',
      '300,100': '2026-02-05',
    });

    fireEvent.pointerDown(getCell('2026-02-03'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100, buttons: 1 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 100, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 300, clientY: 100 });

    await waitFor(() => {
      expectUrlaub('2026-02-03', false);
      expectUrlaub('2026-02-04', false);
      expectUrlaub('2026-02-05', false);
    });
  });

  it('skips weekend days inside the range', async () => {
    seed(2026, {});
    render(<App />);
    stubElementFromPoint({
      '100,100': '2026-02-06',
      '200,100': '2026-02-07',
      '300,100': '2026-02-08',
      '400,100': '2026-02-09',
    });

    fireEvent.pointerDown(getCell('2026-02-06'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100, buttons: 1 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 100, buttons: 1 });
    fireEvent.pointerMove(window, { clientX: 400, clientY: 100, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 400, clientY: 100 });

    await waitFor(() => {
      expectUrlaub('2026-02-06', true);
      expectUrlaub('2026-02-09', true);
    });
    expectUrlaub('2026-02-07', false);
    expectUrlaub('2026-02-08', false);
  });

  it('does not paint while hovering without a pressed button', async () => {
    seed(2026, {});
    render(<App />);
    stubElementFromPoint({ '200,100': '2026-02-04' });

    fireEvent.pointerDown(getCell('2026-02-03'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100, buttons: 0 });
    fireEvent.pointerUp(window, { clientX: 200, clientY: 100 });

    await waitFor(() => {
      expectUrlaub('2026-02-03', false);
      expectUrlaub('2026-02-04', false);
    });
  });

  it('keeps single click cycling: press and release without moving paints once', async () => {
    seed(2026, {});
    render(<App />);
    const cell = getCell('2026-02-03');

    fireEvent.pointerDown(cell, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(cell, { clientX: 100, clientY: 100 });
    fireEvent.click(cell);

    await waitFor(() => expectUrlaub('2026-02-03', true));
    expect(getCell('2026-02-03').className).toContain('urlaub full');
  });
});
