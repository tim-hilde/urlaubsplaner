import type { BundeslandCode } from '../holidays/types';
import { BUNDESLAENDER } from '../holidays/states';
import { normalizeQuotaByYear, type QuotaByYear } from '../quota';
import { normalizeVacationByYear, type VacationByYear } from '../vacation';

export interface SyncDoc {
  v: 1;
  state: BundeslandCode;
  quotaByYear: QuotaByYear;
  vacByYear: VacationByYear;
}

export class UnsupportedVersionError extends Error {
  constructor(version: unknown) {
    super(`Unsupported sync document version: ${String(version)}`);
    this.name = 'UnsupportedVersionError';
  }
}

export function normalizeSyncDoc(raw: unknown): SyncDoc {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (obj.v !== 1) throw new UnsupportedVersionError(obj.v);
  const state = BUNDESLAENDER.find(([code]) => code === obj.state)?.[0] ?? 'BY';
  return {
    v: 1,
    state,
    quotaByYear: normalizeQuotaByYear(obj.quotaByYear),
    vacByYear: normalizeVacationByYear(obj.vacByYear),
  };
}

export function emptySyncDoc(): SyncDoc {
  return { v: 1, state: 'BY', quotaByYear: {}, vacByYear: {} };
}
