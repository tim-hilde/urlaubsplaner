import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSchoolHolidayCache, writeSchoolHolidayCache } from '../src/lib/schoolHolidays/cache';
import { useSchoolHolidays } from '../src/lib/schoolHolidays/useSchoolHolidays';
import type { BundeslandCode } from '../src/lib/holidays/types';

const url = (year: number) =>
  `https://openholidaysapi.org/SchoolHolidays?countryIsoCode=DE&languageIsoCode=DE&validFrom=${year}-01-01&validTo=${year}-12-31`;

function response(year: number, code: string) {
  return new Response(
    JSON.stringify([
      {
        startDate: `${year}-03-29`,
        endDate: `${year}-03-30`,
        subdivisions: [{ code: `DE-${code}`, shortName: code }],
      },
    ]),
    { status: 200 }
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSchoolHolidays', () => {
  it('returns an empty map and never fetches when disabled', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSchoolHolidays(2027, false));
    expect(result.current.size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches when enabled, returns the data and writes the cache', async () => {
    const fetchMock = vi.fn(async () => response(2027, 'BY'));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSchoolHolidays(2027, true));
    await waitFor(() => expect(result.current.get('2027-03-29')).toEqual(['BY']));
    expect((fetchMock.mock.calls[0] as unknown[])[0]).toBe(url(2027));
    expect(readSchoolHolidayCache(2027)?.get('2027-03-30')).toEqual(['BY']);
  });

  it('returns an empty map without throwing when fetch fails and nothing is cached', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSchoolHolidays(2027, true));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(result.current.size).toBe(0);
  });

  it('shows cached data when fetch fails', async () => {
    writeSchoolHolidayCache(2027, new Map<string, BundeslandCode[]>([['2027-03-29', ['SN']]]));
    const rejected = Promise.reject(new Error('offline'));
    rejected.catch(() => {});
    const fetchMock = vi.fn(() => rejected);
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSchoolHolidays(2027, true));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(async () => {
      await rejected.catch(() => {});
    });
    expect(result.current.get('2027-03-29')).toEqual(['SN']);
  });

  it('never shows data of the previous year after the year changes', async () => {
    let resolve2028: (r: Response) => void = () => {};
    const fetchMock = vi.fn((input: unknown) => {
      if (input === url(2028)) {
        return new Promise<Response>((r) => {
          resolve2028 = r;
        });
      }
      return Promise.resolve(response(2027, 'BY'));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook(({ year }) => useSchoolHolidays(year, true), {
      initialProps: { year: 2027 },
    });
    await waitFor(() => expect(result.current.get('2027-03-29')).toEqual(['BY']));

    rerender({ year: 2028 });
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(url(2028));
    expect(result.current.has('2027-03-29')).toBe(false);
    expect(result.current.size).toBe(0);

    resolve2028(response(2028, 'HH'));
    await waitFor(() => expect(result.current.get('2028-03-29')).toEqual(['HH']));
  });

  it('returns an empty map when disabled even if a cache exists', () => {
    writeSchoolHolidayCache(2027, new Map<string, BundeslandCode[]>([['2027-03-29', ['SN']]]));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSchoolHolidays(2027, false));
    expect(result.current.size).toBe(0);
  });
});
