export type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeToggleProps {
  theme: ThemeMode;
  onChange: (theme: ThemeMode) => void;
}

const ORDER: ThemeMode[] = ['system', 'light', 'dark'];
const LABEL: Record<ThemeMode, string> = {
  system: 'Auto',
  light: 'Hell',
  dark: 'Dunkel',
};
const ICON: Record<ThemeMode, string> = {
  system: 'AUTO',
  light: '☀',
  dark: '☾',
};

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => onChange(next)}
      aria-label={`Farbschema: ${LABEL[theme]} — klicken für ${LABEL[next]}`}
      data-tip={`Farbschema: ${LABEL[theme]} — klicken für ${LABEL[next]}`}
    >
      <span aria-hidden="true">{ICON[theme]}</span>
    </button>
  );
}
