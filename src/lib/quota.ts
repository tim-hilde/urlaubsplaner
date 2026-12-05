import type { VacationByYear } from './vacation';

export type QuotaByYear = Record<string, number>;

export const DEFAULT_QUOTA = 30;

function isValidQuota(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 365;
}

export function normalizeQuotaByYear(raw: unknown): QuotaByYear {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: QuotaByYear = {};
  for (const [year, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isValidQuota(value)) out[year] = value;
  }
  return out;
}

export function migrateQuota(
  legacy: unknown,
  vacByYear: VacationByYear,
  currentYear: number
): QuotaByYear {
  if (!isValidQuota(legacy)) return {};
  const out: QuotaByYear = { [String(currentYear)]: legacy };
  for (const [year, days] of Object.entries(vacByYear)) {
    if (Object.keys(days).length > 0) out[year] = legacy;
  }
  return out;
}
