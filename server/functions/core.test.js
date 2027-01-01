const test = require('node:test'), assert = require('node:assert');
const { createHandler, costOf, pickModel, usageId } = require('./core');
const { CLIENT } = require('./tools');

function fakeDb() {
    const data = {}; let q = Promise.resolve();
    const ref = (p) => ({ path: p, id: p.split('/')[1], get: async () => ({ data: () => data[p] && structuredClone(data[p]) }), set: async (v) => { data[p] = structuredClone(v); }, delete: async () => { delete data[p]; } });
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
function setup({ plan = true, key = 'sk_test_1', stripe, env = {}, user = { uid: 'u1', email: 'a@b.co', email_verified: true }, reply = () => new Response(body(GOOD), { status: 200 }) } = {}) {
    const s = { db: fakeDb(), t: 1e12, sent: [], deleted: [], errors: [] };
    if (plan) s.db.data['edgePlans/u1'] = { customer: 'cus_1', live: /_live_/.test(key), status: 'active', until: 9e15 };
    s.handler = createHandler({ stripeKey: () => key, hookSecret: () => 'whsec_x', db: s.db, env, now: () => s.t, wait: async () => {}, log: { error: (...a) => s.errors.push(a) }, apiKey: () => 'sk-test',
        auth: { verifyIdToken: async (t) => { if (t !== 'ok') throw new Error('no'); return user; }, deleteUser: async (u) => s.deleted.push(u) },
        fetch: async (url, o) => { if (url.startsWith('https://api.stripe.com/')) return stripe(url, o); s.sent.push({ url, headers: o.headers, body: JSON.parse(o.body) }); return reply(s.sent.length, o); } });
    s.call = async (method, path, b, token = 'ok', onRes, extra = {}) => {
        const res = { headers: {}, code: 200, out: '', headersSent: false, on(e, f) { if (e === 'close') this.close = f; }, status(c) { this.code = c; return this; }, set(h) { Object.assign(this.headers, h); return this; },
            write(x) { this.headersSent = true; this.out += x; if (onRes) onRes(this); }, end() { this.done = true; }, send(x) { this.out += x; this.done = true; }, json(x) { this.body = x; this.done = true; } };
        await s.handler({ method, path, headers: { authorization: 'Bearer ' + token, origin: 'https://localhost', ...extra.headers }, body: b, rawBody: extra.raw }, res); return res;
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
    const s = setup({ user: { uid: 'u1', email: 'a@b.co', email_verified: false } }); assert.equal((await s.call('POST', '/chat', hi)).body.error.code, 'verify'); assert.equal(s.sent.length, 0);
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
    const s = setup(); assert.equal((await s.call('GET', '/usage')).body.usage.hour.percent, 0); await s.call('POST', '/report', { reason: 'wrong', answer: 'x' }); assert.ok(Object.values(s.db.data).some((v) => v.reason === 'wrong'));
});

// ---------- Xuan CAD Pro ----------
const crypto = require('crypto');
function fakeStripe({ live = false } = {}) {
    const st = { customers: {}, subs: [], sessions: [], calls: [], n: 0 };
    st.fetch = async (url, o) => {
        const u = new URL(url), p = u.pathname.slice(3), f = Object.fromEntries(new URLSearchParams(o.body || u.search)); st.calls.push(o.method + ' ' + p);
        const ok = (d) => new Response(JSON.stringify(d)), no = (code, param) => new Response(JSON.stringify({ error: { code, param, message: code } }), { status: 400 });
        if (f.customer && !st.customers[f.customer]) return no('resource_missing', 'customer');
        if (o.method === 'POST' && p === '/customers') { const id = 'cus_' + ++st.n; st.customers[id] = f; return ok({ id }); }
        if (p === '/subscriptions') return ok({ data: st.subs.filter((s) => s.customer === f.customer) });
        if (o.method === 'DELETE') { st.subs.find((s) => p.endsWith(s.id)).status = 'canceled'; return ok({}); }
        if (p === '/prices') return ok({ data: [{ id: 'price_' + f['lookup_keys[0]'] }] });
        if (o.method === 'GET' && /^\/subscriptions\/./.test(p)) return ok(st.subs.find((s) => p.endsWith(s.id)));
        if (p === '/checkout/sessions' && o.method === 'GET') return ok({ data: st.sessions.filter((s) => s.customer === f.customer && s.status === f.status) });
        if (p === '/checkout/sessions') { const s = { id: 'cs_' + ++st.n, url: 'https://checkout.stripe.com/' + st.n, status: 'open', livemode: live, ...f, metadata: Object.fromEntries(Object.keys(f).filter((k) => /^metadata\[/.test(k)).map((k) => [k.slice(9, -1), f[k]])) }; st.sessions.push(s); return ok(s); }
        if (/expire$/.test(p)) { st.sessions.filter((s) => p.includes('/' + s.id + '/')).forEach((s) => { s.status = 'expired'; }); return ok({}); }
        if (p === '/billing_portal/configurations') return ok({ data: [{ id: 'bpc_cad', is_default: false, metadata: { app: 'cad' } }, { id: 'bpc_1', is_default: false }] });
        if (p === '/billing_portal/sessions') { st.portal = f; return f.configuration === (/open-earth/.test(f.return_url) ? 'bpc_1' : 'bpc_cad') && ok({ url: 'https://billing.stripe.com/p' + (f['flow_data[type]'] || '') }); }
        throw new Error(url);
    };
    st.pay = (s, until, status = 'active') => { s.status = 'complete'; const x = { id: 'sub_' + ++st.n, customer: s.customer, status, livemode: live, cancel_at_period_end: false, metadata: { uid: s.client_reference_id }, items: { data: [{ id: 'si_1', price: { lookup_key: String(s['line_items[0][price]']).slice(6) }, current_period_end: until / 1000 }] } }; st.subs.push(x); return x; };
    return st;
}
const event = (s, type, object, { secret = 'whsec_x', live = false, at = s.t } = {}) => { const raw = Buffer.from(JSON.stringify({ type, livemode: live, data: { object } })), t = Math.floor(at / 1000);
    return s.call('POST', '/stripe', null, '', null, { raw, headers: { 'stripe-signature': 't=' + t + ',v1=' + crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex') } }); };
const MONTH = 30 * 24 * 3600e3;

test('without Pro there is no Xuan AI, and Claude is never called', async () => {
    const s = setup({ plan: false }), r = await s.call('POST', '/chat', hi); assert.equal(r.code, 402); assert.equal(r.body.error.code, 'pro'); assert.equal(s.sent.length, 0);
});
test('buy, use, cancel at the end of the month', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch });
    const url = (await s.call('POST', '/subscribe')).body.url; assert.match(url, /checkout/);
    assert.equal((await s.call('POST', '/subscribe')).body.url, url, 'a second tab gets the same checkout');
    assert.equal(st.sessions.length, 1); assert.equal(st.sessions[0].success_url, 'https://localhost/xuan-cad.html?pro=done');
    assert.equal((await s.call('POST', '/chat', hi)).code, 402);
    const sub = st.pay(st.sessions[0], s.t + MONTH); assert.equal((await event(s, 'checkout.session.completed', st.sessions[0])).code, 200);
    assert.equal((await s.call('POST', '/chat', hi)).code, 200);
    assert.equal((await s.call('POST', '/subscribe')).body.error.code, 'already');
    assert.match((await s.call('POST', '/portal')).body.url, /billing/);
    sub.cancel_at_period_end = true; await event(s, 'customer.subscription.updated', sub);
    let pl = (await s.call('GET', '/usage')).body.plan; assert.deepEqual([pl.pro, pl.ending, pl.until], [true, true, s.t + MONTH]);
    s.t += MONTH; sub.status = 'canceled'; await event(s, 'customer.subscription.deleted', sub); assert.equal((await s.call('POST', '/chat', hi)).code, 402);
    assert.match((await s.call('POST', '/subscribe')).body.url, /checkout/, 'can come back');
});
test('a missed message from Stripe is healed when the person returns', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch }); await s.call('POST', '/subscribe'); st.pay(st.sessions[0], s.t + MONTH);
    assert.equal((await s.call('POST', '/sync')).body.plan.pro, true);
});
test('a failed renewal stops Xuan AI and leads to the card page, not a second plan', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch }); await s.call('POST', '/subscribe'); const sub = st.pay(st.sessions[0], s.t + MONTH); await s.call('POST', '/sync');
    sub.status = 'past_due'; await event(s, 'customer.subscription.updated', sub); assert.match((await s.call('POST', '/chat', hi)).body.error.message, /did not go through/); assert.match((await s.call('POST', '/subscribe')).body.url, /billing/);
});
test('forged, old and wrong-mode messages do nothing', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch }); await s.call('POST', '/subscribe'); const sub = st.pay(st.sessions[0], s.t + MONTH), n = st.calls.length;
    assert.equal((await event(s, 'customer.subscription.updated', sub, { secret: 'x' })).code, 400); assert.equal((await event(s, 'customer.subscription.updated', sub, { at: s.t - 600e3 })).code, 400);
    assert.equal((await event(s, 'customer.subscription.updated', sub, { live: true })).code, 200); assert.equal(st.calls.length, n);
});
test('test cards: only on your own computer, and worthless once live', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch });
    assert.equal((await s.call('POST', '/subscribe', null, 'ok', null, { headers: { origin: 'https://sozin-x.com' } })).body.error.code, 'soon');
    const l = setup({ key: 'sk_live_1' }); l.db.data['edgePlans/u1'].live = false; assert.equal((await l.call('POST', '/chat', hi)).code, 402);
});
test('deleting the account cancels the subscription first, or does not delete', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch }); await s.call('POST', '/subscribe'); const sub = st.pay(st.sessions[0], s.t + MONTH); await s.call('POST', '/sync');
    await s.call('POST', '/delete', {}); assert.equal(sub.status, 'canceled'); assert.deepEqual(s.deleted, ['u1']);
    const b = setup({ stripe: async () => { throw new Error('down'); } }); assert.equal((await b.call('POST', '/delete', {})).code, 503); assert.deepEqual(b.deleted, []);
});
test('a customer removed in the Stripe dashboard can buy again', async () => {
    const st = fakeStripe(), s = setup({ stripe: st.fetch }); assert.match((await s.call('POST', '/subscribe')).body.url, /checkout/);
});
test('Pro key: made for Pro only, opens Xuan AI and nothing else', async () => {
    const s = setup(), as = (k) => ({ headers: { authorization: 'Key ' + k } });
    const { key } = (await s.call('POST', '/key', {})).body; assert.match(key, /^XUAN(-[0-9A-HJKMNP-TV-Z]{5}){5}$/);
    assert.equal((await s.call('POST', '/key', {})).body.key, key); // the same key every time
    assert.equal((await s.call('GET', '/usage', null, '', null, as(key))).body.plan.pro, true);
    assert.equal((await s.call('GET', '/usage', null, '', null, as(' ' + key.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o') + ' '))).code, 200);
    assert.equal((await s.call('POST', '/chat', hi, '', null, as(key))).code, 200);
    const u = (await s.call('GET', '/usage')).body.usage; assert.ok(u.hour.percent > 0); // counted on the same account
    for (const p of ['/delete', '/portal', '/subscribe', '/key']) assert.equal((await s.call('POST', p, {}, '', null, as(key))).code, 401);
    for (const k of ['', 'XUAN-1', key.slice(0, -1) + (key.endsWith('2') ? '3' : '2'), '../edgePlans/u1']) assert.equal((await s.call('GET', '/usage', null, '', null, as(k || 'x'))).body.error.code, 'key');
    s.db.data['edgePlans/u1'].until = 1; // the plan ran out: the key is known, but Xuan AI is closed
    assert.equal((await s.call('GET', '/usage', null, '', null, as(key))).body.plan.pro, false); assert.equal((await s.call('POST', '/chat', hi, '', null, as(key))).code, 402);
    assert.equal((await s.call('POST', '/key', {})).code, 402);
    assert.equal((await setup({ plan: false }).call('POST', '/key', {})).code, 402);
});
test('Pro key: a new key switches the old one off, and deleting the account ends it', async () => {
    const s = setup({ stripe: async () => new Response('{"data":[]}') }), use = (k) => s.call('GET', '/usage', null, '', null, { headers: { authorization: 'Key ' + k } });
    const a = (await s.call('POST', '/key', {})).body.key, b = (await s.call('POST', '/key', { fresh: true })).body.key;
    assert.notEqual(a, b); assert.equal((await use(a)).code, 401); assert.equal((await use(b)).code, 200);
    assert.equal((await s.call('POST', '/delete', {})).code, 200); assert.equal((await use(b)).code, 401);
    assert.ok(!Object.keys(s.db.data).some((k) => /edgeKeys|edgeAccounts/.test(k)));
});

// ---------- Sozin-X Login ----------
test('a Sozin-X login buys Pro, gets a key and uses Xuan AI, without an email', async () => {
    const id = '11111111-2222-4333-8444-555555555555', tok = 'a'.repeat(64), st = fakeStripe(); let mode = 'ok';
    const s = setup({ plan: false }), inner = createHandler({ stripeKey: () => 'sk_test_1', hookSecret: () => 'whsec_x', db: s.db, env: {}, now: () => s.t, wait: async () => {}, log: { error() {} }, apiKey: () => 'x', auth: { verifyIdToken: async () => { throw new Error('no'); }, deleteUser: async () => { throw new Error('not a Firebase account'); } },
        fetch: async (url, o) => {
            if (url.startsWith('https://api.stripe.com/')) return st.fetch(url, o);
            if (url.endsWith('/me')) { assert.equal(o.method, 'POST'); if (mode === 'down') throw new Error('down'); return mode === 'ok' && o.headers.authorization === 'Bearer ' + tok ? new Response(JSON.stringify({ account: { id, name: 'Daryle', pic: 0 } })) : new Response('{}', { status: 401 }); }
            return new Response(body(GOOD), { status: 200 });
        } });
    s.handler = inner;
    assert.equal((await s.call('POST', '/key', {}, tok)).code, 402);
    assert.match((await s.call('POST', '/subscribe', {}, tok)).body.url, /checkout/);
    const c = Object.values(st.customers)[0]; assert.equal(c.email, undefined); assert.equal(c.name, 'Daryle'); assert.equal(c['metadata[uid]'], 'sozin-' + id);
    const sub = st.pay(st.sessions[0], s.t + MONTH); assert.equal((await s.call('POST', '/sync', {}, tok)).body.plan.pro, true);
    const { key } = (await s.call('POST', '/key', {}, tok)).body, as = { headers: { authorization: 'Key ' + key } };
    assert.equal((await s.call('POST', '/chat', hi, '', null, as)).code, 200);
    assert.ok((await s.call('GET', '/usage', null, tok)).body.usage.hour.percent > 0); // the key and the login share one count
    assert.equal((await s.call('GET', '/usage', null, 'b'.repeat(64))).body.error.code, 'session');
    mode = 'down'; assert.equal((await s.call('GET', '/usage', null, tok)).code, 503); mode = 'ok';
    assert.equal((await s.call('POST', '/delete', {}, tok)).code, 200); assert.equal(sub.status, 'canceled'); assert.equal((await s.call('GET', '/usage', null, '', null, as)).code, 401);
});

test('Open Earth gets its own instructions and tools, Xuan CAD keeps its own', async () => {
    const EARTH = require('./earth'), caps = CLIENT.concat(EARTH.CLIENT).map((t) => t.name), s = setup(); s.db.data['earthPlans/u1'] = s.db.data['edgePlans/u1'];
    const r = await s.call('POST', '/chat', { ...hi, caps, app: 'earth' }); assert.match(r.out, /"app":"earth"/);
    const q = s.sent[0].body; assert.match(q.system[0].text, /^You are the AI in Open Earth/); assert.deepEqual(q.tools.slice(3).map((t) => t.name), EARTH.CLIENT.map((t) => t.name));
    await s.call('POST', '/chat', { ...hi, caps, app: 'other' });
    const c = s.sent[1].body; assert.match(c.system[0].text, /^You are Xuan AI/); assert.deepEqual(c.tools.slice(3).map((t) => t.name), CLIENT.map((t) => t.name));
    assert.deepEqual((await s.call('GET', '/usage')).body.apps, ['cad', 'earth']);
});
test('the Open Earth context does not decide which model answers', async () => {
    const s = setup(); s.db.data['earthPlans/u1'] = s.db.data['edgePlans/u1'];
    const ask = (t) => s.call('POST', '/chat', { app: 'earth', messages: [{ role: 'user', content: [{ type: 'text', text: '<open_earth_context>{"note":"price analysis"}</open_earth_context>' }, { type: 'text', text: t }] }] });
    await ask('build a red barn'); assert.equal(s.sent[0].body.model, 'claude-sonnet-5-6');
    await ask('estimate the cost of a red barn'); assert.equal(s.sent[1].body.model, 'claude-opus-5-6');
});

test('Open Earth Pro and Xuan CAD Pro are bought, used and cancelled apart from each other', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch }), E = { app: 'earth' };
    await s.call('POST', '/subscribe', {}); await s.call('POST', '/subscribe', E); const [cad, earth] = st.sessions;
    assert.notEqual(cad.customer, earth.customer); assert.match(cad.success_url, /xuan-cad\.html/); assert.match(earth.success_url, /open-earth\.html/);
    const sub = st.pay(earth, s.t + MONTH); await event(s, 'customer.subscription.created', sub);
    assert.equal((await s.call('POST', '/sync', E)).body.plan.pro, true); assert.equal((await s.call('POST', '/sync', {})).body.plan.pro, false, 'Xuan CAD stays closed');
    assert.equal((await s.call('POST', '/key', {})).code, 402); const { key } = (await s.call('POST', '/key', E)).body; assert.match(key, /^EARTH(-[0-9A-HJKMNP-TV-Z]{5}){5}$/);
    const as = { headers: { authorization: 'Key ' + key } }, chat = { ...hi, ...E };
    const r = await s.call('POST', '/chat', chat, '', null, as); assert.equal(r.code, 200); assert.match(s.sent[0].body.system[0].text, /^You are the AI in Open Earth/);
    assert.ok(Object.keys(s.db.data).some((k) => /^earthUsage/.test(k)) && !Object.keys(s.db.data).some((k) => /^edgeUsage/.test(k)), 'its own usage');
    const no = await s.call('POST', '/chat', { ...hi, app: 'cad' }, '', null, as); assert.equal(no.code, 401); assert.match(no.body.error.message, /key for Open Earth/);
    st.pay(cad, s.t + MONTH); assert.equal((await s.call('POST', '/sync', {})).body.plan.pro, true);
    const xuan = (await s.call('POST', '/key', {})).body.key, wrong = await s.call('POST', '/chat', chat, '', null, { headers: { authorization: 'Key ' + xuan } });
    assert.equal(wrong.code, 401); assert.match(wrong.body.error.message, /key for Xuan CAD\. Open Earth needs its own key/);
    assert.equal((await s.call('POST', '/chat', hi, '', null, { headers: { authorization: 'Key ' + xuan } })).code, 200, 'Xuan CAD as it was, without saying which app');
    sub.status = 'canceled'; await event(s, 'customer.subscription.deleted', sub);
    assert.equal((await s.call('POST', '/chat', chat, '', null, as)).body.error.message, 'The AI is part of Open Earth Pro.'); assert.equal((await s.call('GET', '/usage')).body.plan.pro, true);
});

// ---------- more usage: packs and the bigger plan ----------
const packer = (o = {}) => { // has Pro and a customer in Stripe
    const st = fakeStripe(o), s = setup({ stripe: st.fetch, ...o }); st.customers.cus_1 = {}; s.db.data['edgePlans/u1'].customer = 'cus_1'; st.subs.push({ id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, items: { data: [{ id: 'si_1', price: { lookup_key: 'xuan_cad_pro_monthly' }, current_period_end: 9e12 }] } });
    st.buy = (x) => { x.status = 'complete'; x.payment_status = 'paid'; return x; }; return { st, s };
};
test('a usage pack: paid once, added once, used only after the limit', async () => {
    const { st, s } = packer({ env: { HOURLY_USD: '0.15' } }); // one answer costs 0.102
    const url = (await s.call('POST', '/subscribe', { plan: 'pack' })).body.url; assert.equal((await s.call('POST', '/subscribe', { plan: 'pack' })).body.url, url);
    const x = st.sessions[0]; assert.equal(x.mode, 'payment'); assert.equal(x['line_items[0][price]'], 'price_xuan_ai_usage_pack'); assert.equal(x.success_url, 'https://localhost/xuan-cad.html?pro=pack');
    assert.equal((await s.call('POST', '/sync')).body.usage.extra.packs, 0, 'not before it is paid');
    st.buy(x); await event(s, 'checkout.session.completed', x); await event(s, 'checkout.session.completed', x); await s.call('POST', '/sync'); await Promise.all([s.call('POST', '/sync'), s.call('POST', '/sync')]);
    let u = (await s.call('GET', '/usage')).body; assert.equal(u.usage.extra.packs, 1); assert.equal(u.usage.extra.sessions, 100); assert.deepEqual(u.more.pack, { cents: 2000, sessions: 100 });
    const key = 'edgeUsage/' + usageId('a@b.co'), d = () => s.db.data[key];
    await s.call('POST', '/chat', hi); assert.equal(d().extraTestUsd, 15, 'the limit goes first');
    await s.call('POST', '/chat', hi); assert.ok(Math.abs(d().extraTestUsd - (15 - 0.054)) < 1e-9, 'then the pack pays the rest'); assert.ok(Math.abs(d().hourUsd - 0.15) < 1e-9);
    const r = await s.call('POST', '/chat', hi); assert.equal(r.code, 200); assert.match(r.out, /"percent":100/); assert.ok(Math.abs(d().weekUsd - 0.15) < 1e-9, 'pack usage leaves the week alone');
    d().extraTestUsd = 0.05; assert.equal((await s.call('POST', '/chat', hi)).code, 200); assert.equal(d().extraTestUsd, 0); assert.equal((await s.call('POST', '/chat', hi)).body.error.code, 'limit', 'the pack is empty');
});
test('a pack whose message got lost is found again; unpaid, foreign and test ones are not counted', async () => {
    const { st, s } = packer(); await s.call('POST', '/subscribe', { plan: 'pack' }); const x = st.sessions[0]; x.status = 'complete'; x.payment_status = 'unpaid';
    await event(s, 'checkout.session.completed', x); assert.equal((await s.call('POST', '/sync')).body.usage.extra.packs, 0); x.payment_status = 'paid'; x.customer = 'cus_other'; await event(s, 'checkout.session.completed', x);
    assert.equal((await s.call('GET', '/usage')).body.usage.extra.packs, 0); x.customer = 'cus_1'; assert.equal((await s.call('POST', '/sync')).body.usage.extra.packs, 1);
    const l = setup({ key: 'sk_live_1' }); l.db.data['edgeUsage/' + usageId('a@b.co')] = { extraTestUsd: 15 }; assert.equal((await l.call('GET', '/usage')).body.usage.extra.sessions, 0);
});
test('a pack needs Pro, and is not sold for Open Earth', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch }); assert.equal((await s.call('POST', '/subscribe', { plan: 'pack' })).body.error.code, 'pro');
    assert.equal((await s.call('POST', '/subscribe', { plan: 'pack', app: 'earth' })).code, 400); assert.equal((await s.call('POST', '/subscribe', { plan: 'x' })).code, 400); assert.equal(st.sessions.length, 0);
});
test('Pro Max: bought from the start, twice the limits, and only one of the two plans can be paid', async () => {
    const st = fakeStripe(), s = setup({ plan: false, stripe: st.fetch, env: { HOURLY_USD: '0.1' } });
    await s.call('POST', '/subscribe'); await s.call('POST', '/subscribe', { plan: 'max' }); assert.deepEqual(st.sessions.map((x) => x.status), ['expired', 'open']); assert.equal(st.sessions[1]['line_items[0][price]'], 'price_xuan_cad_max_monthly');
    st.pay(st.sessions[1], s.t + MONTH); const b = (await s.call('POST', '/sync')).body; assert.deepEqual([b.plan.pro, b.plan.tier], [true, 'max']);
    await s.call('POST', '/chat', hi); assert.ok(Math.abs((await s.call('GET', '/usage')).body.usage.hour.percent - 51) < 1e-6); assert.equal((await s.call('POST', '/chat', hi)).code, 200); assert.equal((await s.call('POST', '/chat', hi)).body.error.code, 'limit');
    assert.match((await s.call('POST', '/subscribe', { plan: 'max' })).body.error.message, /already have Xuan CAD Pro Max/); assert.equal((await s.call('POST', '/subscribe')).body.error.code, 'already');
});
test('from Pro to Pro Max: the same subscription, confirmed on Stripe', async () => {
    const { st, s } = packer(); const url = (await s.call('POST', '/subscribe', { plan: 'max' })).body.url; assert.match(url, /subscription_update_confirm/); assert.equal(st.sessions.length, 0, 'no second subscription');
    const f = st.portal, k = 'flow_data[subscription_update_confirm]'; assert.deepEqual([f[k + '[subscription]'], f[k + '[items][0][id]'], f[k + '[items][0][price]'], f['flow_data[after_completion][redirect][return_url]']], ['sub_1', 'si_1', 'price_xuan_cad_max_monthly', 'https://localhost/xuan-cad.html?pro=max']);
    assert.equal((await s.call('GET', '/usage')).body.plan.tier, ''); st.subs[0].items.data[0].price.lookup_key = 'xuan_cad_max_monthly'; await event(s, 'customer.subscription.updated', { ...st.subs[0], metadata: { uid: 'u1' } }); assert.equal((await s.call('GET', '/usage')).body.plan.tier, 'max');
    st.subs[0].items.data[0].price.lookup_key = 'xuan_cad_pro_monthly'; st.subs[0].cancel_at_period_end = true; assert.equal((await s.call('POST', '/subscribe', { plan: 'max' })).body.error.code, 'ending');
});
