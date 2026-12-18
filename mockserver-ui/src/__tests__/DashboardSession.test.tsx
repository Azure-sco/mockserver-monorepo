// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://admin.localhost:1080/mockserver/dashboard/"}
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DashboardSession from '../components/DashboardSession';
import Login from '../login/Login';
import { login } from '../lib/dashboardSession';
import { useDashboardStore } from '../store';

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.querySelector('meta[name="mockserver-session"]')?.remove();
});

describe('Control plane sessions', () => {
  it('submits one same-origin UTF-8 Basic request without a URL credential or redirect', async () => {
    const fetchSession = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal('fetch', fetchSession);
    const secret = crypto.randomUUID();
    expect(await login('用户', secret)).toBe(204);
    expect(fetchSession).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSession.mock.calls[0]!;
    expect(url).toBe('/mockserver/session');
    expect(init).toMatchObject({
      method: 'POST', mode: 'same-origin', cache: 'no-store', redirect: 'error', credentials: 'same-origin',
    });
    expect(init.headers['X-MockServer-Session']).toBe('1');
    expect(init.headers.Authorization === 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode('用户:' + secret)))).toBe(true);
    expect(JSON.stringify([localStorage, sessionStorage]).includes(secret)).toBe(false);
  });

  it('shares the dashboard preference without changing the password field or making a request', () => {
    const probe = vi.fn();
    vi.stubGlobal('fetch', probe);
    const store = useDashboardStore.getState();
    store.setThemeMode('light');
    try {
      render(<Login />);
      const password = screen.getByLabelText('密码');
      expect(password).toHaveAttribute('autocomplete', 'current-password');
      expect(screen.getByLabelText('账号')).toHaveAttribute('autocomplete', 'username');
      const value = crypto.randomUUID();
      fireEvent.input(password, { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: '切换到深色模式' }));
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(localStorage.getItem('mockserver-theme')).toBe('dark');
      expect(password).toHaveValue(value);
      expect(JSON.stringify(localStorage).includes(value)).toBe(false);
      expect(probe).not.toHaveBeenCalled();
    } finally {
      store.setThemeMode('dark');
      localStorage.removeItem('mockserver-theme');
    }
  });

  it('still switches the login theme when the browser blocks storage', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new Error('unavailable'); },
      setItem() { throw new Error('unavailable'); },
    });
    render(<Login />);
    fireEvent.click(screen.getByRole('button', { name: '切换到浅色模式' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: '切换到深色模式' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('clears and remasks the password after an authentication error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401 }));
    render(<Login />);
    const input = screen.getByLabelText('密码');
    fireEvent.change(screen.getByLabelText('账号'), { target: { value: 'admin' } });
    fireEvent.change(input, { target: { value: crypto.randomUUID() } });
    fireEvent.click(screen.getByLabelText('显示密码'));
    expect(input).toHaveAttribute('type', 'text');
    fireEvent.submit(screen.getByRole('form'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('账号或密码错误'));
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveFocus();
    fireEvent.input(input, { target: { value: crypto.randomUUID() } });
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });

  it('shows a keyboard Caps Lock hint only while password input is active', () => {
    render(<Login />);
    const input = screen.getByLabelText('密码');
    input.focus();
    fireEvent.keyDown(input, { key: 'A', modifierCapsLock: true });
    expect(screen.getByRole('status')).toHaveTextContent('大写锁定');
    fireEvent.blur(input);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('does not probe the session endpoint on a legacy dashboard', () => {
    const probe = vi.fn();
    vi.stubGlobal('fetch', probe);
    render(<DashboardSession />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(probe).not.toHaveBeenCalled();
  });

  it('checks on load and socket loss, and reports a failed logout without leaving the page', async () => {
    const marker = document.createElement('meta');
    marker.name = 'mockserver-session';
    marker.content = 'enabled';
    document.head.append(marker);
    const calls = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal('fetch', calls);
    useDashboardStore.setState({ connectionStatus: 'connected', error: null });
    render(<DashboardSession />);
    await waitFor(() => expect(calls).toHaveBeenCalledTimes(1));
    useDashboardStore.setState({ connectionStatus: 'disconnected' });
    await waitFor(() => expect(calls).toHaveBeenCalledTimes(2));
    calls.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(useDashboardStore.getState().error).toMatch(/Sign out failed|退出失败/));
    expect(calls).toHaveBeenCalledWith('/mockserver/session', expect.objectContaining({
      method: 'DELETE', headers: { 'X-MockServer-Session': '1' },
    }));
  });
});
