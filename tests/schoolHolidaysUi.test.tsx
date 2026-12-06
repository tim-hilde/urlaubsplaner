import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { BUNDESLAENDER } from '../src/lib/holidays/states';

const SAMPLE = [
  {
    startDate: '2027-03-29',
    endDate: '2027-04-02',
    type: 'School',
    subdivisions: [{ shortName: 'BY' }, { shortName: 'BE' }],
  },
];

const ALL_STATES = [
  {
    startDate: '2027-03-31',
    endDate: '2027-03-31',
    type: 'School',
    subdivisions: BUNDESLAENDER.map(([code]) => ({ shortName: code })),
  },
];

let fetchMock: ReturnType<typeof vi.fn>;

function stubFetch(schoolPayload: unknown) {
  fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => (String(url).includes('openholidaysapi.org') ? schoolPayload : {}),
  }));
  vi.stubGlobal('fetch', fetchMock);
}

function schoolRequests(): number {
  return fetchMock.mock.calls.filter(([url]) => String(url).includes('openholidaysapi.org')).length;
}

function getCell(iso: string): HTMLElement {
  const el = document.querySelector(`[data-iso="${iso}"]`);
  if (!el) throw new Error(`cell ${iso} not found`);
  return el as HTMLElement;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('urlaubsplaner.v1.year', JSON.stringify(2027));
  stubFetch(SAMPLE);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('school holidays toggle', () => {
  it('is off by default: no request, no marking, no legend entry', async () => {
    render(<App />);
    expect(screen.getByRole('button', { name: 'Schulferien zeigen' })).toBeTruthy();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(schoolRequests()).toBe(0);
    expect(document.querySelector('.day.school')).toBeNull();
    expect(screen.queryByText('Schulferien')).toBeNull();
  });

  it('marks school holiday days with a tooltip and legend entry when switched on', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Schulferien zeigen' }));

    expect(screen.getByRole('button', { name: 'Schulferien ausblenden' })).toBeTruthy();
    await waitFor(() => expect(getCell('2027-03-31').className).toContain('school'));
    expect(getCell('2027-03-31').dataset.tip?.endsWith('\nSchulferien: Bayern, Berlin')).toBe(true);
    expect(screen.getByText('Schulferien')).toBeTruthy();
    expect(localStorage.getItem('urlaubsplaner.v1.showSchoolHolidays')).toBe('true');
  });

  it('removes the marking again without another request when switched off', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Schulferien zeigen' }));
    await waitFor(() => expect(getCell('2027-03-31').className).toContain('school'));
    expect(schoolRequests()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Schulferien ausblenden' }));

    expect(document.querySelector('.day.school')).toBeNull();
    expect(screen.getByRole('button', { name: 'Schulferien zeigen' })).toBeTruthy();
    expect(screen.queryByText('Schulferien')).toBeNull();
    expect(schoolRequests()).toBe(1);
  });

  it('grades the line by the number of states with school holidays', async () => {
    const states = BUNDESLAENDER.map(([code]) => ({ shortName: code }));
    stubFetch([
      { startDate: '2027-03-29', endDate: '2027-03-29', type: 'School', subdivisions: states.slice(0, 3) },
      { startDate: '2027-03-30', endDate: '2027-03-30', type: 'School', subdivisions: states.slice(0, 4) },
      { startDate: '2027-03-31', endDate: '2027-03-31', type: 'School', subdivisions: states.slice(0, 9) },
      { startDate: '2027-04-01', endDate: '2027-04-01', type: 'School', subdivisions: states.slice(0, 10) },
    ]);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Schulferien zeigen' }));

    await waitFor(() => expect(getCell('2027-03-29').className).toContain('school'));
    expect(getCell('2027-03-29').className).toContain('school-1');
    expect(getCell('2027-03-30').className).toContain('school-2');
    expect(getCell('2027-03-31').className).toContain('school-2');
    expect(getCell('2027-04-01').className).toContain('school-3');
  });

  it('says so when all 16 states have school holidays on a day', async () => {
    stubFetch(ALL_STATES);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Schulferien zeigen' }));

    await waitFor(() => expect(getCell('2027-03-31').className).toContain('school'));
    expect(getCell('2027-03-31').dataset.tip?.endsWith('\nSchulferien in allen Bundesländern')).toBe(true);
  });

  it('starts switched on when the preference is stored', async () => {
    localStorage.setItem('urlaubsplaner.v1.showSchoolHolidays', 'true');
    render(<App />);

    expect(screen.getByRole('button', { name: 'Schulferien ausblenden' })).toBeTruthy();
    await waitFor(() => expect(getCell('2027-03-31').className).toContain('school'));
  });
});
