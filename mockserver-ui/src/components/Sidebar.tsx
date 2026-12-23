import BrandMark from './BrandMark';
import type { MouseEventHandler, ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Drawer from '@mui/material/Drawer';
import Tooltip from '@mui/material/Tooltip';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { uiText } from '../lib/dashboardLocale';

interface ActionProps {
  icon: ReactNode;
  label: string;
  hint: string;
  ariaLabel?: string;
  current?: 'page' | 'true';
  expanded?: boolean;
  menu?: boolean;
  danger?: boolean;
  count?: number;
  onClick: MouseEventHandler<HTMLButtonElement>;
}

export function NavAction({ icon, count, label, hint, ariaLabel, current, expanded, menu, danger, onClick }: ActionProps) {
  return (
    <Tooltip describeChild placement="right" enterDelay={350} title={label === hint ? label : <><strong>{label}</strong><br />{hint}</>}>
      <Button
        aria-label={ariaLabel ?? label}
        aria-expanded={expanded}
        aria-current={current}
        aria-haspopup={menu ? 'menu' : undefined}
        onClick={onClick}
        startIcon={icon}
        endIcon={menu ? <ChevronRightIcon /> : expanded !== undefined
          ? <ExpandMoreIcon sx={{ transform: expanded ? 'rotate(180deg)' : undefined }} /> : undefined}
        sx={{
          color: danger ? 'error.main' : current ? 'primary.main' : 'var(--ms-sub)',
          fontWeight: current ? 600 : 450,
          bgcolor: current ? (theme) => theme.palette.mode === 'dark' ? 'rgba(118,100,238,.22)' : 'rgba(90,78,235,.09)' : undefined,
          '&:hover, &:focus-visible': { bgcolor: current ? 'action.selected' : 'divider' },
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
        }}
      >
        <span className="nav-label">{label}</span>
        {count !== undefined && <span className="nav-label" style={{ marginLeft: 'auto', fontSize: 12 }}>{count}</span>}
      </Button>
    </Tooltip>
  );
}

interface SidebarProps {
  mobile: boolean;
  open: boolean;
  onClose: () => void;
  compact: boolean;
  children: ReactNode;
}

export function Sidebar({ mobile, open, onClose, compact, children }: SidebarProps) {
  const nav = (
    <Box component="nav" aria-label={uiText('Console navigation', '控制台导航')}
      sx={{
        width: compact ? 68 : mobile ? 252 : 224, maxWidth: '90vw', minHeight: 0, gridColumn: 1, gridRow: '1 / -1',
        height: '100%', display: 'flex', flexDirection: 'column', overflowY: 'auto', overflowX: 'hidden',
        bgcolor: 'var(--ms-nav)', borderRight: 1, borderColor: 'divider', scrollbarWidth: 'thin',
        px: '13px', pb: 2, gap: '4px',
        '& .MuiButton-root': {
          textTransform: 'none', justifyContent: compact ? 'center' : 'flex-start', textAlign: 'left',
          minWidth: 0, width: '100%', minHeight: mobile ? 44 : 40, px: compact ? 0 : 1.5,
          flexShrink: 0, borderRadius: '7px', lineHeight: 1.4, fontSize: 14,
        },
        '& .MuiButton-startIcon': { ml: 0, mr: compact ? 0 : 1.4, color: 'inherit' },
        '& .MuiButton-startIcon svg': { fontSize: 18, mr: 0 },
        '& .MuiButton-endIcon': { display: compact ? 'none' : 'flex', ml: 'auto', mr: 0, opacity: 0.7 },
        '& .nav-label': { display: compact ? 'none' : 'inline' },
        '& .MuiDivider-root': { my: 1.25, mx: 1.25 },
        '& .nav-heading': {
          display: compact ? 'none' : 'block', px: 1.5, pt: 0.8, pb: 0.5,
          fontSize: 12, fontWeight: 500, color: 'text.secondary',
        },
      }}>
      <Box sx={{ display: 'flex', gap: '10px', alignItems: 'center', minHeight: 66,
        justifyContent: compact ? 'center' : 'flex-start', pl: compact ? 0 : '9px',
        font: '700 20px "Segoe UI", Arial, sans-serif', letterSpacing: '-.8px',
        '& svg': { color: 'primary.main' } }}>
        <BrandMark /><span className="nav-label">MockServer</span>
      </Box>
      {children}
    </Box>
  );
  return mobile ? (
    <Drawer open={open} onClose={onClose} anchor="left" slotProps={{ paper: { sx: { borderRadius: 0 } } }}>
      {nav}
    </Drawer>
  ) : nav;
}
