import { fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
});