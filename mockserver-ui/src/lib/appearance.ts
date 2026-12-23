import type { ThemeMode } from '../types';

// Shared by two separate entry points. Keep this module independent of MUI and the dashboard store.
const brand = { accent: '#574be6', accentHover: '#4e43cf' };
export const surfaces = {
  dark: { ...brand, canvas: '#15161d', paper: '#15161d', blue: '#8db8ff', orange: '#f2b559', nav: '#101117', soft: '#1d1f29', hover: '#202230', line: '#303241', row: '#272936', ink: '#edeef6', sub: '#c2c6d7', muted: 'rgb(152, 159, 182)', primary: '#a299ff', tint: '#2b284c', ok: '#5cdbb1', bad: '#ff859a' },
  light: { ...brand, canvas: '#ffffff', paper: '#ffffff', blue: '#255dc6', orange: '#ac5608', nav: '#f8f9fc', soft: '#f7f8fb', hover: '#f8f9ff', line: '#e6e8ef', row: '#edeef3', ink: '#191d2c', sub: '#52596c', muted: '#687084', primary: brand.accent, tint: '#eeedff', ok: '#087656', bad: '#b63350' },
};
export const uiFont = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
export const codeFont = '"SFMono-Regular", Consolas, "Liberation Mono", monospace';
const preference = 'mockserver-theme';

export function getInitialTheme(): ThemeMode {
  try {
    return globalThis.localStorage?.getItem(preference) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const palette = surfaces[mode];
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  root.style.backgroundColor = palette.canvas;
  for (const [name, value] of Object.entries(palette)) root.style.setProperty('--ms-' + name, value);
  root.style.setProperty('--ms-code', codeFont);
  root.style.setProperty('--ms-font', uiFont);
}

export function saveTheme(mode: ThemeMode) {
  applyTheme(mode);
  try {
    globalThis.localStorage?.setItem(preference, mode);
  } catch {
    // Theme changes still work for the current document when storage is blocked.
  }
}
