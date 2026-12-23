import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogContent, DialogTitle, Drawer, IconButton,
  LinearProgress, Menu, MenuItem, Pagination, Popover, TextField, Tooltip } from '@mui/material';
import ContentCopy from '@mui/icons-material/ContentCopy';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import { useDashboardStore } from '../store';
import type { ConnectionParams } from '../hooks/useConnectionParams';
import { useWithWholeExpectation } from '../hooks/useWithWholeExpectation';
import { uiText as t } from '../lib/dashboardLocale';
import { humanizeError } from '../lib/errorMessage';
import { deleteExpectation, fetchActiveExpectations } from '../lib/expectations';
import { describeRule, filterRules, type Rule } from '../lib/ruleList';
import type { JsonListItem } from '../types';
import { duplicateValueWithoutId } from './ExpectationPanel';
import JsonViewer from './JsonViewer';
import ConfirmDialog from './ConfirmDialog';
import MethodBadge from './MethodBadge';
import Glyph from './Glyph';
import './rules.css';

const Composer = lazy(() => import('./ComposerView'));
const ExportTab = lazy(() => import('./LibraryView').then(m => ({ default: m.ExportTab })));
const Playground = lazy(() => import('./MatcherPlaygroundDialog'));
const pageSize = 10;
const reasons: Record<number, string> = {
  200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found',
  304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  409: 'Conflict', 422: 'Unprocessable Content', 429: 'Too Many Requests', 500: 'Server Error',
  502: 'Bad Gateway', 503: 'Unavailable', 504: 'Gateway Timeout',
};

function Status({ code }: { code: number | null }) {
  if (code == null) return <span>—</span>;
  return <span className="rule-status"><b style={{ color: code >= 400 ? 'var(--ms-bad)' : code >= 300 ? 'var(--ms-orange)' : 'var(--ms-ok)' }}>{code}</b> {reasons[code]}</span>;
}

type Editor = 'create' | 'edit' | 'copy';
export default function RuleWorkspace({ connectionParams }: { connectionParams: ConnectionParams }) {
  const live = useDashboardStore(s => s.activeExpectations);
  const total = useDashboardStore(s => s.activeExpectationsTotal);
  const connection = useDashboardStore(s => s.connectionStatus);
  const notify = useDashboardStore(s => s.setNotification);
  const edit = useDashboardStore(s => s.editExpectation);
  const whole = useWithWholeExpectation();
  const [editor, setEditor] = useState<Editor | null>(() => useDashboardStore.getState().pendingEditExpectation ? 'edit' : null);
  const [quick, setQuick] = useState(false);
  const [detail, setDetail] = useState<Rule | null>(null);
  const [test, setTest] = useState<Rule | null>(null);
  const [remove, setRemove] = useState<Rule | null>(null);
  const [exporting, setExporting] = useState(false);
  const [menu, setMenu] = useState<{ row: Rule; anchor: HTMLElement } | null>(null);
  const [filters, setFilters] = useState<HTMLElement | null>(null);
  const [method, setMethod] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(0);
  const [page, setPage] = useState(1);
  const [priority, setPriority] = useState<0 | 1 | -1>(0);
  const [snapshot, setSnapshot] = useState<JsonListItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const deleting = useRef(false);
  const rows = useMemo(() => (snapshot ?? live).map(describeRule), [snapshot, live]);
  const filtered = useMemo(() => filterRules(rows, query, method, status), [rows, query, method, status]);
  const fixed = filtered.filter(row => row.code != null).length;
  const matches = filtered.filter(row => group === 0 || (group === 1 ? row.code != null : row.code == null));
  if (priority) matches.sort((a, b) => priority * (a.priority - b.priority));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  const allMethods = [...new Set([...rows.map(r => r.method), method])].filter(Boolean).sort();
  const reset = () => { setGroup(0); setQuery(''); setMethod(''); setStatus(''); setPage(1); setFilters(null); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || document.querySelector('.MuiModal-root')) return;
      if (e.target instanceof Element && e.target.closest('input,textarea,[contenteditable=true]')) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); request.current?.abort(); };
  }, []);

  // The WebSocket provides a bounded live window. Load the whole collection only on demand.
  async function loadAll() {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const values = await fetchActiveExpectations(connectionParams, controller.signal);
      if (!controller.signal.aborted) {
        setSnapshot(values.map((value, i) => ({ key: String(value.id ?? i), value })));
        setPage(1);
      }
    } catch (e) {
      if (!controller.signal.aborted) notify({ severity: 'error', message: humanizeError(e).message });
    } finally {
      setBusy(false);
    }
  }

  function open(row: Rule, action: 'detail' | 'test' | 'edit' | 'copy') {
    setMenu(null);
    whole(row.item, item => {
      const full = describeRule(item);
      if (action === 'detail') return setDetail(full);
      setDetail(null);
      if (action === 'test') return setTest(full);
      setQuick(full.code != null && !full.scenario && !item.value.steps);
      edit(action === 'edit' ? item.value : duplicateValueWithoutId(item.value));
      setEditor(action);
    });
  }

  function invalidateSnapshot() {
    // A full-list request started before this write must not restore stale rows.
    request.current?.abort();
    setSnapshot(null);
  }

  async function copyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      notify({ severity: 'success', message: t('Rule ID copied', '已复制完整规则 ID') });
    } catch {
      notify({ severity: 'error', message: t('Could not copy rule ID', '复制规则 ID 失败') });
    }
  }

  async function confirmDelete() {
    if (!remove?.id || deleting.current) return;
    deleting.current = true;
    const epoch = useDashboardStore.getState().connectionEpoch;
    try {
      await deleteExpectation(connectionParams, remove.id);
      if (epoch !== useDashboardStore.getState().connectionEpoch) return;
      // A push may omit the empty collection. Reconcile a confirmed delete immediately,
      // but don't decrement twice when a newer live message has already removed it.
      useDashboardStore.setState(state => {
        const activeExpectations = state.activeExpectations.filter(item => item.value.id !== remove.id);
        if (activeExpectations.length === state.activeExpectations.length) return state;
        return {
          activeExpectations,
          activeExpectationsTotal: Math.max(activeExpectations.length, state.activeExpectationsTotal - 1),
        };
      });
      invalidateSnapshot();
      notify({ severity: 'success', message: t('Rule deleted', '规则已删除') });
    } catch (e) {
      if (epoch === useDashboardStore.getState().connectionEpoch) notify({ severity: 'error', message: humanizeError(e).message });
    } finally { deleting.current = false; }
  }

  const newRule = <Button variant="contained" data-testid="new-rule" startIcon={<Glyph name="add" />}
    onClick={() => { setQuick(true); setEditor('create'); }}>{t('New rule', '新建规则')}</Button>;
  return (
    <div className="rules">
      <div className="rule-heading">
        <h1>{t('Mocks', 'Mock 规则')}</h1>
        <Button variant="outlined" onClick={() => setExporting(true)} startIcon={<Glyph name="download" size={16} />}>{t('Export', '导出')}</Button>
        {newRule}
      </div>
      <div className="rule-tools">
        <div className="rule-segments">
          {[t('All', '全部'), t('Static', '固定响应'), t('Other actions', '其他动作')].map((label, i) =>
            <button key={label} aria-pressed={group === i} onClick={() => { setGroup(i); setPage(1); }}>
              {label}<span>{[filtered.length, fixed, filtered.length - fixed][i]}</span>
            </button>)}
        </div>
        <label className="rule-search">
          <Glyph name="search" size={16} />
          <input type="search" ref={search} aria-label={t('Search rules', '搜索规则')} placeholder={t('Search path, method or ID', '搜索路径、请求方法或 ID')}
            value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} />
          {!query && <kbd>/</kbd>}
        </label>
        <Button variant="outlined" aria-expanded={Boolean(filters)} onClick={e => setFilters(e.currentTarget)} startIcon={<Glyph name="filter" size={16} />}>
          {t('Filter', '筛选')}{(method || status) && ' · ' + [method, status && status + 'xx'].filter(Boolean).join(' ')}
        </Button>
        <Popover open={Boolean(filters)} anchorEl={filters} onClose={() => setFilters(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
          <Box sx={{ display: 'grid', gap: 2, p: 2.5, width: 245 }}>
            <TextField select label={t('Method', '请求方法')} value={method} onChange={e => { setMethod(e.target.value); setPage(1); }}>
              <MenuItem value="">{t('Any', '不限')}</MenuItem>
              {allMethods.map(m => <MenuItem key={m} value={m}>{m}</MenuItem>)}
            </TextField>
            <TextField select label={t('Status code', '响应状态码')} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
              <MenuItem value="">{t('Any', '不限')}</MenuItem>
              {['1','2','3','4','5'].map(s => <MenuItem key={s} value={s}>{s}xx</MenuItem>)}
            </TextField>
            <Button onClick={() => { setMethod(''); setStatus(''); setPage(1); setFilters(null); }}>{t('Clear filters', '清除筛选')}</Button>
          </Box>
        </Popover>
      </div>
      {(total > live.length || snapshot) && <Alert severity="info" sx={{ mb: 1 }}
        action={<Button size="small" disabled={busy} onClick={snapshot ? invalidateSnapshot : loadAll}>
          {snapshot ? t('Back to live', '返回实时列表') : t('Load all', '加载全部')}</Button>}>
        {snapshot ? t('Full snapshot · not live', '当前为全量快照，不会实时更新') :
          t(`Showing ${live.length} of ${total} live rules`, `当前只显示实时推送的 ${live.length} 条，共 ${total} 条。加载全部后可跨页搜索。`)}
      </Alert>}
      {(busy || connection === 'connecting') && <LinearProgress />}
      <div className="rule-table">
        <table>
          <thead><tr>
            <th scope="col">{t('Request / Rule ID', '请求接口 / 规则 ID')}</th>
            <th scope="col">{t('Action', '处理动作')}</th>
            <th scope="col">{t('Response', '响应')}</th>
            <th scope="col">{t('Remaining', '剩余次数')}</th>
            <th scope="col" aria-sort={priority === 1 ? 'ascending' : priority === -1 ? 'descending' : 'none'}>
              <button onClick={() => { setPriority(priority === 0 ? -1 : priority === -1 ? 1 : 0); setPage(1); }}>{t('Priority', '优先级')} {priority === 0 ? '⇅' : priority === 1 ? '↑' : '↓'}</button>
            </th>
            <th scope="col" aria-label={t('Actions', '操作')} />
          </tr></thead>
          <tbody>{matches.slice(start, start + pageSize).map(row =>
            <tr key={row.item.key} onClick={() => open(row, 'detail')}>
              <td><button className="rule-link" title={row.method + ' ' + row.route}>
                <MethodBadge method={row.method} /><strong>{row.route}</strong>
              </button>
                <small>{row.id ? (
                  <Tooltip title={row.id} describeChild>
                    <button type="button" className="rule-id" aria-label={t('Copy rule ID ', '复制规则 ID ') + row.id}
                      onClick={e => { e.stopPropagation(); void copyId(row.id); }}>
                      {row.id.slice(0, 8)}<ContentCopy sx={{ fontSize: 12 }} />
                    </button>
                  </Tooltip>
                ) : '—'}</small>
              </td>
              <td><span className="rule-action">{row.action}</span>{row.scenario && <small title={row.scenario}>{row.scenario}</small>}</td>
              <td><Status code={row.code} /></td>
              <td>{row.remaining ?? t('Unlimited', '不限')}</td>
              <td>{row.priority}</td>
              <td><Tooltip title={t('Rule actions', '规则操作')}><IconButton aria-label={t('Actions for ', '操作 ') + row.method + ' ' + row.route}
                onClick={e => { e.stopPropagation(); setMenu({ row, anchor: e.currentTarget }); }}><MoreHoriz fontSize="small" /></IconButton></Tooltip></td>
            </tr>)}</tbody>
        </table>
        {!matches.length && <div className="rule-empty" role="status">
          <Glyph name={rows.length ? 'search' : 'composer'} size={32} />
          <b>{rows.length ? t('No matching rules', '没有符合条件的规则') : connection !== 'connected'
            ? t('Waiting for connection', '等待连接到服务器') : t('No active rules', '还没有生效的规则')}</b>
          {rows.length ? <Button onClick={reset}>{t('Reset search', '重置搜索与筛选')}</Button> :
            <span>{t('Choose New rule to match a request and return a response.', '点击右上角「新建规则」，设置请求路径和要返回的内容。')}</span>}
        </div>}
      </div>
      <div className="rule-footer">
        <span>{t(`${matches.length} rules`, `共 ${matches.length} 条规则`)}</span>
        <Pagination count={pages} page={current} onChange={(_, n) => setPage(n)} shape="rounded" size="small" />
      </div>
      <Menu open={!!menu} anchorEl={menu?.anchor} onClose={() => setMenu(null)}>
        {menu && [
          <MenuItem key="view" onClick={() => open(menu.row, 'detail')}>{t('View details', '查看详情')}</MenuItem>,
          <MenuItem key="edit" disabled={!menu.row.id} onClick={() => open(menu.row, 'edit')}>{t('Edit', '编辑规则')}</MenuItem>,
          <MenuItem key="copy" onClick={() => open(menu.row, 'copy')}>{t('Duplicate', '复制为新规则')}</MenuItem>,
          <MenuItem key="test" onClick={() => open(menu.row, 'test')}>{t('Test matcher', '匹配预览')}</MenuItem>,
          <MenuItem key="delete" disabled={!menu.row.id} sx={{ color: 'error.main' }} onClick={() => { setRemove(menu.row); setMenu(null); }}>{t('Delete', '删除规则')}</MenuItem>,
        ]}
      </Menu>
      <ConfirmDialog open={!!remove} title={t('Delete this rule?', '删除这条规则？')}
        message={remove ? [remove.method, remove.route, '·', remove.id].join(' ') : ''}
        confirmLabel={t('Delete', '确认删除')} onClose={() => setRemove(null)} onConfirm={() => void confirmDelete()} />
      <Drawer anchor="right" open={!!detail || !!editor} onClose={(_, reason) => {
        if (editor && reason === 'backdropClick') return;
        setDetail(null); setEditor(null);
      }} slotProps={{ paper: { className: 'rule-sheet', role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'rule-title' } }}>
        <div className="rule-heading">
          <h2 id="rule-title">{detail ? t('Rule details', '规则详情') : editor === 'copy' ? t('Duplicate rule', '复制为新规则')
            : editor === 'edit' ? t('Edit rule', '编辑规则') : t('New rule', '新建规则')}</h2>
          <IconButton aria-label={t('Close', '关闭')} onClick={() => { setDetail(null); setEditor(null); }}><Glyph name="close" /></IconButton>
        </div>
        {detail && <>
          <div className="rule-detail">
            <div><MethodBadge method={detail.method} /> <strong>{detail.route}</strong></div>
            <p>{detail.action}{' · '}<Status code={detail.code} /></p>
            <div className="rule-json"><JsonViewer data={detail.item.value} collapsed={3} /></div>
          </div>
          <Box sx={{ display: 'flex', borderTop: 1, borderColor: 'divider', p: 2.5, gap: 1 }}>
            <Button onClick={() => open(detail, 'test')}>{t('Test matcher', '匹配预览')}</Button>
            <Button sx={{ ml: 'auto' }} variant="outlined" onClick={() => open(detail, 'copy')}>{t('Duplicate', '复制为新规则')}</Button>
            <Button variant="contained" disabled={!detail.id} onClick={() => open(detail, 'edit')}>{t('Edit', '编辑规则')}</Button>
          </Box>
        </>}
        {editor && <Suspense fallback={<LinearProgress />}>
          <Composer connectionParams={connectionParams} startQuick={quick} onRegistered={invalidateSnapshot} onReturn={() => setEditor(null)} />
        </Suspense>}
      </Drawer>
      <Dialog open={exporting} onClose={() => setExporting(false)} fullWidth maxWidth="md">
        <DialogTitle className="rule-heading">{t('Export', '导出')}<IconButton aria-label={t('Close', '关闭')} onClick={() => setExporting(false)}><Glyph name="close" /></IconButton></DialogTitle>
        <DialogContent><Suspense fallback={<LinearProgress />}>
          <ExportTab connectionParams={connectionParams} rules />
        </Suspense></DialogContent>
      </Dialog>
      {test && <Suspense fallback={<LinearProgress />}><Playground open onClose={() => setTest(null)}
        initialExpectation={JSON.stringify(test.item.value, null, 2)} /></Suspense>}
    </div>
  );
}
