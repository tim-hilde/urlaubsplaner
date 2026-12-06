import { BUNDESLAENDER } from '../holidays/states';
import type { BundeslandCode } from '../holidays/types';

export type SchoolHolidayMap = Map<string, BundeslandCode[]>;

interface RawEntry {
  startDate?: unknown;
  endDate?: unknown;
  subdivisions?: unknown;
  groups?: unknown;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATE_ORDER = BUNDESLAENDER.map(([code]) => code);

function isGeneralSchoolEntry(groups: unknown): boolean {
  if (!Array.isArray(groups) || groups.length === 0) return true;
  // Mecklenburg-Vorpommern lists general (-ABS) and vocational (-BBS) schools separately; only -ABS counts.
  return groups.some((g) => typeof g?.code === 'string' && g.code.endsWith('-ABS'));
}

function toDay(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

export function parseSchoolHolidays(raw: unknown, year: number): SchoolHolidayMap {
  if (!Array.isArray(raw)) {
    throw new Error('Unexpected response shape: expected array');
  }
  const yearStart = toDay(`${year}-01-01`);
  const yearEnd = toDay(`${year}-12-31`);
  const found = new Map<string, Set<BundeslandCode>>();

  for (const item of raw as RawEntry[]) {
    if (!item || typeof item !== 'object') continue;
    const { startDate, endDate, subdivisions, groups } = item;
    if (typeof startDate !== 'string' || typeof endDate !== 'string') continue;
    if (!ISO_DATE.test(startDate) || !ISO_DATE.test(endDate)) continue;
    if (!Array.isArray(subdivisions) || !isGeneralSchoolEntry(groups)) continue;

    const states = subdivisions
      .map((s) => s?.shortName)
      .filter((c): c is BundeslandCode => STATE_ORDER.includes(c));
    if (states.length === 0) continue;

    const from = Math.max(toDay(startDate), yearStart);
    const to = Math.min(toDay(endDate), yearEnd);
    for (let t = from; t <= to; t += 86_400_000) {
      const iso = new Date(t).toISOString().slice(0, 10);
      let set = found.get(iso);
      if (!set) {
        set = new Set();
        found.set(iso, set);
      }
      for (const code of states) set.add(code);
    }
  }

  const result: SchoolHolidayMap = new Map();
  for (const [iso, set] of found) {
    result.set(iso, STATE_ORDER.filter((code) => set.has(code)));
  }
  return result;
}

export async function fetchSchoolHolidays(
  year: number,
  signal?: AbortSignal
): Promise<SchoolHolidayMap> {
  const url = `https://openholidaysapi.org/SchoolHolidays?countryIsoCode=DE&languageIsoCode=DE&validFrom=${year}-01-01&validTo=${year}-12-31`;
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from openholidaysapi.org`);
  }
  return parseSchoolHolidays(await response.json(), year);
}
