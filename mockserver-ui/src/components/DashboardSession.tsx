import { useEffect, useState } from 'react';
import Tooltip from '@mui/material/Tooltip';
import Button from '@mui/material/Button';
import Glyph from './Glyph';
import { uiText } from '../lib/dashboardLocale';
import { sessionRequest } from '../lib/dashboardSession';
import { useDashboardStore } from '../store';

export default function DashboardSession() {
  // Only the authenticated index page emitted by the session-enabled server
  // carries this marker. Never probe a workspace target or a legacy server.
  const active = Boolean(document.head.querySelector('meta[name="mockserver-session"][content="enabled"]'));
  const [leaving, setLeaving] = useState(false);
  const setError = useDashboardStore(s => s.setError);

  useEffect(() => {
    if (!active || leaving) return;
    let cancelled = false;
    let checking = false;
    async function check() {
      if (checking || cancelled) return;
      checking = true;
      try {
        const status = await sessionRequest('GET');
        if (cancelled) return;
        if (status === 401 || status === 403) {
          window.location.replace('/mockserver/login#expired');
        }
      } catch {
        // Network loss does not establish expiry. Retry on reconnect or tab focus.
      } finally {
        checking = false;
      }
    }
    const unsubscribe = useDashboardStore.subscribe((state, prev) => {
      if (state.connectionStatus !== prev.connectionStatus && state.connectionStatus === 'disconnected') {
        void check();
      }
    });
    const resume = () => { if (!document.hidden) void check(); };
    void check();
    const timer = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
      unsubscribe();
    };
  }, [active, leaving]);

  async function logout() {
    setLeaving(true);
    try {
      const status = await sessionRequest('DELETE');
      if (status === 204 || status === 401) {
        window.location.replace('/mockserver/login#signed-out');
        return;
      }
    } catch {
      // Don't imply the session was revoked if the server couldn't confirm it.
    }
    setError(uiText('Sign out failed. Check your connection and try again.', '退出失败，请检查连接后重试。'));
    setLeaving(false);
  }

  if (!active) return null;
  return (
    <Tooltip describeChild title={uiText('End this session and return to sign-in', '结束当前会话，返回登录页')}>
      <span>
        <Button color="inherit" size="small" startIcon={<Glyph name="logout" size={16} />} disabled={leaving}
          onClick={logout} sx={{ whiteSpace: 'nowrap', textTransform: 'none', '@media (max-width: 359px)': { '& .MuiButton-startIcon': { display: 'none' } } }}>
          {uiText('Sign out', '退出登录')}
        </Button>
      </span>
    </Tooltip>
  );
}
