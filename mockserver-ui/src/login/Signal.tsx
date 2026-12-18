// Static example traffic. No business requests or form values enter the drawing.
const route = 'M64 139v54q0 7 7 11l225 123q14 8 28 0l68-37q8-4 16 0l131 72q8 4 8 13v19';

export default function Signal() {
  return (
    <svg className="signal" viewBox="0 0 620 480" fill="none" aria-hidden="true">
      <defs>
        <pattern id="grid" width="64" height="36" patternUnits="userSpaceOnUse">
          <path d="M0 18 32 0l32 18-32 18Z" stroke="currentColor" strokeOpacity=".09"/>
          <circle cx="32" r="1.6" fill="currentColor" fillOpacity=".24"/>
        </pattern>
        <radialGradient id="fade">
          <stop offset=".34" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/>
        </radialGradient>
        <mask id="plane"><ellipse cx="310" cy="235" rx="315" ry="239" fill="url(#fade)"/></mask>
        <linearGradient id="metal" x2=".7" y2="1">
          <stop stopColor="var(--metal-lit)"/><stop offset="1" stopColor="var(--metal)"/>
        </linearGradient>
        <linearGradient id="glass" x2="1" y2=".6">
          <stop stopColor="var(--glass-lit)"/><stop offset="1" stopColor="var(--glass)"/>
        </linearGradient>
        <path id="face" d="M-104 -7 -12 -58q12-7 24 0l92 51q12 7 0 14L12 58q-12 7-24 0L-104 7q-12-7 0-14Z"/>
        <g id="blade" stroke="var(--edge)" strokeLinejoin="round">
          <path fill="var(--side)" d="M-110 0v24q0 5 6 8l92 51q12 7 24 0l92-51q6-3 6-8V0Z"/>
          <path fill="var(--front)" stroke="none" d="M-109 0v24q0 4 6 7l92 51q6 3 11 3V42Z"/>
          <use href="#face" fill="url(#metal)"/>
          <path d="m-91 26 15 8m8 5 3 1.5" stroke="var(--beam)" strokeWidth="3.5" strokeLinecap="round"/>
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} d={`M${50+i*6} ${46-i*3.3}v9`} stroke="var(--edge)" strokeLinecap="round" strokeWidth="2"/>
          ))}
        </g>
      </defs>
      <rect width="620" height="480" fill="url(#grid)" mask="url(#plane)"/>
      <g stroke="currentColor" strokeOpacity=".38" strokeLinejoin="round">
        <path d="m88 298 50-28 50 28 103-58M350 185l113-63 64 36M338 282l112-62 58 32 58-32"/>
        <path strokeDasharray="3 5" d="m132 164 322 178m-298 21 336-185"/>
        {[[88,298],[527,158],[566,220],[156,363],[492,178]].map(([x,y]) => (
          <circle key={x} cx={x} cy={y} r="4" fill="var(--ms-paper)" strokeWidth="1.5"/>
        ))}
      </g>
      <path d={route} stroke="currentColor" strokeWidth="1.7"/>
      <path d={route} className="flow" pathLength="100" stroke="var(--beam)" strokeWidth="3" strokeLinecap="round"/>
      <g className="stack">
        <g transform="translate(310 231)">
          <use href="#face" transform="translate(0 98) scale(1.17)" fill="var(--ms-primary)" fillOpacity=".05" stroke="currentColor" strokeOpacity=".5"/>
          <use className="base" href="#blade" y="40"/>
          <use href="#blade" y="-10"/>
          <g className="lid">
            <use href="#blade" y="-60"/>
            <g transform="translate(0 -60)">
              <use href="#face" fill="url(#glass)" stroke="var(--rim)" strokeWidth="1.5"/>
              <use href="#face" transform="scale(.87)" stroke="var(--etch)" strokeOpacity=".32"/>
              <g stroke="var(--etch)" strokeLinecap="round" strokeLinejoin="round">
                <path className="code" d="m-26 -10 -17 10 17 10m52 -20 17 10-17 10M11 -21 -11 21" strokeWidth="6"/>
                <g className="shield" strokeWidth="4.5">
                  <path d="M0-26 24-17v12Q24 14 0 26Q-24 14-24-5v-12Z"/>
                  <path d="M-10-2l7 8L11-8"/>
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
      <g className="packets">
        <g transform="translate(36 106)">
          <rect width="130" height="34" rx="8"/><text x="13" y="22"><tspan>GET</tspan> /orders</text>
        </g>
        <g transform="translate(464 392)">
          <rect width="110" height="34" rx="8"/><path d="m14 17 4 4 8-9" stroke="currentColor" strokeWidth="2"/>
          <text x="37" y="22">200 OK</text>
        </g>
      </g>
    </svg>
  );
}
