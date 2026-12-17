// Only a fresh Java process on a random loopback port is used. Never touch the deployed server.
'use strict';
const { spawn, spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { randomBytes } = require('node:crypto');
const { createServer } = require('node:net');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

async function run() {
    if (!process.argv[2]) throw Error('Pass the assembled standalone JAR as the only argument');
    const jar = resolve(process.argv[2]);
    const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
    const free = createServer().listen(0, '127.0.0.1');
    await once(free, 'listening');
    const port = free.address().port;
    await new Promise(resolve => free.close(resolve));
    const origin = 'https://admin.localhost:' + port;
    const data = 'http://127.0.0.1:' + port;
    const root = mkdtempSync(join(tmpdir(), 'mock-dashboard-test-'));
    const password = randomBytes(30).toString('hex');
    const ttl = 20;
    let server;
    try {
        const setup = spawnSync(java, ['-cp', jar, join(__dirname, 'DashboardSetup.java'), root, 'browser-test', '--local-cert'],
            { cwd: root, input: password + '\n', stdio: ['pipe', 'ignore', 'inherit'] });
        if (setup.status !== 0) throw Error('Test user setup failed');
        const users = join(root, 'users.txt');
        const hash = readFileSync(users, 'utf8').trim().split(':')[1];
        writeFileSync(users, 'browser-test:' + hash + ':operators\nblocked-test:' + hash + '\n');
        const properties = {
            localBoundIP: '127.0.0.1', attemptToProxyIfNoMatchingExpectation: false,
            controlPlaneBasicAuthenticationRequired: true,
            controlPlaneBasicAuthenticationUsersFile: users, controlPlaneAuditEnabled: true,
            controlPlaneAuthorizationEnabled: true, controlPlaneScopeMapping: 'operators=admin',
            dashboardSessionOrigin: origin, dashboardSessionSeconds: ttl,
            controlPlaneCorsAllowOrigin: origin, dashboardAnalyticsEnabled: false,
            privateKeyPath: join(root, 'tls.key'), x509CertificatePath: join(root, 'tls.crt'),
            certificateAuthorityCertificate: join(root, 'tls.crt')
        };
        server = spawn(java, ['-Xmx384m', ...Object.entries(properties).map(([k,v]) => '-Dmockserver.' + k + '=' + v),
            '-jar', jar, 'run', '-p', String(port), '--log-level', 'INFO'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
        for (const stream of [server.stdout, server.stderr]) stream.on('data', d => {
            const errors = d.toString().match(/[\w.]+(?:Exception|Error)(?=[:\s])/g);
            if (errors) console.error([...new Set(errors)].join(' '));
        });
        for (let i = 0; ; i++) {
            if (server.exitCode !== null || i > 150) throw Error('Test instance failed readiness');
            const ready = await fetch(data + '/mockserver/ready', {signal: AbortSignal.timeout(1500)}).catch(() => null);
            if (ready?.ok) break;
            await delay(200);
        }
        const check = spawn(process.execPath, [join(__dirname, 'dashboard-session-check.cjs')], {
            stdio: ['pipe','inherit','inherit'],
            env: {...process.env, MS_ADMIN_ORIGIN: origin, MS_DATA_ORIGIN: data, MS_TTL: String(ttl)}
        });
        check.stdin.end(password + '\n');
        const [code] = await once(check, 'exit');
        if (code !== 0) throw Error('Login regression failed');
    } finally {
        if (server && server.exitCode === null) {
            const stopped = once(server, 'exit');
            server.kill();
            await stopped;
        }
        rmSync(root, { recursive: true, force: true });
    }
}
run().catch(e => { console.error(e.message); process.exitCode = 1; });
