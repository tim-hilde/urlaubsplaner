import { describe, expect, it } from 'vitest';
import { migrateQuota, normalizeQuotaByYear } from '../src/lib/quota';

describe('normalizeQuotaByYear', () => {
  it('keeps only finite numbers between 0 and 365', () => {
    expect(
      normalizeQuotaByYear({ '2026': 15, '2027': 25.5, '2028': -1, '2029': 400, '2030': '20', '2031': NaN })
    ).toEqual({ '2026': 15, '2027': 25.5 });
  });

  it('returns an empty object for non-objects', () => {
    expect(normalizeQuotaByYear(null)).toEqual({});
    expect(normalizeQuotaByYear([1])).toEqual({});
  });
});

describe('migrateQuota', () => {
  it('applies the legacy quota to the current year and every year with vacation days', () => {
    expect(
      migrateQuota(15, { '2025': { '2025-03-03': 'full' }, '2024': {} }, 2026)
    ).toEqual({ '2026': 15, '2025': 15 });
  });

  it('returns an empty object for an invalid legacy quota', () => {
    expect(migrateQuota(null, {}, 2026)).toEqual({});
    expect(migrateQuota('x', {}, 2026)).toEqual({});
  });
});
