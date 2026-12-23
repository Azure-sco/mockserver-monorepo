import Box from '@mui/material/Box';

const tones: Record<string, string> = {
  GET: 'var(--ms-ok)', POST: 'var(--ms-blue)', PUT: 'var(--ms-orange)', DELETE: 'var(--ms-bad)',
};
export default function MethodBadge({ method }: { method: string }) {
  const color = Object.prototype.hasOwnProperty.call(tones, method) ? tones[method] : 'var(--ms-primary)';
  return <Box component="span" title={method} sx={{
    font: '600 11px/19px var(--ms-code)', px: '6px', borderRadius: '4px', color,
    bgcolor: 'color-mix(in srgb, currentColor 10%, transparent)', display: 'inline-block',
    maxWidth: 90, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flexShrink: 0,
  }}>{method}</Box>;
}
