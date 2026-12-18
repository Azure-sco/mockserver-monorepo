import type { ThemeMode } from '../types';

// Shared by two separate entry points. Keep this module independent of MUI and the dashboard store.
export const surfaces = {
  dark: { canvas: '#121212', paper: '#1e1e1e', primary: '#00bcd4' },
  light: { canvas: '#fafafa', paper: '#ffffff', primary: '#006d75' },
};
export const uiFont = '"Roboto", "Helvetica", "Arial", "PingFang SC", "Microsoft YaHei UI", sans-serif';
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
  root.style.setProperty('--ms-paper', palette.paper);
  root.style.setProperty('--ms-primary', palette.primary);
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
