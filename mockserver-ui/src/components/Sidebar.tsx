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
  onClick: MouseEventHandler<HTMLButtonElement>;
}

export function NavAction({ icon, label, hint, ariaLabel, current, expanded, menu, danger, onClick }: ActionProps) {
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
          color: danger ? 'error.main' : current ? 'primary.main' : 'text.primary',
          fontWeight: current ? 650 : 450,
          bgcolor: current ? (theme) => theme.palette.mode === 'dark' ? 'rgba(0,188,212,.12)' : 'rgba(0,109,117,.09)' : undefined,
          '&:hover, &:focus-visible': { bgcolor: 'action.selected' },
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
        }}
      >
        <span className="nav-label">{label}</span>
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
        width: compact ? 60 : mobile ? 252 : 208, maxWidth: '90vw', minHeight: 0, gridColumn: 1, gridRow: 2,
        height: '100%', display: 'flex', flexDirection: 'column', overflowY: 'auto', overflowX: 'hidden',
        bgcolor: 'background.paper', borderRight: 1, borderColor: 'divider', scrollbarWidth: 'thin',
        px: 1, py: 1, gap: 0.25,
        '& .MuiButton-root': {
          textTransform: 'none', justifyContent: compact ? 'center' : 'flex-start', textAlign: 'left',
          minWidth: 0, width: '100%', minHeight: mobile ? 44 : 37, px: compact ? 0 : 1.5,
          flexShrink: 0, borderRadius: '7px', lineHeight: 1.4, fontSize: '0.855rem',
        },
        '& .MuiButton-startIcon': { ml: 0, mr: compact ? 0 : 1.4, color: 'inherit' },
        '& .MuiButton-startIcon svg': { fontSize: 18, mr: 0 },
        '& .MuiButton-endIcon': { display: compact ? 'none' : 'flex', ml: 'auto', mr: 0, opacity: 0.7 },
        '& .nav-label': { display: compact ? 'none' : 'inline' },
        '& .MuiDivider-root': { my: 0.85, mx: 0.75 },
        '& .nav-heading': {
          display: compact ? 'none' : 'block', px: 1.5, pt: 0.8, pb: 0.5,
          fontSize: '0.735rem', fontWeight: 600, color: 'text.secondary',
        },
      }}>
      {children}
    </Box>
  );
  return mobile ? (
    <Drawer open={open} onClose={onClose} anchor="left" slotProps={{ paper: { sx: { borderRadius: 0 } } }}>
      {nav}
    </Drawer>
  ) : nav;
}
