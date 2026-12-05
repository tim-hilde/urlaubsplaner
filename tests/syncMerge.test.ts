import { describe, expect, it } from 'vitest';
import { emptySyncDoc, normalizeSyncDoc, UnsupportedVersionError, type SyncDoc } from '../src/lib/sync/doc';
import { mergeDocs, sameDoc } from '../src/lib/sync/merge';

function doc(partial: Partial<SyncDoc>): SyncDoc {
  return { ...emptySyncDoc(), ...partial };
}

describe('mergeDocs', () => {
  it('keeps different days from both sides', () => {
    const merged = mergeDocs(
      emptySyncDoc(),
      doc({ vacByYear: { '2026': { '2026-07-14': 'full' } } }),
      doc({ vacByYear: { '2026': { '2026-08-03': 'full' } } })
    );
    expect(merged.vacByYear).toEqual({ '2026': { '2026-07-14': 'full', '2026-08-03': 'full' } });
  });

  it('local wins when both changed the same day', () => {
    const merged = mergeDocs(
      emptySyncDoc(),
      doc({ vacByYear: { '2026': { '2026-07-14': 'half' } } }),
      doc({ vacByYear: { '2026': { '2026-07-14': 'full' } } })
    );
    expect(merged.vacByYear).toEqual({ '2026': { '2026-07-14': 'half' } });
  });

  it('applies a local deletion the remote did not touch', () => {
    const withDay = doc({ vacByYear: { '2026': { '2026-07-14': 'full' } } });
    const merged = mergeDocs(withDay, emptySyncDoc(), withDay);
    expect(merged.vacByYear).toEqual({});
  });

  it('applies a remote year reset the local side did not touch', () => {
    const withDays = doc({
      vacByYear: { '2026': { '2026-01-05': 'full', '2026-01-06': 'half', '2026-01-07': 'full' } },
    });
    const merged = mergeDocs(withDays, withDays, doc({ vacByYear: {} }));
    expect(merged.vacByYear).toEqual({});
  });

  it('without base, remote wins conflicts and local-only days are kept', () => {
    const merged = mergeDocs(
      null,
      doc({ vacByYear: { '2026': { '2026-07-14': 'half', '2026-09-01': 'full' } } }),
      doc({ vacByYear: { '2026': { '2026-07-14': 'full' } } })
    );
    expect(merged.vacByYear).toEqual({ '2026': { '2026-07-14': 'full', '2026-09-01': 'full' } });
  });

  it('merges quota per year and state', () => {
    const merged = mergeDocs(
      doc({ quotaByYear: { '2026': 30 }, state: 'BY' }),
      doc({ quotaByYear: { '2026': 15 }, state: 'BY' }),
      doc({ quotaByYear: { '2026': 30, '2027': 25 }, state: 'NW' })
    );
    expect(merged.quotaByYear).toEqual({ '2026': 15, '2027': 25 });
    expect(merged.state).toBe('NW');
  });
});

describe('sameDoc', () => {
  it('ignores empty year maps', () => {
    expect(sameDoc(doc({ vacByYear: { '2026': {} } }), doc({ vacByYear: {} }))).toBe(true);
    expect(
      sameDoc(doc({ vacByYear: { '2026': { '2026-01-05': 'full' } } }), doc({ vacByYear: {} }))
    ).toBe(false);
  });
});

describe('normalizeSyncDoc', () => {
  it('rejects unknown versions and cleans data', () => {
    expect(() => normalizeSyncDoc({ v: 2 })).toThrow(UnsupportedVersionError);
    expect(
      normalizeSyncDoc({
        v: 1,
        state: 'XX',
        quotaByYear: { '2026': 'a' },
        vacByYear: { '2026': { '2026-01-05': true } },
      })
    ).toEqual({ v: 1, state: 'BY', quotaByYear: {}, vacByYear: { '2026': { '2026-01-05': 'full' } } });
  });
});
