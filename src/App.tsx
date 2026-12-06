import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import { Masthead } from './components/Masthead';
import { SyncDialog } from './components/SyncDialog';
import type { ThemeMode } from './components/ThemeToggle';
import { Month } from './components/Month';
import { Bridges } from './components/Bridges';
import { Legend } from './components/Legend';
import { useHolidays } from './lib/holidays/useHolidays';
import { useSchoolHolidays } from './lib/schoolHolidays/useSchoolHolidays';
import { computeBridges } from './lib/bridges';
import { dowMonFirst, rangeIsos } from './lib/dates';
import {
  countVacation,
  countVacationPerMonth,
  cycleVacation,
  normalizeVacationByYear,
} from './lib/vacation';
import type { VacationByYear, VacationValue } from './lib/vacation';
import type { BundeslandCode } from './lib/holidays/types';
import { DEFAULT_QUOTA, migrateQuota, normalizeQuotaByYear } from './lib/quota';
import type { QuotaByYear } from './lib/quota';
import { loadJSON, removeKey, saveJSON } from './lib/storage';
import type { SyncDoc } from './lib/sync/doc';
import { sameDoc } from './lib/sync/merge';
import { useSync } from './lib/sync/useSync';

const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 10;

const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

function resolve<T>(action: SetStateAction<T>, prev: T): T {
  return typeof action === 'function' ? (action as (prev: T) => T)(prev) : action;
}

function loadData(): SyncDoc {
  const vacByYear = normalizeVacationByYear(loadJSON<unknown>('vacByYear', {}));
  const stored = loadJSON<unknown>('quotaByYear', null);
  const quotaByYear =
    stored !== null
      ? normalizeQuotaByYear(stored)
      : migrateQuota(loadJSON<unknown>('quota', null), vacByYear, new Date().getFullYear());
  return { v: 1, state: loadJSON('state', 'BY' as BundeslandCode), quotaByYear, vacByYear };
}

export function App() {
  const [year, setYear] = useState<number>(() => loadJSON('year', new Date().getFullYear()));
  const [theme, setTheme] = useState<ThemeMode>(() => loadJSON<ThemeMode>('theme', 'system'));
  const [showSchoolHolidays, setShowSchoolHolidays] = useState<boolean>(() =>
    loadJSON('showSchoolHolidays', false)
  );
  const [data, setData] = useState<SyncDoc>(loadData);
  const dataRef = useRef(data);

  const updateData = useCallback((fn: (d: SyncDoc) => SyncDoc) => {
    const next = fn(dataRef.current);
    if (sameDoc(next, dataRef.current)) return;
    dataRef.current = next;
    setData(next);
  }, []);
  const getData = useCallback(() => dataRef.current, []);
  const replaceData = useCallback((doc: SyncDoc) => updateData(() => doc), [updateData]);

  const setState = useCallback(
    (action: SetStateAction<BundeslandCode>) =>
      updateData((d) => ({ ...d, state: resolve(action, d.state) })),
    [updateData]
  );
  const setQuotaByYear = useCallback(
    (action: SetStateAction<QuotaByYear>) =>
      updateData((d) => ({ ...d, quotaByYear: resolve(action, d.quotaByYear) })),
    [updateData]
  );
  const setVacByYear = useCallback(
    (action: SetStateAction<VacationByYear>) =>
      updateData((d) => ({ ...d, vacByYear: resolve(action, d.vacByYear) })),
    [updateData]
  );

  const sync = useSync(getData, data, replaceData);
  const [syncOpen, setSyncOpen] = useState(false);
  const closeSync = useCallback(() => setSyncOpen(false), []);

  const { state, quotaByYear, vacByYear } = data;

  useEffect(() => saveJSON('year', year), [year]);
  useEffect(() => saveJSON('state', state), [state]);
  useEffect(() => saveJSON('theme', theme), [theme]);
  useEffect(() => saveJSON('showSchoolHolidays', showSchoolHolidays), [showSchoolHolidays]);
  useEffect(() => saveJSON('vacByYear', vacByYear), [vacByYear]);
  useEffect(() => {
    saveJSON('quotaByYear', quotaByYear);
    removeKey('quota');
  }, [quotaByYear]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    };
    apply();
    if (theme !== 'system') return;
    const onChange = () => apply();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  const { data: holidayMap, status, error, fetchedAt, refresh } = useHolidays(year, state);

  const schoolHolidays = useSchoolHolidays(year, showSchoolHolidays);

  const yearKey = String(year);
  const vac = vacByYear[yearKey] ?? {};
  const quota = quotaByYear[yearKey] ?? DEFAULT_QUOTA;

  // Cleanup: drop entries that are now weekends/holidays for the active year.
  useEffect(() => {
    setVacByYear((prev) => {
      const current = prev[yearKey];
      if (!current) return prev;
      let changed = false;
      const cleaned: typeof current = {};
      for (const [iso, value] of Object.entries(current)) {
        const [y, m, d] = iso.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        const isWE = dowMonFirst(dt) >= 5;
        if (isWE || holidayMap.has(iso)) {
          changed = true;
          continue;
        }
        cleaned[iso] = value;
      }
      if (!changed) return prev;
      return { ...prev, [yearKey]: cleaned };
    });
  }, [holidayMap, yearKey]);

  const toggleDay = useCallback((iso: string) => {
    setVacByYear((prev) => {
      const cur = { ...(prev[yearKey] ?? {}) };
      const next = cycleVacation(cur[iso]);
      if (next === undefined) delete cur[iso];
      else cur[iso] = next;
      return { ...prev, [yearKey]: cur };
    });
  }, [yearKey]);

  const applyBridge = useCallback((isos: string[], applied: boolean) => {
    setVacByYear((prev) => {
      const cur = { ...(prev[yearKey] ?? {}) };
      if (applied) {
        for (const iso of isos) delete cur[iso];
      } else {
        for (const iso of isos) {
          if (!cur[iso]) cur[iso] = 'full' as VacationValue;
        }
      }
      return { ...prev, [yearKey]: cur };
    });
  }, [yearKey]);

  const paintRange = useCallback((from: string, to: string, paint: 'full' | 'remove') => {
    setVacByYear((prev) => {
      const cur = { ...(prev[yearKey] ?? {}) };
      for (const iso of rangeIsos(from, to)) {
        const [y, m, d] = iso.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        if (dowMonFirst(dt) >= 5 || holidayMap.has(iso)) continue;
        if (paint === 'remove') delete cur[iso];
        else cur[iso] = 'full' as VacationValue;
      }
      return { ...prev, [yearKey]: cur };
    });
  }, [yearKey, holidayMap]);

  const dragRef = useRef<{ paint: 'full' | 'remove'; lastIso: string } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const touchPressRef = useRef(false);
  const rangeActiveRef = useRef(false);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    // Must be non-passive and attached before touchstart, or Chrome delivers touchmove as uncancelable.
    const onTouchMove = (ev: TouchEvent) => {
      if (rangeActiveRef.current) ev.preventDefault();
    };
    grid.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => grid.removeEventListener('touchmove', onTouchMove);
  }, []);

  const handleGridPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    suppressClickRef.current = false;
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-iso]');
    if (!cell) return;
    const isTouch = e.pointerType === 'touch';
    if (isTouch && !e.isPrimary) return;
    // A pointerup can be missed when releasing outside the window — drop stale listeners.
    dragCleanupRef.current?.();
    const startIso = cell.dataset.iso ?? '';

    if (isTouch) {
      const startX = e.clientX;
      const startY = e.clientY;
      const paint = vac[startIso] ? 'remove' : 'full';
      touchPressRef.current = true;

      const onMove = (ev: PointerEvent) => {
        const drag = dragRef.current;
        if (!drag) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > LONG_PRESS_SLOP_PX) onEnd();
          return;
        }
        if ((ev.buttons & 1) === 0) return;
        const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
        const target = el?.closest<HTMLElement>('[data-iso]');
        if (!target) return;
        const targetIso = target.dataset.iso ?? '';
        if (targetIso === drag.lastIso) return;
        paintRange(startIso, targetIso, drag.paint);
        drag.lastIso = targetIso;
      };
      const timer = window.setTimeout(() => {
        dragRef.current = { paint, lastIso: startIso };
        rangeActiveRef.current = true;
        suppressClickRef.current = true;
        paintRange(startIso, startIso, paint);
        navigator.vibrate?.(10);
      }, LONG_PRESS_MS);
      function onEnd() {
        window.clearTimeout(timer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        dragRef.current = null;
        rangeActiveRef.current = false;
        touchPressRef.current = false;
        dragCleanupRef.current = null;
      }

      dragCleanupRef.current = onEnd;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
      return;
    }

    dragRef.current = { paint: vac[startIso] ? 'remove' : 'full', lastIso: startIso };

    const onMove = (ev: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || (ev.buttons & 1) === 0) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const target = el?.closest<HTMLElement>('[data-iso]');
      if (!target) return;
      const targetIso = target.dataset.iso ?? '';
      if (targetIso === drag.lastIso) return;
      paintRange(startIso, targetIso, drag.paint);
      drag.lastIso = targetIso;
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      dragRef.current = null;
      dragCleanupRef.current = null;
    };

    dragCleanupRef.current = onEnd;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }, [vac, paintRange]);

  const handleGridClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    e.stopPropagation();
  }, []);

  const handleGridContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (touchPressRef.current) e.preventDefault();
  }, []);

  const resetYear = useCallback(() => {
    if (!confirm(`Urlaubstage für ${year} löschen?`)) return;
    setVacByYear((prev) => {
      const next = { ...prev };
      delete next[yearKey];
      return next;
    });
  }, [year, yearKey]);

  const used = useMemo(() => countVacation(vac), [vac]);
  const remaining = Math.max(0, quota - used);
  const over = Math.max(0, used - quota);
  const monthUsed = useMemo(() => countVacationPerMonth(vac, year), [vac, year]);
  const bridges = useMemo(() => computeBridges(year, holidayMap, vac), [year, holidayMap, vac]);

  return (
    <div className="page">
      <Masthead
        year={year}
        setYear={setYear}
        state={state}
        setState={setState}
        quota={quota}
        setQuota={(q) => setQuotaByYear((prev) => ({ ...prev, [yearKey]: q }))}
        theme={theme}
        setTheme={setTheme}
        remaining={remaining}
        over={over}
        status={status}
        fetchedAt={fetchedAt}
        error={error}
        onRefresh={refresh}
        syncState={sync.state}
        onOpenSync={() => setSyncOpen(true)}
      />

      {syncOpen && (
        <SyncDialog
          config={sync.config}
          state={sync.state}
          onConnect={sync.connect}
          onDisconnect={sync.disconnect}
          onSyncNow={sync.syncNow}
          onClose={closeSync}
        />
      )}

      <Legend
        schoolHolidays={showSchoolHolidays}
        onToggleSchoolHolidays={() => setShowSchoolHolidays((v) => !v)}
        onReset={resetYear}
        onRefreshHolidays={refresh}
      />

      <Bridges bridges={bridges} vac={vac} onApply={applyBridge} />

      <div className="grid-section-title">Jahr · {year}</div>

      <div
        ref={gridRef}
        className="year-grid"
        onPointerDown={handleGridPointerDown}
        onClickCapture={handleGridClickCapture}
        onContextMenu={handleGridContextMenu}
      >
        {MONTH_NAMES.map((name, mi) => (
          <Month
            key={mi}
            year={year}
            monthIndex={mi}
            name={name}
            holidayMap={holidayMap}
            schoolHolidays={schoolHolidays}
            vac={vac}
            onToggle={toggleDay}
            urlaubCount={monthUsed[mi]}
          />
        ))}
      </div>
    </div>
  );
}
