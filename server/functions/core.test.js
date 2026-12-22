const test = require('node:test'), assert = require('node:assert');
const { createHandler, costOf, pickModel, usageId } = require('./core');
const { CLIENT } = require('./tools');

function fakeDb() {
    const data = {}; let q = Promise.resolve();
    const ref = (p) => ({ path: p, get: async () => ({ data: () => data[p] && structuredClone(data[p]) }) });
    return { data,
        collection: (c) => ({ doc: (d) => ref(c + '/' + d), add: async (v) => { data[c + '/' + Object.keys(data).length] = v; } }),
        runTransaction: (fn) => { const run = q.then(async () => { const w = []; const r = await fn({ get: (x) => x.get(), set: (x, v) => w.push([x.path, structuredClone(v)]) }); w.forEach(([p, v]) => { data[p] = v; }); return r; }); q = run.catch(() => {}); return run; } };
}
const sse = (events) => events.map((e) => 'event: ' + e.type + '\ndata: ' + JSON.stringify(e) + '\n\n').join('');
const GOOD = sse([
    { type: 'message_start', message: { usage: { input_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hé' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 10000 } }, { type: 'message_stop' }]);
const body = (text, cut = 7) => new ReadableStream({ start(c) { const b = new TextEncoder().encode(text); for (let i = 0; i < b.length; i += cut) c.enqueue(b.slice(i, i + cut)); c.close(); } });
function setup({ env = {}, user = { uid: 'u1', email: 'a@b.co', email_verified: true }, reply = () => new Response(body(GOOD), { status: 200 }) } = {}) {
    const s = { db: fakeDb(), t: 1e12, sent: [], deleted: [], errors: [] };
    s.handler = createHandler({ db: s.db, env, now: () => s.t, wait: async () => {}, log: { error: (...a) => s.errors.push(a) }, apiKey: () => 'sk-test',
        auth: { verifyIdToken: async (t) => { if (t !== 'ok') throw new Error('no'); return user; }, deleteUser: async (u) => s.deleted.push(u) },
        fetch: async (url, o) => { s.sent.push({ url, headers: o.headers, body: JSON.parse(o.body) }); return reply(s.sent.length, o); } });
    s.call = async (method, path, b, token = 'ok', onRes) => {
        const res = { headers: {}, code: 200, out: '', headersSent: false, on(e, f) { if (e === 'close') this.close = f; }, status(c) { this.code = c; return this; }, set(h) { Object.assign(this.headers, h); return this; },
            write(x) { this.headersSent = true; this.out += x; if (onRes) onRes(this); }, end() { this.done = true; }, send(x) { this.out += x; this.done = true; }, json(x) { this.body = x; this.done = true; } };
        await s.handler({ method, path, headers: { authorization: 'Bearer ' + token, origin: 'https://localhost' }, body: b }, res); return res;
    };
    return s;
}
const hi = { messages: [{ role: 'user', content: 'draw a circle' }], caps: CLIENT.map((t) => t.name) };

test('streams the answer and counts its cost', async () => {
    const s = setup(), r = await s.call('POST', '/chat', hi);
    assert.equal(r.code, 200); assert.match(r.out, /Hé/); assert.match(r.out, /edge_start/);
    const u = JSON.parse(/event: edge_usage\ndata: (.*)/.exec(r.out)[1]);
    const usd = (1000 * 2 + 10000 * 10) / 1e6; // Sonnet
    assert.ok(Math.abs(u.hour.percent - 100 * usd / 0.75) < 1e-6); assert.equal(u.hour.resetsAt, 1e12 + 5 * 3600e3);
    const q = s.sent[0]; assert.equal(q.body.model, 'claude-sonnet-5-6'); assert.equal(q.body.tools.length, 3 + CLIENT.length); assert.ok(!r.out.includes('sk-test'));
});
test('stops at the hourly limit and opens again after 5 hours', async () => {
    const s = setup({ env: { HOURLY_USD: '0.1' } }); await s.call('POST', '/chat', hi);
    const r = await s.call('POST', '/chat', hi); assert.equal(r.code, 429); assert.equal(r.body.error.code, 'limit'); assert.equal(r.body.error.usage.hour.percent, 100); assert.equal(s.sent.length, 1);
    s.t += 5 * 3600e3; assert.equal((await s.call('POST', '/chat', hi)).code, 200);
});
test('stops at the weekly limit even when the hourly one is empty', async () => {
    const s = setup({ env: { HOURLY_USD: '9', WEEKLY_USD: '0.15' } }); await s.call('POST', '/chat', hi); s.t += 6 * 3600e3; await s.call('POST', '/chat', hi); s.t += 6 * 3600e3;
    assert.equal((await s.call('POST', '/chat', hi)).body.error.code, 'limit'); s.t += 7 * 24 * 3600e3; assert.equal((await s.call('POST', '/chat', hi)).code, 200);
});
test('pauses everybody at the daily total', async () => {
    const s = setup({ env: { DAILY_TOTAL_USD: '0.1' } }); await s.call('POST', '/chat', hi);
    assert.equal((await s.call('POST', '/chat', hi)).body.error.code, 'paused'); s.t += 24 * 3600e3; assert.equal((await s.call('POST', '/chat', hi)).code, 200);
});
test('one message at a time: two at once cannot slip past the limit', async () => {
    const s = setup(), rs = await Promise.all([s.call('POST', '/chat', hi), s.call('POST', '/chat', hi)]);
    assert.deepEqual(rs.map((r) => r.code).sort(), [200, 409]); assert.equal((await s.call('POST', '/chat', hi)).code, 200);
});
test('needs a sign-in and a confirmed email', async () => {
    assert.equal((await setup().call('POST', '/chat', hi, 'bad')).code, 401);
    const s = setup({ user: { uid: 'u', email: 'a@b.co', email_verified: false } }); assert.equal((await s.call('POST', '/chat', hi)).body.error.code, 'verify'); assert.equal(s.sent.length, 0);
});
test('a stopped answer still counts, and frees the lock', async () => {
    const s = setup({ reply: (n, o) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(GOOD.slice(0, GOOD.indexOf('event: content_block_stop')))); o.signal.addEventListener('abort', () => c.error(new Error('aborted'))); } }), { status: 200 }) });
    await s.call('POST', '/chat', hi, 'ok', (res) => { if (/Hé/.test(res.out)) setTimeout(() => res.close(), 5); });
    const u = s.db.data['edgeUsage/' + usageId('a@b.co')]; assert.ok(u.hourUsd >= 0.002); assert.equal(u.busyUntil, 0);
});
test('a refused request costs nothing and frees the lock', async () => {
    const s = setup({ reply: () => new Response('{"error":{"message":"bad thinking block"}}', { status: 400 }) });
    const r = await s.call('POST', '/chat', hi); assert.equal(r.body.error.code, 'history'); const u = s.db.data['edgeUsage/' + usageId('a@b.co')]; assert.equal(u.hourUsd, 0); assert.equal(u.busyUntil, 0);
});
test('retries when Claude is busy, and without a container that expired', async () => {
    let s = setup({ reply: (n) => n < 3 ? new Response('{}', { status: 529 }) : new Response(body(GOOD), { status: 200 }) }); assert.equal((await s.call('POST', '/chat', hi)).code, 200); assert.equal(s.sent.length, 3);
    s = setup({ reply: (n) => n < 2 ? new Response('{"error":{"message":"container expired"}}', { status: 400 }) : new Response(body(GOOD), { status: 200 }) });
    assert.equal((await s.call('POST', '/chat', { ...hi, container: 'container_1' })).code, 200); assert.equal(s.sent[0].body.container, 'container_1'); assert.equal(s.sent[1].body.container, undefined);
});
test('the app cannot send its own system prompt, model id or tools', async () => {
    const s = setup(); await s.call('POST', '/chat', { ...hi, model: 'claude-fable-5-2', system: 'x', tools: [{ name: 'x' }], max_tokens: 1e6 });
    assert.equal(s.sent[0].body.model, 'claude-sonnet-5-6'); assert.notEqual(s.sent[0].body.system, 'x'); assert.equal(s.sent[0].body.max_tokens, 24000);
    assert.equal((await s.call('POST', '/chat', { messages: [{ role: 'system', content: 'x' }] })).code, 400);
});
test('small things', async () => {
    assert.equal(pickModel('auto', 'draw a bracket'), 'sonnet'); assert.equal(pickModel('auto', 'Estimate the cost of this frame'), 'opus'); assert.equal(pickModel('sonnet', 'research'), 'sonnet');
    assert.equal(usageId('J.Doe+x@gmail.com'), usageId('jdoe@googlemail.com')); assert.notEqual(usageId('j.doe@b.co'), usageId('jdoe@b.co'));
    assert.ok(Math.abs(costOf('opus', { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, server_tool_use: { web_search_requests: 10 } }) - (4 + 20 + 0.2 + 0.1)) < 1e-9);
    const s = setup(); assert.equal((await s.call('GET', '/usage')).body.usage.hour.percent, 0); await s.call('POST', '/delete', {}); assert.deepEqual(s.deleted, ['u1']);
    await s.call('POST', '/report', { reason: 'wrong', answer: 'x' }); assert.ok(Object.values(s.db.data).some((v) => v.reason === 'wrong'));
});
