import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSchoolHolidays, parseSchoolHolidays } from '../src/lib/schoolHolidays/api';
import {
  readSchoolHolidayCache,
  writeSchoolHolidayCache,
} from '../src/lib/schoolHolidays/cache';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function entry(code: string, startDate: string, endDate: string, groups?: string[]) {
  return {
    startDate,
    endDate,
    type: 'School',
    subdivisions: [{ code: `DE-${code}`, shortName: code }],
    ...(groups ? { groups: groups.map((g) => ({ code: g, shortName: g.slice(3) })) } : {}),
  };
}

describe('parseSchoolHolidays', () => {
  it('expands ranges per day and orders states like BUNDESLAENDER', () => {
    const map = parseSchoolHolidays(
      [entry('BE', '2027-03-29', '2027-04-02'), entry('BY', '2027-03-29', '2027-04-02')],
      2027
    );
    expect(map.get('2027-03-31')).toEqual(['BY', 'BE']);
    expect(map.size).toBe(5);
  });

  it('drops vocational-school groups and keeps general-school groups', () => {
    const map = parseSchoolHolidays(
      [
        entry('MV', '2027-02-01', '2027-02-02', ['DE-MV-BBS']),
        entry('MV', '2027-03-01', '2027-03-02', ['DE-MV-ABS']),
      ],
      2027
    );
    expect(map.has('2027-02-01')).toBe(false);
    expect(map.get('2027-03-01')).toEqual(['MV']);
  });

  it('clips entries that span the year boundary to the requested year', () => {
    const map = parseSchoolHolidays([entry('MV', '2026-12-19', '2027-01-02')], 2027);
    expect([...map.keys()]).toEqual(['2027-01-01', '2027-01-02']);
  });

  it('lists a state once for duplicate entries', () => {
    const map = parseSchoolHolidays(
      [entry('BY', '2027-03-29', '2027-03-30'), entry('BY', '2027-03-30', '2027-03-31')],
      2027
    );
    expect(map.get('2027-03-30')).toEqual(['BY']);
  });

  it('ignores unknown state codes', () => {
    const map = parseSchoolHolidays([entry('XX', '2027-03-29', '2027-03-30')], 2027);
    expect(map.size).toBe(0);
  });

  it('throws when the response is not an array', () => {
    expect(() => parseSchoolHolidays({ foo: 1 }, 2027)).toThrow();
  });
});

describe('fetchSchoolHolidays', () => {
  it('requests the OpenHolidays URL for the year', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchSchoolHolidays(2027);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0] as unknown[])[0]).toBe(
      'https://openholidaysapi.org/SchoolHolidays?countryIsoCode=DE&languageIsoCode=DE&validFrom=2027-01-01&validTo=2027-12-31'
    );
  });

  it('throws on HTTP errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    await expect(fetchSchoolHolidays(2027)).rejects.toThrow();
  });
});

describe('school holiday cache', () => {
  it('round-trips a map', () => {
    const map = new Map<string, ('BY' | 'BE')[]>([
      ['2027-03-31', ['BY', 'BE']],
      ['2027-04-01', ['BY']],
    ]);
    writeSchoolHolidayCache(2027, map);
    expect(readSchoolHolidayCache(2027)).toEqual(map);
  });

  it('returns null when nothing is stored', () => {
    expect(readSchoolHolidayCache(2027)).toBeNull();
  });

  it('returns null for corrupt JSON', () => {
    localStorage.setItem('urlaubsplaner.v1.schoolHolidays:2027', '{not json');
    expect(readSchoolHolidayCache(2027)).toBeNull();
  });

  it('keeps only valid state codes when reading', () => {
    localStorage.setItem(
      'urlaubsplaner.v1.schoolHolidays:2027',
      JSON.stringify({ '2027-03-31': ['BY', 'XX'], '2027-04-01': ['ZZ'] })
    );
    expect(readSchoolHolidayCache(2027)).toEqual(new Map([['2027-03-31', ['BY']]]));
  });
});
