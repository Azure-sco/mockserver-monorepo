import { describe, expect, it } from 'vitest';
import { describeRule, filterRules } from '../lib/ruleList';

const list = [
  describeRule({ key: 'one', value: { id: 'first', httpRequest: { method: 'GET', path: '/Orders' }, httpResponse: {}, priority: -2 } }),
  describeRule({ key: 'two', value: { id: 'next', httpRequest: { method: 'POST', path: '/orders' }, httpResponse: { statusCode: 403 }, times: { remainingTimes: 0 } } }),
  describeRule({ key: 'three', value: { scenarioName: 'Delivery', httpResponseTemplate: { templateType: 'MUSTACHE' } } }),
];
describe('rule list', () => {
  it('distinguishes default static responses from unknown dynamic statuses', () => {
    expect(list[0]).toMatchObject({ code: 200, priority: -2, remaining: null });
    expect(list[1]).toMatchObject({ code: 403, remaining: 0 });
    expect(list[2]).toMatchObject({ code: null, method: 'ANY', id: '' });
    expect(filterRules(list, '', '', '2')).toEqual([list[0]]);
  });
  it('intersects literal search, method and status without changing the source order', () => {
    expect(filterRules(list, ' orders ', 'POST', '4')).toEqual([list[1]]);
    expect(filterRules(list, 'orders', 'GET', '4')).toEqual([]);
    expect(filterRules(list, '[', '', '')).toEqual([]);
    expect(filterRules(list, 'FIRST', '', '')).toEqual([list[0]]);
    expect(filterRules(list, 'delivery', '', '')).toEqual([list[2]]);
    expect(filterRules(list, '', '', '')).toEqual(list);
  });
});
