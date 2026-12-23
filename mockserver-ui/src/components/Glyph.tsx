const strokes = {
  composer: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  dashboard: 'M3 3h7v10H3zM14 3h7v6h-7zM3 17h7v4H3zM14 13h7v8h-7z',
  traffic: 'M2 12h4l3-10 5 20 3-10h5',
  scenarios: 'M3 3h6v6H3zM15 15h6v6h-6zM6 9v6q0 3 3 3h6M12 6h6v6m-3-3 3 3 3-3',
  library: 'M2 4h20v5H2zM4 9v11h16V9m-11 4h6',
  analysis: 'M18 11a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0m-2 5 5 5M7 11h2l1.5-3 2 6 1.5-3h1',
  match: 'm4 6 2 2 4-5m3 4h7M4 16l2 2 4-5m3 4h7',
  transfer: 'M3 8h17l-5-5m6 13H4l5 5',
  more: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  settings: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m-7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8Q12 12 12 14m0 3v.2',
  sidebar: 'M4 3h16q1 0 1 2v14q0 2-1 2H4q-1 0-1-2V5q0-2 1-2M9 3v18',
  add: 'M4 12h16M12 4v16',
  close: 'M5 5l14 14m0-14L5 19',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  filter: 'M3 5h18M6 12h12M9 19h6',
  search: 'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0m-2 5 6 6',
  sun: 'M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
  moon: 'M11 3a9 9 0 1 0 10 10A8 8 0 0 1 11 3Z',
  workspace: 'M3 5h7l2 3h9v12H3ZM12 11v6m-3-3h6',
  logout: 'M10 3H4v18h6M9 12h12l-4-4m4 4-4 4',
};
export default function Glyph({ name, size = 18 }: { name: keyof typeof strokes; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={strokes[name]} />
  </svg>;
}
