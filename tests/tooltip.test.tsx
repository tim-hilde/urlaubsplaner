import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { Bridges } from '../src/components/Bridges';
import { Tooltip } from '../src/components/Tooltip';

function tip(): HTMLElement | null {
  return document.querySelector('.tip');
}

function renderTarget(): HTMLElement {
  const { getByText } = render(
    <>
      <Tooltip />
      <div data-tip={'Zeile 1\nZeile 2'}>x</div>
    </>,
  );
  return getByText('x');
}

function hover(el: HTMLElement, init: PointerEventInit = {}) {
  fireEvent.pointerOver(el, { pointerType: 'mouse', buttons: 0, ...init });
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  class MockPointerEvent extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? '';
    }
  }
  vi.stubGlobal('PointerEvent', MockPointerEvent);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Tooltip', () => {
  it('shows the hint on mouse hover', () => {
    hover(renderTarget());
    expect(tip()?.textContent).toBe('Zeile 1\nZeile 2');
  });

  it('shows nothing for touch', () => {
    hover(renderTarget(), { pointerType: 'touch' });
    expect(tip()).toBeNull();
  });

  it('shows nothing while a mouse button is held', () => {
    hover(renderTarget(), { buttons: 1 });
    expect(tip()).toBeNull();
  });

  it('hides on pointerdown', () => {
    const el = renderTarget();
    hover(el);
    fireEvent.pointerDown(el, { pointerType: 'mouse', buttons: 1 });
    expect(tip()).toBeNull();
  });

  it('hides on scroll', () => {
    hover(renderTarget());
    fireEvent.scroll(window);
    expect(tip()).toBeNull();
  });

  it('shows the current text after a click', async () => {
    const el = renderTarget();
    hover(el);
    fireEvent.pointerDown(el, { pointerType: 'mouse', buttons: 1 });
    el.dataset.tip = 'Neu';
    fireEvent.pointerUp(el, { pointerType: 'mouse', buttons: 0 });
    await waitFor(() => expect(tip()?.textContent).toBe('Neu'));
  });

  it('stays hidden when the mouse leaves right after a click', async () => {
    const el = renderTarget();
    hover(el);
    fireEvent.pointerDown(el, { pointerType: 'mouse', buttons: 1 });
    fireEvent.pointerUp(el, { pointerType: 'mouse', buttons: 0 });
    hover(document.body);
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(tip()).toBeNull();
  });
});

describe('App tooltips', () => {
  it('the app renders no system tooltips', async () => {
    localStorage.setItem('urlaubsplaner.v1.year', JSON.stringify(2026));
    await act(async () => {
      render(<App />);
    });
    expect(document.querySelectorAll('[title]')).toHaveLength(0);
    expect(document.querySelectorAll('.day[data-tip]').length).toBeGreaterThan(0);
  });

  it('bridges describe their state to screen readers', () => {
    const bridge = { id: 'b', holidayName: 'Tag der Arbeit', bridgeDays: ['2026-05-02'], gain: 3, label: '2. Mai' };
    const { container } = render(<Bridges bridges={[bridge]} vac={{}} onApply={() => {}} />);
    expect(container.querySelector('.bridge')?.getAttribute('aria-description')).toBe('Klick zum Eintragen');
  });
});
