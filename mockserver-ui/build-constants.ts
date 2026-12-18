import { readFileSync } from 'node:fs';

// Rust export targets the published crate. Update the compatibility pin when syncing upstream.
export function rustClientMajorVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  const major = /^(\d+)\.\d+\.\d+$/.exec(pkg.rustClientVersion)?.[1];
  if (!major) throw new Error('Invalid rustClientVersion in mockserver-ui/package.json');
  return major;
}

// Vite regenerates the entry script tags. Let each entry set its theme before
// the first paint, without inline scripts, extra public endpoints or shared chunks.
export const renderWithTheme = {
  name: 'render-with-theme',
  transformIndexHtml(html: string) {
    return html.replace('<script type="module"', '<script blocking="render" type="module"');
  },
};
