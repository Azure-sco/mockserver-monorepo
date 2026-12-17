import { useRef, useState, type FormEvent } from 'react';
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
      <g className="stack" transform="translate(320 290)">
        <use href="#layer" y="39" />
        <use href="#layer" y="-13" />
        <use href="#layer" y="-65" />
        <path d="M-23 -73l-16 9 16 9m46-18 16 9-16 9M10-82l-20 36"
          stroke="#2857d9" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
    </svg>
  );
}

export default function Login() {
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
    <main>
      <section className="art">
        <div className="brand">
          <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 9l14-7 14 7-14 7Z" fill="currentColor"/>
            <path d="M2 16l14 7 14-7M2 23l14 7 14-7"/>
          </svg>
          MockServer
        </div>
        <Signal />
        <div className="sample" aria-hidden="true">GET /hello <span /> 200 OK</div>
      </section>
      <section className="pane">
        <form method="post" onSubmit={submit} aria-labelledby="heading">
          <h1 id="heading">登录控制台</h1>
          <p>{notice}</p>
          <label htmlFor="username">账号</label>
          <input ref={username} id="username" autoComplete="username" autoCapitalize="none"
            spellCheck={false} required readOnly={busy} maxLength={256} placeholder="请输入账号" />
          <label htmlFor="password">密码</label>
          <div className="secret">
            <input ref={password} id="password" autoComplete="current-password" required
              type={visible ? 'text' : 'password'} readOnly={busy} maxLength={1024} placeholder="请输入密码" />
            <button type="button" aria-label={visible ? '隐藏密码' : '显示密码'}
              className="toggle" onClick={() => setVisible(!visible)} disabled={busy}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M2 12Q12-3 22 12Q12 27 2 12Z" />
                <circle cx="12" cy="12" r="3.3" />
                {visible && <path d="M3 3l18 18" />}
              </svg>
            </button>
          </div>
          <div role="alert">{error}</div>
          <button type="submit" className="submit" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
        </form>
      </section>
    </main>
  );
}
