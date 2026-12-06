import { useEffect, useMemo, useState } from 'react';
import type { BundeslandCode } from '../holidays/types';
import { fetchSchoolHolidays, type SchoolHolidayMap } from './api';
import { readSchoolHolidayCache, writeSchoolHolidayCache } from './cache';

interface State {
  year: number;
  data: SchoolHolidayMap;
}

const EMPTY: SchoolHolidayMap = new Map<string, BundeslandCode[]>();

export function useSchoolHolidays(year: number, enabled: boolean): SchoolHolidayMap {
  const [state, setState] = useState<State | null>(null);
  const cached = useMemo(
    () => (enabled ? readSchoolHolidayCache(year) : null),
    [year, enabled]
  );

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchSchoolHolidays(year, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        writeSchoolHolidayCache(year, data);
        setState({ year, data });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [year, enabled]);

  if (!enabled) return EMPTY;
  if (state && state.year === year) return state.data;
  return cached ?? EMPTY;
}
