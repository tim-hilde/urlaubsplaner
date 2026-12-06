import { BUNDESLAENDER } from '../holidays/states';
import type { BundeslandCode } from '../holidays/types';
import { loadJSON, saveJSON } from '../storage';
import type { SchoolHolidayMap } from './api';

const VALID_CODES: ReadonlySet<string> = new Set(BUNDESLAENDER.map(([code]) => code));

function cacheKey(year: number): string {
  return `schoolHolidays:${year}`;
}

export function readSchoolHolidayCache(year: number): SchoolHolidayMap | null {
  const raw = loadJSON<unknown>(cacheKey(year), null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const map = new Map<string, BundeslandCode[]>();
  for (const [iso, codes] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(codes)) continue;
    const valid = codes.filter(
      (c): c is BundeslandCode => typeof c === 'string' && VALID_CODES.has(c)
    );
    if (valid.length > 0) map.set(iso, valid);
  }
  return map;
}

export function writeSchoolHolidayCache(year: number, data: SchoolHolidayMap): void {
  saveJSON(cacheKey(year), Object.fromEntries(data));
}
