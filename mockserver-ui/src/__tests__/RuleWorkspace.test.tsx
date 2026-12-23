import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Button, ThemeProvider } from '@mui/material';
import RuleWorkspace from '../components/RuleWorkspace';
import { useDashboardStore } from '../store';
import { buildTheme } from '../theme';

const params = { host: 'localhost', port: '1080', secure: true };
const id = '10f6ce5a-09ce-464b-845c-544137dfc311';
const rule = (path: string) => ({
  key: id, value: { id, httpRequest: { method: 'GET', path }, httpResponse: { statusCode: 200 } },
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('RuleWorkspace', () => {
  beforeEach(() => {
    useDashboardStore.setState({
      activeExpectations: [rule('/orders')], activeExpectationsTotal: 2,
      pendingEditExpectation: null, connectionStatus: 'connected', notification: null,
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.endsWith('/expectation') ? new Response(null, { status: 201 }) : Response.json([rule('/orders').value])));
    render(<ThemeProvider theme={buildTheme('light')}><RuleWorkspace connectionParams={params} /></ThemeProvider>);
  });

  async function editSnapshot() {
    fireEvent.click(screen.getByText('Load all'));
    await screen.findByText('Back to live');
    fireEvent.click(screen.getByText('/orders'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const field = await screen.findByTestId('quick-mock-path', {}, { timeout: 10000 });
    await waitFor(() => expect(field).toHaveValue('/orders'));
    fireEvent.change(field, { target: { value: '/orders-v2' } });
  }

  it.each(['close', 'Escape', 'return'])('discards a saved snapshot before leaving via %s', async exit => {
    await editSnapshot();
    fireEvent.click(screen.getByTestId('quick-mock-submit'));
    await screen.findByTestId('register-success');
    act(() => useDashboardStore.setState({ activeExpectations: [rule('/orders-v2')] }));
    const dialog = screen.getByRole('dialog');
    if (exit === 'Escape') fireEvent.keyDown(dialog, { key: 'Escape' });
    else if (exit === 'close') fireEvent.click(within(dialog.querySelector<HTMLElement>('.rule-heading')!).getByRole('button', { name: 'Close' }));
    else fireEvent.click(within(dialog).getByRole('button', { name: 'Back to rules' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('table')).toHaveTextContent('/orders-v2');
    expect(screen.queryByText('Back to live')).toBeNull();
  });

  it('keeps a snapshot when the edit is cancelled', async () => {
    await editSnapshot();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Back to live')).toBeInTheDocument();
  });

  it('keeps a snapshot after a failed save', async () => {
    await editSnapshot();
    vi.mocked(fetch).mockResolvedValueOnce(new Response('Unavailable', { status: 503 }));
    fireEvent.click(screen.getByTestId('quick-mock-submit'));
    await waitFor(() => expect(screen.getByTestId('quick-mock-submit')).toBeEnabled());
    expect(screen.queryByTestId('register-success')).toBeNull();
    expect(screen.getByText('Back to live')).toBeInTheDocument();
  });

  it('ignores a full-list response that arrives after a successful save', async () => {
    let resolveLoad!: (response: Response) => void;
    vi.mocked(fetch).mockReturnValueOnce(new Promise<Response>(resolve => { resolveLoad = resolve; }));
    fireEvent.click(screen.getByText('Load all'));
    fireEvent.click(screen.getByText('New rule'));
    const field = await screen.findByTestId('quick-mock-path');
    fireEvent.change(field, { target: { value: '/created' } });
    fireEvent.click(screen.getByTestId('quick-mock-submit'));
    await screen.findByTestId('register-success');
    await act(async () => { resolveLoad(Response.json([rule('/old-snapshot').value])); });
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('Back to live')).toBeNull();
    expect(screen.getByText('Load all')).toBeEnabled();
  });

  it('copies the full ID without opening the drawer', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const button = screen.getByRole('button', { name: 'Copy rule ID ' + id });
    expect(button.textContent).toBe(id.slice(0, 8));
    fireEvent.click(button);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(id));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

it.each(['light', 'dark'] as const)('distinguishes disabled primary buttons in %s mode', mode => {
  render(<ThemeProvider theme={buildTheme(mode)}>
    <Button variant="contained">Ready</Button>
    <Button variant="contained" disabled>Unavailable</Button>
  </ThemeProvider>);
  const normal = getComputedStyle(screen.getByText('Ready'));
  const disabled = getComputedStyle(screen.getByText('Unavailable'));
  expect(disabled.backgroundColor).not.toBe(normal.backgroundColor);
  expect(disabled.color).not.toBe(normal.color);
  expect(disabled.boxShadow).toBe('none');
});
