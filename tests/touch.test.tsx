import { act, fireEvent, render } from '@testing-library/react';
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

async function renderApp() {
  await act(async () => {
    render(<App />);
  });
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function touchDown(iso: string, x = 100, y = 100, extra: PointerEventInit = {}) {
  fireEvent.pointerDown(getCell(iso), { clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', ...extra });
}

function touchMove(x: number, y: number, pointerType = 'touch') {
  fireEvent.pointerMove(window, { clientX: x, clientY: y, buttons: 1, pointerId: 1, pointerType });
}

function touchUp(x = 100, y = 100) {
  fireEvent.pointerUp(window, { clientX: x, clientY: y, pointerId: 1, pointerType: 'touch' });
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  class MockPointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;
    isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? '';
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  vi.stubGlobal('PointerEvent', MockPointerEvent);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('touch selection', () => {
  it('a touch swipe scrolls and never marks', async () => {
    seed(2026, {});
    await renderApp();
    stubElementFromPoint({ '100,100': '2026-02-03', '100,105': '2026-02-03', '100,140': '2026-02-10' });

    touchDown('2026-02-03');
    touchMove(100, 105);
    touchMove(100, 140);
    touchUp(100, 140);

    for (let d = 3; d <= 10; d++) expectUrlaub(`2026-02-${String(d).padStart(2, '0')}`, false);
  });

  it('a long press marks the start day and dragging marks the range', async () => {
    seed(2026, {});
    await renderApp();
    stubElementFromPoint({ '100,100': '2026-02-03', '300,100': '2026-02-05' });

    touchDown('2026-02-03');
    advance(500);
    expectUrlaub('2026-02-03', true);

    touchMove(300, 100);
    expectUrlaub('2026-02-03', true);
    expectUrlaub('2026-02-04', true);
    expectUrlaub('2026-02-05', true);
    touchUp(300, 100);

    fireEvent.click(getCell('2026-02-03'));
    expect(getCell('2026-02-03').className).toContain('urlaub full');
  });

  it('a pen long press marks the start day and dragging marks the range', async () => {
    seed(2026, {});
    await renderApp();
    stubElementFromPoint({ '100,100': '2026-02-03', '300,100': '2026-02-05' });

    touchDown('2026-02-03', 100, 100, { pointerType: 'pen' });
    advance(500);
    expectUrlaub('2026-02-03', true);

    touchMove(300, 100, 'pen');
    expectUrlaub('2026-02-04', true);
    expectUrlaub('2026-02-05', true);
  });

  it('a long press on a marked day removes it and dragging removes the range', async () => {
    seed(2026, { '2026-02-03': 'full', '2026-02-04': 'full', '2026-02-05': 'full' });
    await renderApp();
    stubElementFromPoint({ '100,100': '2026-02-03', '300,100': '2026-02-05' });

    touchDown('2026-02-03');
    advance(500);
    expectUrlaub('2026-02-03', false);
    expectUrlaub('2026-02-04', true);

    touchMove(300, 100);
    expectUrlaub('2026-02-04', false);
    expectUrlaub('2026-02-05', false);
    touchUp(300, 100);
  });

  it('a second pointer cannot paint or end an active long-press range', async () => {
    seed(2026, {});
    await renderApp();
    stubElementFromPoint({
      '100,100': '2026-02-03',
      '200,100': '2026-02-04',
      '300,100': '2026-02-05',
      '500,100': '2026-02-20',
    });

    touchDown('2026-02-03');
    advance(500);
    touchMove(200, 100);
    expectUrlaub('2026-02-04', true);

    touchDown('2026-02-20', 500, 100, { pointerId: 2, isPrimary: false });
    fireEvent.pointerMove(window, { clientX: 500, clientY: 100, buttons: 1, pointerId: 2, pointerType: 'touch' });
    fireEvent.pointerUp(window, { clientX: 500, clientY: 100, pointerId: 2, pointerType: 'touch' });
    expectUrlaub('2026-02-20', false);
    expectUrlaub('2026-02-10', false);
    expectUrlaub('2026-02-05', false);

    touchMove(300, 100);
    expectUrlaub('2026-02-03', true);
    expectUrlaub('2026-02-04', true);
    expectUrlaub('2026-02-05', true);
    touchUp(300, 100);

    fireEvent.click(getCell('2026-02-03'));
    expect(getCell('2026-02-03').className).toContain('urlaub full');
  });

  it('moving more than 10 px before 500 ms cancels the long press', async () => {
    seed(2026, {});
    await renderApp();
    stubElementFromPoint({ '100,115': '2026-02-10' });

    touchDown('2026-02-03');
    touchMove(100, 115);
    advance(600);
    touchMove(100, 115);
    touchUp(100, 115);

    expectUrlaub('2026-02-03', false);
    expectUrlaub('2026-02-10', false);
  });

  it('a pointercancel before 500 ms cancels the long press', async () => {
    seed(2026, {});
    await renderApp();

    touchDown('2026-02-03');
    fireEvent.pointerCancel(window, { pointerId: 1, pointerType: 'touch' });
    advance(600);

    expectUrlaub('2026-02-03', false);
  });

  it('a second finger does not start a long press', async () => {
    seed(2026, {});
    await renderApp();

    touchDown('2026-02-03', 100, 100, { isPrimary: false });
    advance(600);

    expectUrlaub('2026-02-03', false);
  });

  it('suppresses the context menu only while a touch press is held', async () => {
    seed(2026, {});
    await renderApp();
    const cell = getCell('2026-02-03');

    touchDown('2026-02-03');
    expect(fireEvent.contextMenu(cell)).toBe(false);
    touchUp();
    expect(fireEvent.contextMenu(cell)).toBe(true);
  });

  it('the next tap after a long press toggles normally', async () => {
    seed(2026, {});
    await renderApp();

    touchDown('2026-02-03');
    advance(500);
    touchUp();

    touchDown('2026-02-04');
    touchUp();
    fireEvent.click(getCell('2026-02-04'));

    expect(getCell('2026-02-04').className).toContain('urlaub full');
  });

  it('a short tap toggles one day', async () => {
    seed(2026, {});
    await renderApp();

    touchDown('2026-02-03');
    advance(100);
    touchUp();
    fireEvent.click(getCell('2026-02-03'));

    expect(getCell('2026-02-03').className).toContain('urlaub full');
  });

  it('blocks page scrolling only while a long-press range is active', async () => {
    seed(2026, {});
    await renderApp();
    const cell = getCell('2026-02-03');
    const touchMoveEvent = () => {
      const ev = new Event('touchmove', { cancelable: true, bubbles: true });
      cell.dispatchEvent(ev);
      return ev.defaultPrevented;
    };

    expect(touchMoveEvent()).toBe(false);
    touchDown('2026-02-03');
    advance(500);
    expect(touchMoveEvent()).toBe(true);
    touchUp();
    expect(touchMoveEvent()).toBe(false);
  });
});
