export function isoOf(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function dowMonFirst(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function addDays(date: Date, n: number): Date {
  const r = new Date(date);
  r.setDate(r.getDate() + n);
  return r;
}

export function rangeIsos(from: string, to: string): string[] {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const start = new Date(fy, fm - 1, fd);
  const end = new Date(ty, tm - 1, td);
  const dir = start.getTime() <= end.getTime() ? 1 : -1;
  const result: string[] = [];
  const cur = new Date(start);
  while (dir === 1 ? cur.getTime() <= end.getTime() : cur.getTime() >= end.getTime()) {
    result.push(isoOf(cur.getFullYear(), cur.getMonth(), cur.getDate()));
    cur.setDate(cur.getDate() + dir);
  }
  return result;
}

export function todayISO(): string {
  const d = new Date();
  return isoOf(d.getFullYear(), d.getMonth(), d.getDate());
}
