import { useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { login } from '../lib/dashboardSession';

function Signal() {
  return (
    <svg className="signal" viewBox="0 0 640 580" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="wave" x1="0" x2="1" y1="0" y2=".4">
          <stop stopColor="#91efff" />
          <stop offset=".53" stopColor="#74b7ff" />
          <stop offset="1" stopColor="#b7a3ff" />
        </linearGradient>
        <linearGradient id="lid" x1="0" y1="0" x2="1" y2=".7">
          <stop stopColor="#c2f4ff"/><stop offset="1" stopColor="#759bff"/>
        </linearGradient>
        <g id="layer" stroke="#adf1ff" strokeWidth="1.3" strokeLinejoin="round">
          <path d="M-97 0v23q0 5 6 8l84 46q7 4 14 0l84-46q6-3 6-8V0" fill="#355bda"/>
          <path d="M0 56v23l-91-48q-6-3-6-8V0Z" fill="#557dff" stroke="none"/>
          <path d="M-91 -6l84-46q7-4 14 0l84 46q12 6 0 12L7 52q-7 4-14 0L-91 6q-12-6 0-12Z" fill="url(#lid)"/>
          <path d="M-79 24l12 7m8 4 3 2" stroke="#fff" strokeWidth="4" strokeLinecap="round"/>
        </g>
      </defs>
      <g stroke="url(#wave)">
        {Array.from({ length: 28 }, (_, i) => (
          <path key={i} strokeOpacity={0.35 + i / 45}
            d={`M -80 ${115 + 8 * i} C 110 ${85 + i * 14}, 100 ${475 - i * 9}, 320 290 S 540 ${110 + i * 15}, 720 ${160 + i * 12}`} />
        ))}
      </g>
      <path className="flow" d="M-80 218 C110 267 100 358 320 290 S540 275 720 316" stroke="#bef6ff" strokeWidth="2" />
      <g className="stack" transform="translate(320 290)">
        <use className="base" href="#layer" y="39" />
        <use href="#layer" y="-13" />
        <g className="lid">
          <use href="#layer" y="-65" />
          <g stroke="#2857d9" strokeLinecap="round" strokeLinejoin="round">
            <path className="code" d="M-23 -73l-16 9 16 9m46-18 16 9-16 9M10-82l-20 36" strokeWidth="6"/>
            <g className="shield" strokeWidth="5" transform="translate(0 -65) scale(1 .8)">
              <path d="M0-29l25 9v16Q25 18 0 29Q-25 18-25-4v-16Z" />
              <path d="M-10-2l7 8 14-16"/>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

// Paint pointer feedback outside React's render cycle. Never track input values.
function moveLight(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const { style } = event.currentTarget;
  style.setProperty('--pointer-x', event.clientX + 'px');
  style.setProperty('--pointer-y', event.clientY + 'px');
  style.setProperty('--drift-x', (event.clientX / window.innerWidth - 0.5) * 22 + 'px');
  style.setProperty('--drift-y', (event.clientY / window.innerHeight - 0.5) * 16 + 'px');
}

export default function Login() {
  const ripple = useRef<HTMLSpanElement>(null);
  const [capsLock, setCapsLock] = useState(false);

  function pulse(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || !ripple.current
      || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ring = ripple.current;
    ring.style.left = event.clientX + 'px';
    ring.style.top = event.clientY + 'px';
    ring.classList.toggle('light', (event.target as Element).closest('.art, .submit') !== null);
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
      setError(status === 401 ? '账号或密码错误，请重试。'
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
    <main onPointerMove={moveLight} onPointerDown={pulse} onPointerLeave={event => {
      const { style } = event.currentTarget;
      for (const prop of ['--drift-x', '--drift-y', '--pointer-x', '--pointer-y']) style.removeProperty(prop);
    }}>
      <span className="ripple" aria-hidden="true" ref={ripple}/>
      <section className="art">
        <div className="brand">
          <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 9l14-7 14 7-14 7Z" fill="currentColor"/>
            <path d="M2 16l14 7 14-7M2 23l14 7 14-7"/>
          </svg>
          MockServer
        </div>
        <div className="scene"><Signal /></div>
        <div className="sample" aria-hidden="true">GET /hello <span /> 200 OK</div>
      </section>
      <section className="pane">
        <form method="post" onSubmit={submit} aria-labelledby="heading" aria-busy={busy}
          onInput={() => { if (error) setError(''); }}>
          <h1 id="heading">登录控制台</h1>
          <p>{notice}</p>
          <label htmlFor="username">账号</label>
          <div className="field">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="8" r="4"/><path d="M4.5 21v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1"/>
            </svg>
            <input ref={username} id="username" autoComplete="username" autoCapitalize="none"
              spellCheck={false} required readOnly={busy} maxLength={256} placeholder="请输入账号" />
          </div>
          <label htmlFor="password">密码</label>
          <div className="field secret">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/>
            </svg>
            <input ref={password} id="password" autoComplete="current-password" required
              aria-describedby="caps"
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
            <span role="alert">{error}</span>
            <span id="caps" role="status">{capsLock && !error ? '大写锁定已开启' : ''}</span>
          </div>
          <button type="submit" className="submit" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
        </form>
      </section>
    </main>
  );
}
