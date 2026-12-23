// Run only on the disposable, loopback-only server described in the setup guide.
// The random test user's password comes from stdin. Never print credentials or request bodies.
'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const https = require('node:https');
const fs = require('node:fs');
const ui = require('node:module').createRequire(require('node:path').resolve(__dirname, '../../mockserver-ui/package.json'));
const { chromium } = ui('playwright');

const admin = new URL(process.env.MS_ADMIN_ORIGIN);
const data = new URL(process.env.MS_DATA_ORIGIN);
const tryItOrigin = admin.origin;
const ttl = Number(process.env.MS_TTL);
assert.equal(admin.protocol, 'https:');
assert.equal(admin.hostname, 'localhost');
assert.equal(data.origin, 'http://' + admin.host);
assert(Number(admin.port) > 1024 && admin.port !== '1080');
assert(Number.isInteger(ttl) && ttl > 0 && ttl <= 180);
const dashboard = '/mockserver/dashboard/';
const login = '/mockserver/login';
const session = '/mockserver/session';
const socketPath = '/_mockserver_ui_websocket';
const read = '/mockserver/retrieve?type=ACTIVE_EXPECTATIONS';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let step = 'initialisation';

// Use raw TLS on loopback to observe rejection codes without browser CORS filtering.
function probe(path, method, headers = {}) {
    return new Promise((resolve, reject) => {
        const req = https.request({
            hostname: '127.0.0.1', port: admin.port, servername: admin.hostname, rejectUnauthorized: false,
            path, method, headers: { Host: admin.host, ...headers }, agent: false,
            signal: AbortSignal.timeout(6000)
        }, res => {
            res.resume();
            resolve({ status: res.statusCode, challenge: Boolean(res.headers['www-authenticate']) });
        });
        req.on('error', reject);
        req.end();
    });
}

async function api(page, endpoint, body, status = 200) {
    const result = await page.evaluate(async ({ endpoint, body }) => {
        const response = await fetch('/mockserver/' + endpoint, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(6000)
        });
        return { status: response.status, body: await response.text() };
    }, { endpoint, body });
    assert.equal(result.status, status, endpoint + ' returned ' + result.status);
    return result.body;
}

async function business(page) {
    const id = randomUUID();
    const path = '/session-regression/' + id;
    const register = async (code, conditions = {}) => api(page, 'expectation', {
        id, httpRequest: { method: 'GET', path, ...conditions },
        httpResponse: { statusCode: code, body: 'matched' }
    }, 201);
    const rules = async () => JSON.parse(await api(page, 'retrieve?type=ACTIVE_EXPECTATIONS', { path }));
    const call = async (headers, query, expected) => {
        const response = await fetch(data.origin + path + query, {
            headers, redirect: 'error', signal: AbortSignal.timeout(5000)
        });
        assert.equal(response.status, expected);
        assert(!response.headers.has('www-authenticate'));
        const body = await response.text();
        if (expected !== 404) assert.equal(body, 'matched');
    };
    const fake = () => randomUUID().replaceAll('-', '');
    const basic = 'Basic ' + Buffer.from('third-party:' + fake()).toString('base64');
    const bearer = 'Bearer ' + fake();
    const common = { Token: fake(), 'X-API-Key': fake(), 'X-Signature': fake() };
    const signature = fake();
    const query = '?signature=' + signature;

    step = 'unconstrained rule and original data-plane headers';
    await register(200);
    assert.equal((await rules())[0].id, id);
    await call({}, '', 200);
    const [sameOrigin, status] = await Promise.all([
        page.waitForResponse(res => res.url() === admin.origin + path),
        page.evaluate(async route => (await fetch(route)).status, path)
    ]);
    assert.equal(status, 200);
    assert(!(await sameOrigin.request().allHeaders()).cookie, 'Browser leaked a management cookie');
    assert.equal((await probe(path, 'GET', { Authorization: basic, ...common })).status, 200);
    const variants = [{ Authorization: basic }, { Authorization: bearer }, common];
    for (const headers of variants) await call(headers, query, 200);

    // The history is asynchronous. Compare in memory without echoing its contents on failure.
    let records = [];
    for (let attempt = 0; attempt < 20; attempt++) {
        records = JSON.parse(await api(page, 'retrieve?type=REQUESTS', { path }));
        if (records.length >= 6) break;
        await sleep(60);
    }
    assert(!JSON.stringify(records).includes('__Secure-MockServerSession'), 'Session in business history');
    for (const headers of variants) {
        assert(records.some(record => {
            const seen = new Headers(record.headers);
            return Object.entries(headers).every(([key, value]) => seen.get(key) === value)
                && record.queryStringParameters?.signature?.[0] === signature;
        }), 'Missing original data-plane headers or signature');
    }
    console.log('PASS unrestricted rule, anonymous, Basic, Bearer, Token, API key, signatures and captured originals');

    step = 'update rule and check exact header/query matches and mismatches';
    for (const Authorization of [basic, bearer]) {
        const headers = { Authorization, ...common };
        await register(202, {
            headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, [v]])),
            queryStringParameters: { signature: [signature] }
        });
        assert.equal((await rules()).length, 1);
        await call(headers, query, 202);
        for (const key of Object.keys(headers)) await call({ ...headers, [key]: fake() }, query, 404);
        await call(headers, '?signature=wrong', 404);
        await call({}, '', 404);
    }
    await api(page, 'clear?type=expectations', { id });
    assert.equal((await rules()).length, 0);
    await call({ Authorization: bearer, ...common }, query, 404);
    console.log('PASS rule CRUD, exact matching, per-parameter mismatches, missing values and deletion');
}

async function ruleList(page) {
    step = 'rule list, search and drawer CRUD';
    const path = '/ui-list/' + randomUUID();
    const copy = path + '-copy';
    const search = page.getByRole('searchbox', { name: /^(Search rules|搜索规则)$/ });
    const row = route => page.getByText(route, { exact: true }).first();
    const pathField = page.getByTestId('quick-mock-path');
    const save = async code => {
        step = 'rule list save ' + code;
        await page.getByTestId('quick-mock-status-code').fill(String(code));
        await page.getByTestId('quick-mock-submit').click();
        await page.getByTestId('register-success').waitFor();
        await page.getByRole('button', { name: /^(Back to rules|返回规则列表)$/ }).click();
        step = 'rule list closing drawer ' + code;
        await page.locator('.rule-sheet').waitFor({ state: 'hidden' });
    };
    const check = async (route, status) => {
        const res = await fetch(data.origin + route, { signal: AbortSignal.timeout(5000), redirect: 'error' });
        assert.equal(res.status, status);
    };
    await page.getByRole('button', { name: /^(Mocks view|Mock 规则页面)$/ }).click();
    await page.getByTestId('new-rule').click();
    await pathField.fill(path);
    await save(201);
    await check(path, 201);
    await search.fill(path);
    step = 'rule list open detail';
    await row(path).click();
    await page.getByRole('button', { name: /^(Edit|编辑规则)$/ }).click();
    assert.equal(await pathField.inputValue(), path);
    await save(202);
    await check(path, 202);
    await row(path).click();
    await page.getByRole('button', { name: /^(Duplicate|复制为新规则)$/ }).click();
    await pathField.fill(copy);
    await save(203);
    await check(copy, 203);
    await check(path, 202);
    for (const route of [copy, path]) {
        step = 'rule list delete ' + (route === copy ? 'copy' : 'original');
        await page.getByRole('button', { name: new RegExp('^(Actions for|操作) GET ' + route + '$') }).click();
        await page.getByRole('menuitem', { name: /^(Delete|删除规则)$/ }).click();
        await page.getByRole('button', { name: /^(Delete|确认删除)$/ }).click();
        await row(route).waitFor({ state: 'hidden' });
        await check(route, 404);
    }
    await search.clear();
    console.log('PASS rule list, search, details, create, update, duplicate and delete on the business origin');
}

async function tryIt(page) {
    step = 'Try It default target on the authenticated dashboard';
    const id = randomUUID();
    const path = '/try-it/' + id;
    const bearer = 'Bearer ' + randomUUID();
    await api(page, 'expectation', {
        id, httpRequest: { method: 'GET', path, headers: { Authorization: [bearer] } },
        httpResponse: { statusCode: 202, body: 'try-it-matched' }
    }, 201);
    await page.getByRole('button', { name: /^(Mocks view|Mock 规则页面)$/ }).click();
    await page.getByTestId('new-rule').click();
    await page.getByTestId('quick-mock-path').fill(path);
    await page.getByRole('button', { name: /^(Advanced|高级模式)$/ }).click();
    await page.getByRole('button', { name: /^(Try It|试发 HTTP 请求…)$/ }).click();
    const widget = page.getByTestId('live-response-widget');
    assert.equal(await widget.getByRole('textbox', { name: /Target base URL|目标基础 URL/ }).inputValue(), tryItOrigin);
    await widget.getByRole('textbox', { name: /Live request headers|试发请求头/ }).fill('Authorization: ' + bearer);

    step = 'Try It browser request and session isolation';
    const [response] = await Promise.all([
        page.waitForResponse(res => res.url() === tryItOrigin + path && res.request().method() === 'GET'),
        widget.getByRole('button', { name: /^(Send request|发送请求)$/ }).click()
    ]);
    assert.equal(response.status(), 202);
    const sent = await response.request().allHeaders();
    assert(sent.authorization === bearer && !sent.cookie && !sent['x-mockserver-session'],
        'Expected only the synthetic business credentials');
    await widget.getByTestId('try-it-result').getByText('try-it-matched', { exact: true }).waitFor();
    const rejected = await probe(read, 'PUT', { Authorization: bearer });
    assert.equal(rejected.status, 401, 'Business credentials must not grant management access');
    await api(page, 'clear?type=expectations', { id });
    step = 'Try It redirect protection';
    const redirectTarget = admin.origin + '/redirect-target/' + id;
    let followed = false;
    const observe = request => { if (request.url() === redirectTarget) followed = true; };
    page.on('request', observe);
    await api(page, 'expectation', {
        id, httpRequest: { method: 'GET', path },
        httpResponse: { statusCode: 307, headers: { Location: [redirectTarget] } }
    }, 201);
    await widget.getByRole('button', { name: /^(Send request|发送请求)$/ }).click();
    await widget.getByTestId('try-it-failure').filter({ hasText: /Redirect stopped|已停止跳转/ }).waitFor();
    assert(!followed, 'Business headers must never be forwarded on redirect');
    page.off('request', observe);
    await page.locator('.rule-sheet').getByRole('button', { name: /^(Close|关闭)$/ }).first().click();
    await api(page, 'clear?type=expectations', { id });
    console.log('PASS Try It business origin, session isolation, management denial and blocked redirect');
}

// The independent socket survives dashboard navigation. Only the server can close it on revocation.
async function testSocket(witness, expected) {
    const opened = await witness.evaluate(path => new Promise((resolve, reject) => {
        const ws = new WebSocket('wss://' + location.host + path);
        window.observedSocket = ws;
        const timer = setTimeout(() => reject(Error('Socket handshake timeout')), 5000);
        ws.onopen = () => { clearTimeout(timer); ws.send('{}'); resolve(true); };
        ws.onclose = () => { clearTimeout(timer); resolve(false); };
    }), socketPath);
    assert.equal(opened, expected, 'WSS expected ' + expected + ' actual ' + opened);
}

async function main() {
    const password = fs.readFileSync(0, 'utf8').trimEnd();
    assert(password.length > 0);
    const browser = await chromium.launch({
        channel: process.env.MS_BROWSER || 'msedge', headless: true,
        args: ['--disable-background-networking', '--no-proxy-server',
            '--host-resolver-rules=MAP ' + admin.hostname + ' 127.0.0.1']
    });
    try {
        const context = await browser.newContext({
            ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 }, serviceWorkers: 'block'
        });
        await context.route('**/*', route => new URL(route.request().url()).origin === admin.origin
            ? route.continue() : route.abort());
        const witness = await context.newPage();
        await witness.goto(admin.origin + login);
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        let challenged = false;
        page.on('response', response => {
            if (response.headers()['www-authenticate']) challenged = true;
        });
        const loginUrl = url => url.pathname === login;
        const submit = async value => {
            await page.locator('#username').fill('browser-test');
            await page.locator('#password').fill(value);
            await page.locator('button[type=submit]').click();
        };
        const connect = async action => {
            await Promise.all([
                page.waitForEvent('websocket', ws => ws.url() === 'wss://' + admin.host + socketPath)
                    .then(socket => socket.waitForEvent('framereceived', { timeout: 8000 })),
                action()
            ]);
            await page.waitForURL(url => url.pathname === dashboard);
            assert.equal((await probe(read, 'PUT')).status, 401);
            assert.equal(await page.evaluate(async endpoint => (await fetch(endpoint)).status, session), 204);
        };
        step = 'health checks and anonymous reads, writes and WSS';
        const status = await fetch(data.origin + '/mockserver/status', { method: 'PUT', redirect: 'error' });
        assert.equal(status.status, 200);
        assert.equal((await probe('/mockserver/ready', 'GET')).status, 200);
        for (const [path, method] of [[read, 'PUT'], ['/mockserver/expectation', 'PUT'], [session, 'GET']]) {
            assert.deepEqual(await probe(path, method), { status: 401, challenge: false });
        }
        assert.equal((await probe(dashboard + 'index.html', 'GET')).status, 303);
        assert.equal((await probe(dashboard + 'assets/private.js', 'GET')).status, 401);
        const credentials = {Authorization: 'Basic ' + Buffer.from('browser-test:' + password).toString('base64')};
        assert.equal((await probe(read, 'PUT', credentials)).status, 200);
        assert.equal((await probe(session, 'POST', {
            Origin: admin.origin, 'X-MockServer-Session': '1',
            Authorization: 'Basic ' + Buffer.from('blocked-test:' + password).toString('base64')
        })).status, 403);
        assert.equal((await probe(session, 'POST', {...credentials, Origin: admin.origin})).status, 403);
        assert.equal((await probe(session, 'POST', {...credentials, 'X-MockServer-Session': '1'})).status, 403);
        assert.equal((await fetch(data.origin + read, {method: 'PUT'})).status, 401);
        await testSocket(witness, false);
        await page.goto(admin.origin + dashboard);
        await page.waitForURL(loginUrl);
        await page.locator('#username').waitFor();
        if (process.env.MS_SCREENSHOT) {
            await page.screenshot({ path: process.env.MS_SCREENSHOT, animations: 'disabled' });
        }
        console.log('PASS health, anonymous dashboard redirect, API and WSS denial, no Basic challenge');

        step = 'login interaction and reduced motion';
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.mouse.click(210, 345);
        assert(await page.locator('.ripple').evaluate(ring =>
            ring.style.left === '210px' && ring.style.top === '345px' && ring.getAnimations().length === 1));
        await page.locator('#username').focus();
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.lid')).transform !== 'none');
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.shield')).opacity === '1');
        await page.locator('.toggle').click();
        assert.equal(await page.locator('#password').getAttribute('type'), 'text');
        await page.locator('.toggle').click();
        assert.equal(await page.locator('#password').getAttribute('type'), 'password');
        await page.waitForFunction(() => !document.querySelector('.ripple').getAnimations().length);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.mouse.click(320, 400);
        assert.equal(await page.locator('.ripple').evaluate(el => el.getAnimations().length), 0);
        await page.setViewportSize({ width: 390, height: 844 });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (process.env.MS_SCREENSHOT) {
            await page.screenshot({ path: process.env.MS_SCREENSHOT + '.mobile.png' });
        }
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        console.log('PASS pointer feedback, keyboard focus, password visibility, reduced motion and mobile width');

        const checkTheme = async mode => {
            await page.locator('head script[type=module][blocking~=render]').waitFor({ state: 'attached' });
            assert.equal(await page.locator('html').getAttribute('data-theme'), mode);
            assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), mode);
        };
        await checkTheme('dark');
        await page.getByRole('button', { name: '切换到浅色模式' }).click();
        await checkTheme('light');
        await page.reload();
        await checkTheme('light');
        step = 'wrong password';
        await submit(randomUUID());
        await page.getByRole('alert').filter({ hasText: /密码错误|不正确|Invalid|incorrect/i }).waitFor();
        await testSocket(witness, false);
        assert(await page.locator('#password').evaluate(input => document.activeElement === input && !input.value));
        step = 'login and refresh';
        await connect(() => submit(password));
        await checkTheme('light');
        await connect(() => page.reload());
        await checkTheme('light');
        await page.getByRole('button', { name: /切换到深色模式|Switch to dark mode/ }).click();
        await checkTheme('dark');
        const cookies = (await context.cookies(admin.origin + session)).filter(c => c.httpOnly && c.secure && c.sameSite === 'Strict');
        assert.equal(cookies.length, 1);
        assert.equal(cookies[0].path, '/mockserver');
        const scopedPaths = async () => (await context.cookies()).filter(c => c.name === cookies[0].name)
            .map(c => c.path).sort();
        assert.deepEqual(await scopedPaths(), ['/_mockserver_callback_websocket', socketPath, '/mockserver']);
        const cookie = cookies[0].name + '=' + cookies[0].value;
        const headers = { Cookie: cookie, Origin: admin.origin, 'X-MockServer-Session': '1' };
        step = 'CSRF protection with a real cookie';
        assert.equal((await probe(session, 'GET', headers)).status, 204);
        assert([401, 403].includes((await probe(read, 'PUT', { Cookie: cookie })).status));
        for (const [path, method] of [[session, 'DELETE'], [read, 'PUT']]) {
            const result = await probe(path, method, { ...headers, Origin: 'https://untrusted.invalid' });
            assert([401, 403].includes(result.status), 'Cross-origin access accepted');
        }
        console.log('PASS wrong password, login, dashboard WSS, refresh, secure cookie and CSRF denial');
        await business(page);
        step = 'reserved paths, same-origin document isolation and session integrity';
        const route = '/html-' + randomUUID();
        const id = randomUUID();
        await api(page, 'expectation', {
            id, httpRequest: { path: route }, httpResponse: {
                statusCode: 200, headers: { 'Content-Type': ['text/html'],
                    'Set-Cookie': [cookies[0].name + '=invalid; Secure; Path=/mockserver', 'business=ok; Path=' + route] },
                body: '<script>document.title="active"</script>'
            }
        }, 201);
        const doc = await context.newPage();
        const response = await doc.goto(admin.origin + route);
        assert.equal(response.status(), 200);
        assert.match(response.headers()['content-security-policy'], /sandbox/);
        assert.notEqual(await doc.title(), 'active');
        assert((await context.cookies(admin.origin + route)).some(c => c.name === 'business'));
        await doc.close();
        assert.equal((await probe(route, 'GET', { 'Sec-Fetch-Dest': 'serviceworker' })).status, 403);
        assert.equal(await page.evaluate(async path => (await fetch(path)).status, session), 204);
        await api(page, 'clear?type=expectations', { id });
        for (const path of ['/mockserver/not-a-route', '/_mockserver_ui_websocket/child']) {
            await api(page, 'expectation', { id, httpRequest: { path }, httpResponse: { statusCode: 201 } }, 201);
            assert.equal(await page.evaluate(async route => (await fetch(route)).status, path), 404);
            await api(page, 'clear?type=expectations', { id });
        }
        console.log('PASS shared host, isolated HTML, business cookies and reserved routes');
        await ruleList(page);
        await tryIt(page);
        step = 'create rule for restart check';
        await api(page, 'expectation', {
            httpRequest: { method: 'GET', path: '/persistence-probe' },
            httpResponse: { statusCode: 200, body: 'restored' }
        }, 201);

        step = 'logout, live socket closure and replay of revoked cookie';
        await testSocket(witness, true);
        await page.getByRole('button', { name: /退出登录|Sign out/i }).click();
        await page.waitForURL(loginUrl);
        await page.locator('#username').waitFor();
        await checkTheme('dark');
        console.log('PASS shared login and dashboard theme across reload, login, switch and logout');
        assert.deepEqual(await scopedPaths(), []);
        await witness.waitForFunction(() => window.observedSocket.readyState === WebSocket.CLOSED, null, { timeout: 4000 });
        assert.equal((await probe(session, 'GET', headers)).status, 401, 'old cookie still alive');
        await testSocket(witness, false);
        console.log('PASS logout invalidates an independent WSS connection and revoked cookie');

        step = 'session expiry and server-side WSS closure';
        await connect(() => submit(password));
        const current = (await context.cookies(admin.origin + session)).find(c => c.name === cookies[0].name);
        assert(current && current.value !== cookies[0].value, 'Session ID did not rotate');
        step = 'native session audit and credential redaction';
        const audit = await page.evaluate(async () => (await fetch('/mockserver/audit')).text());
        for (const secret of [password, credentials.Authorization.slice(6), current.value, cookies[0].value]) {
            assert(!audit.includes(secret), 'Audit must not include credentials');
        }
        const entries = JSON.parse(audit).filter(entry => entry.path === session && entry.principalSource === 'verified-basic');
        for (const [method, principal, outcome] of [['POST', 'blocked-test', 'FORBIDDEN'],
            ['POST', 'browser-test', 'AUTHORIZED'], ['DELETE', 'browser-test', 'AUTHORIZED']]) {
            assert(entries.some(e => e.method === method && e.principal === principal && e.outcome === outcome));
        }
        console.log('PASS native login, logout and authorization denial audit without credentials');
        step = 'session expiry and server-side WSS closure';
        await testSocket(witness, true);
        await witness.waitForFunction(() => window.observedSocket.readyState === WebSocket.CLOSED,
            null, { timeout: ttl * 1000 + 4000 });
        await page.waitForURL(loginUrl, { timeout: 35000 });
        await page.locator('#username').waitFor();
        await checkTheme('dark');
        assert.equal(await page.evaluate(async path => (await fetch(path)).status, session), 401);
        assert.equal((await probe(session, 'GET', {
            ...headers, Cookie: current.name + '=' + current.value
        })).status, 401);
        await testSocket(witness, false);
        assert(!challenged, 'Browser received a native login challenge');
        console.log('PASS session expiry, socket closure, sign-in redirect and rejected reconnect');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    // Playwright's default call log may include the value passed to fill().
    console.error('FAIL', step, error.name, error.message.split('\n')[0].slice(0, 140));
    process.exitCode = 1;
});
