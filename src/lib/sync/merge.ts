import type { BundeslandCode } from '../holidays/types';
import { emptySyncDoc, type SyncDoc } from './doc';
import type { QuotaByYear } from '../quota';
import type { VacationByYear, VacationValue } from '../vacation';

type FlatValue = string | number;

function flat(doc: SyncDoc): Map<string, FlatValue> {
  const out = new Map<string, FlatValue>();
  out.set('state', doc.state);
  for (const [year, value] of Object.entries(doc.quotaByYear)) out.set(`quota/${year}`, value);
  for (const [year, days] of Object.entries(doc.vacByYear)) {
    for (const [iso, value] of Object.entries(days)) out.set(`vac/${year}/${iso}`, value);
  }
  return out;
}

function unflat(values: Map<string, FlatValue>): SyncDoc {
  const doc = emptySyncDoc();
  const quotaByYear: QuotaByYear = {};
  const vacByYear: VacationByYear = {};
  for (const [key, value] of values) {
    if (key === 'state') {
      doc.state = value as BundeslandCode;
    } else if (key.startsWith('quota/')) {
      quotaByYear[key.slice('quota/'.length)] = value as number;
    } else {
      const [, year, iso] = key.split('/');
      (vacByYear[year] ??= {})[iso] = value as VacationValue;
    }
  }
  return { ...doc, quotaByYear, vacByYear };
}

export function sameDoc(a: SyncDoc, b: SyncDoc): boolean {
  const fa = flat(a);
  const fb = flat(b);
  if (fa.size !== fb.size) return false;
  for (const [key, value] of fa) {
    if (fb.get(key) !== value) return false;
  }
  return true;
}

export function mergeDocs(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc): SyncDoc {
  const b = flat(base ?? emptySyncDoc());
  const l = flat(local);
  const r = flat(remote);
  const keys = new Set([...b.keys(), ...l.keys(), ...r.keys()]);
  const merged = new Map<string, FlatValue>();
  for (const key of keys) {
    let value: FlatValue | undefined;
    if (base === null) value = r.has(key) ? r.get(key) : l.get(key);
    else if (l.get(key) === b.get(key)) value = r.get(key);
    else if (r.get(key) === b.get(key)) value = l.get(key);
    else value = l.get(key);
    if (value !== undefined) merged.set(key, value);
  }
  return unflat(merged);
}
