import type { JsonListItem } from '../types';
import { uiText as t } from './dashboardLocale';

export function describeRule(item: JsonListItem) {
  const v = item.value;
  const request = v.httpRequest as Record<string, unknown> | undefined;
  const response = v.httpResponse as Record<string, unknown> | undefined;
  const times = v.times as { remainingTimes?: number; unlimited?: boolean } | undefined;
  const id = typeof v.id === 'string' ? v.id : '';
  const method = typeof request?.method === 'string' && request.method ? request.method : request?.dnsName ? 'DNS' : 'ANY';
  const path = request?.path ?? request?.dnsName;
  const route = typeof path === 'string' ? path : path ? JSON.stringify(path) : t('Any path', '任意路径');
  const code = response ? (typeof response.statusCode === 'number' ? response.statusCode : 200) : null;
  const remaining = times?.unlimited || times?.remainingTimes == null ? null : times.remainingTimes;
  const priority = typeof v.priority === 'number' ? v.priority : 0;
  const scenario = typeof v.scenarioName === 'string' ? v.scenarioName : '';
  const action = response ? t('Static response', '固定响应')
    : v.httpResponseTemplate ? t('Template', '响应模板')
    : v.httpResponses ? t('Sequential', '顺序响应')
    : v.httpError ? t('Error', '故障注入')
    : v.httpSseResponse ? 'SSE'
    : v.httpWebSocketResponse ? 'WebSocket'
    : v.binaryResponse ? t('Binary', '二进制响应')
    : v.httpResponseClassCallback || v.httpResponseObjectCallback ? t('Callback', '回调')
    : Object.keys(v).some(k => k.startsWith('httpForward') || k === 'httpOverrideForwardedRequest') ? t('Forward', '转发')
    : v.steps ? t('Steps', '多步动作') : t('Other', '其他');
  return { item, id, method, route, code, remaining, priority, scenario, action };
}

export type Rule = ReturnType<typeof describeRule>;

export function filterRules(rows: Rule[], query: string, method: string, status: string) {
  const term = query.trim().toLowerCase();
  return rows.filter(row =>
    (!method || row.method === method) &&
    (!status || (row.code != null && String(row.code).startsWith(status))) &&
    (!term || [row.method, row.route, row.id, row.scenario, row.action, row.code].join(' ').toLowerCase().includes(term)));
}
