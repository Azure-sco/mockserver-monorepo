import { useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { login } from '../lib/dashboardSession';
import BrandMark from '../components/BrandMark';
import { getInitialTheme, saveTheme } from '../lib/appearance';
import Signal from './Signal';

// Paint pointer feedback outside React's render cycle. Never track input values.
function moveScene(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const { style } = event.currentTarget;
  style.setProperty('--drift-x', (event.clientX / window.innerWidth - 0.5) * 22 + 'px');
  style.setProperty('--drift-y', (event.clientY / window.innerHeight - 0.5) * 16 + 'px');
}

const invalidLogin = '账号或密码错误，请重试。';

export default function Login() {
  const [mode, setMode] = useState(getInitialTheme);
  const dark = mode === 'dark';
  const switchLabel = dark ? '切换到浅色模式' : '切换到深色模式';
  function toggleTheme() {
    const next = dark ? 'light' : 'dark';
    saveTheme(next);
    setMode(next);
  }

  const ripple = useRef<HTMLSpanElement>(null);
  const [capsLock, setCapsLock] = useState(false);

  function pulse(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || !ripple.current
      || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ring = ripple.current;
    ring.style.left = event.clientX + 'px';
    ring.style.top = event.clientY + 'px';
    ring.classList.toggle('light', (event.target as Element).closest('.masthead, .submit') !== null);
    ring.getAnimations?.().forEach(animation => animation.cancel());
    ring.animate?.([
      { opacity: 0.75, transform: 'scale(.15)' },
      { opacity: 0, transform: 'scale(1)' },
    ], { duration: 460, easing: 'cubic-bezier(.15,.65,.3,1)' });
  }

  const username = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const invalidCredentials = error === invalidLogin;
  const notice = window.location.hash === '#expired' ? '登录已过期，请重新登录。'
    : window.location.hash === '#signed-out' ? '你已安全退出。' : '使用管理账号访问 MockServer。';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !username.current || !password.current) return;
    const name = username.current.value.trim();
    if (!name || name.includes(':')) {
      setError('请输入有效的账号，不能包含冒号。');
      username.current.focus();
      return;
    }
    setError('');
    setBusy(true);
    setVisible(false);
    try {
      const status = await login(name, password.current.value);
      if (status === 204) {
        const view = /^#\/[a-z0-9-]+$/i.test(window.location.hash) ? window.location.hash : '';
        window.location.replace('/mockserver/dashboard/' + view);
        return;
      }
      if (status === 401) password.current?.focus();
      setError(status === 401 ? invalidLogin
        : status === 403 ? '无法访问控制台，请联系管理员。'
        : status === 429 ? '尝试次数过多，请稍后重试。'
        : '登录服务暂不可用，请稍后重试。');
    } catch {
      setError('无法连接到登录服务，请检查网络后重试。');
    } finally {
      if (password.current) password.current.value = '';
      setBusy(false);
    }
  }

  return (
    <main onPointerMove={moveScene} onPointerDown={pulse} onPointerLeave={event => {
      const { style } = event.currentTarget;
      for (const prop of ['--drift-x', '--drift-y']) style.removeProperty(prop);
    }}>
      <span className="ripple" aria-hidden="true" ref={ripple}/>
      <header className="masthead">
        <span className="brand"><BrandMark />MockServer</span>
        <button className="theme" type="button" aria-label={switchLabel} title={switchLabel} onClick={toggleTheme}>
          <svg key={mode} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
            {dark ? <>
              <circle cx="12" cy="12" r="5"/>
              <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.2 2.2m11.6 11.6L20 20M4 20l2.2-2.2M17.8 6.2 20 4"
                stroke="currentColor" strokeWidth="2"/>
            </> : <path d="M20.6 13.2A9 9 0 0 1 10.8 3.4a9 9 0 1 0 9.8 9.8Z"/>}
          </svg>
        </button>
      </header>
      <div className="workspace">
        <div className="scene"><Signal /></div>
        <form method="post" onSubmit={submit} aria-labelledby="heading" aria-busy={busy} data-error={invalidCredentials}
          onInput={() => { if (error) setError(''); }}>
          <h1 id="heading">登录控制台</h1>
          <p>{notice}</p>
          <label htmlFor="username">账号</label>
          <div className="field">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="8" r="4"/><path d="M4.5 21v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1"/>
            </svg>
            <input ref={username} id="username" name="username" autoComplete="username" autoCapitalize="none"
              spellCheck={false} required readOnly={busy} maxLength={256} placeholder="请输入账号" />
          </div>
          <label htmlFor="password">密码</label>
          <div className="field secret">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/>
            </svg>
            <input ref={password} id="password" name="password" autoComplete="current-password" required
              aria-describedby="caps feedback" aria-invalid={invalidCredentials || undefined}
              onKeyDown={event => setCapsLock(event.getModifierState('CapsLock'))}
              onKeyUp={event => setCapsLock(event.getModifierState('CapsLock'))}
              onBlur={() => setCapsLock(false)}
              type={visible ? 'text' : 'password'} readOnly={busy} maxLength={1024} placeholder="请输入密码" />
            <button type="button" aria-label={visible ? '隐藏密码' : '显示密码'}
              className="toggle" aria-controls="password" onMouseDown={event => event.preventDefault()}
              onClick={() => setVisible(!visible)} disabled={busy}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M2 12Q12-3 22 12Q12 27 2 12Z" />
                <circle cx="12" cy="12" r="3.3" />
                {visible && <path d="M3 3l18 18" />}
              </svg>
            </button>
          </div>
          <div className="feedback">
            <span id="feedback" role="alert">{error}</span>
            <span id="caps" role="status">{capsLock && !error ? '大写锁定已开启' : ''}</span>
          </div>
          <button type="submit" className="submit" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
        </form>
      </div>
    </main>
  );
}
