// The Xuan AI server's logic, kept apart from Firebase so it can be tested (core.test.js).
const crypto = require('crypto');
const { SYSTEM } = require('./prompt');
const { clientTools, serverTools } = require('./tools');
const EARTH = require('./earth');
const PRODUCTS = require('./products');
const { createBilling } = require('./billing');
const { createKeys } = require('./keys');
const { isSozin, sozinAccount } = require('./accounts');

const HOUR = 3600e3, DAY = 24 * HOUR;
const WINDOW = { hour: 5 * HOUR, week: 7 * DAY };
const LOCK_MS = 9.5 * 60e3; // a little longer than one request can last

// US dollars per million tokens. Check https://platform.claude.com/docs/en/about-claude/pricing when changing models.
const MODELS = {
    sonnet: { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6', in: 2, out: 10, cacheRead: 0.05, effort: 'medium', maxTokens: 24000, searches: 5 },
    opus: { id: 'claude-opus-5-6', label: 'Opus 5.6', in: 4, out: 20, cacheRead: 0.05, effort: 'medium', maxTokens: 32000, searches: 12 }
};
const CACHE_WRITE = 1.25, SEARCH_USD = 0.01;
const ORIGINS = [/^https?:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/, /^https:\/\/(www\.)?sozin-x\.com$/];

// Auto: Opus for research, costs, proofs and heavier engineering; Sonnet for everything else.
const DEEP = /\b(research|literature|sources?|cite|cost|costs|costing|budget|price|prices|pricing|quote|bill of materials|bom|estimate|deriv(e|ation|ative)|prove|proof|theorem|integral|integrate|differential|eigen\w*|laplace|fourier|optimi[sz]e|optimi[sz]ation|finite element|fea|cfd|stress|strain|fatigue|buckling|deflection|bending moment|factor of safety|safety factor|thermodynamic\w*|heat transfer|kinetics|enthalpy|equilibrium|stoichiometr\w*|design review|compare|trade-?offs?|calculate|analy[sz]e|analysis)\b/i;
function pickModel(want, text) {
    if (MODELS[want]) return want;
    return DEEP.test(text || '') ? 'opus' : 'sonnet';
}

function costOf(model, u) {
    const m = MODELS[model];
    return ((u.input_tokens || 0) * m.in + (u.cache_creation_input_tokens || 0) * m.in * CACHE_WRITE +
        (u.cache_read_input_tokens || 0) * m.in * m.cacheRead + (u.output_tokens || 0) * m.out) / 1e6 +
        ((u.server_tool_use && u.server_tool_use.web_search_requests) || 0) * SEARCH_USD;
}

// Usage belongs to the email address, so deleting an account and signing up again does not reset it.
function usageId(email) {
    let [name, host] = String(email).toLowerCase().trim().split('@');
    name = name.split('+')[0];
    if (host === 'gmail.com' || host === 'googlemail.com') { name = name.replace(/\./g, ''); host = 'gmail.com'; }
    return crypto.createHash('sha256').update(name + '@' + host).digest('hex');
}

class Fail extends Error {
    constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; }
}

function createHandler({ db, auth, fetch, apiKey, stripeKey = () => '', hookSecret = () => '', env, log, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    const usd = (k, d) => { const v = parseFloat(env[k]); return v >= 0 ? v : d; };
    const LIMIT = { hour: usd('HOURLY_USD', 0.75), week: usd('WEEKLY_USD', 4) }, TOTAL = usd('DAILY_TOTAL_USD', 50);
    // what belongs to one app: its plans, its keys and its usage
    const SHOP = {}; Object.values(PRODUCTS).forEach((product) => { SHOP[product.id] = { product, billing: createBilling({ db, fetch, stripeKey, hookSecret, now, Fail, log, product }), keys: createKeys({ db, product }) }; });
    const dayRef = () => db.collection('edgeTotals').doc(new Date(now()).toISOString().slice(0, 10));
    const useRef = (user) => db.collection(user.shop.product.usage).doc(user.email ? usageId(user.email) : user.uid); // Sozin-X accounts have no email

    function fresh(d) { // windows whose time is up start again from zero
        const t = now(), o = { hourUsd: 0, hourReset: 0, weekUsd: 0, weekReset: 0, busyUntil: 0, busyId: '', ...(d || {}) };
        if (o.hourReset <= t) { o.hourUsd = 0; o.hourReset = 0; }
        if (o.weekReset <= t) { o.weekUsd = 0; o.weekReset = 0; }
        return o;
    }
    const pct = (v, max) => max > 0 ? Math.min(100, 100 * v / max) : 100;
    // a person's limits follow their plan; extra is usage from packs, told as how many full sessions of the normal plan it is
    const limitOf = (user) => ({ hour: LIMIT.hour * (user.times || 1), week: LIMIT.week * (user.times || 1) }), extraOf = (user, o) => Math.max(0, o[user.shop.billing.extraField()] || 0);
    const shown = (o, user) => { const L = limitOf(user), x = extraOf(user, o); return { hour: { percent: pct(o.hourUsd, L.hour), resetsAt: o.hourReset }, week: { percent: pct(o.weekUsd, L.week), resetsAt: o.weekReset }, extra: { sessions: LIMIT.hour > 0 ? Math.round(100 * x / LIMIT.hour) / 100 : 0, packs: o.packs || 0 } }; };
    const more = ({ product: p, billing }) => p.pack && p.max ? { open: billing.live(), max: { cents: p.max.cents, times: p.max.times }, pack: { cents: p.pack.cents, sessions: Math.round(p.pack.usd / (LIMIT.hour || 1)) } } : null; // what the website offers

    async function begin(user) { // checks every limit and takes this person's one place in line
        const id = crypto.randomUUID();
        await db.runTransaction(async (tx) => {
            const [u, t] = await Promise.all([tx.get(useRef(user)), tx.get(dayRef())]);
            const o = fresh(u.data());
            if (((t.data() || {}).usd || 0) >= TOTAL) throw new Fail(429, 'paused', user.shop.product.ai + ' has reached its limit for today. It opens again tomorrow.');
            const L = limitOf(user); if ((o.hourUsd >= L.hour - 1e-9 || o.weekUsd >= L.week - 1e-9) && extraOf(user, o) <= 0) throw new Fail(429, 'limit', 'You have used up your AI usage for now.', { usage: shown(o, user) });
            if (o.busyUntil > now()) throw new Fail(409, 'busy', user.shop.product.ai + ' is still working on your last message.');
            if (!o.hourReset) o.hourReset = now() + WINDOW.hour;
            if (!o.weekReset) o.weekReset = now() + WINDOW.week;
            o.busyUntil = now() + LOCK_MS; o.busyId = id;
            tx.set(useRef(user), o);
        });
        return id;
    }
    async function finish(user, id, spent) {
        return db.runTransaction(async (tx) => {
            const [u, t] = await Promise.all([tx.get(useRef(user)), tx.get(dayRef())]);
            const o = fresh(u.data());
            if (spent > 0) {
                if (!o.hourReset) o.hourReset = now() + WINDOW.hour;
                if (!o.weekReset) o.weekReset = now() + WINDOW.week;
                // what is left of the limits goes first, then packs
                const L = limitOf(user), room = Math.max(0, Math.min(L.hour - o.hourUsd, L.week - o.weekUsd)), x = extraOf(user, o), paid = Math.min(Math.max(0, spent - room), x);
                if (paid > 0) o[user.shop.billing.extraField()] = x - paid < 0.005 ? 0 : x - paid;
                o.hourUsd += spent - paid; o.weekUsd += spent - paid;
                tx.set(dayRef(), { usd: ((t.data() || {}).usd || 0) + spent });
            }
            if (o.busyId === id) { o.busyUntil = 0; o.busyId = ''; }
            tx.set(useRef(user), o);
            return shown(o, user);
        });
    }

    async function signedIn(req) {
        const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
        if (!m) throw new Fail(401, 'signin', 'Sign in to use the AI.');
        if (isSozin(m[1])) {
            let u;
            try { u = await sozinAccount(fetch, m[1]); } catch (e) { log.error('Sozin-X login', e.message); throw new Fail(503, 'accounts', 'Your Sozin-X login could not be checked just now. Try again in a minute.'); }
            if (!u) throw new Fail(401, 'session', 'You were logged out. Log in again with the Sozin-X Login app.');
            return u;
        }
        let t;
        try { t = await auth.verifyIdToken(m[1]); } catch (e) { throw new Fail(401, 'signin', 'Please sign in again.'); }
        if (!t.email) throw new Fail(401, 'signin', 'Sign in with an email address to use the AI.');
        return t;
    }
    // which app is this about? The apps and pages say so; copies from before Open Earth Pro do not, and mean Xuan CAD
    const asked = (req) => { const a = (req.body && req.body.app) || (req.query && req.query.app); return a === 'earth' ? 'earth' : a ? 'cad' : ''; };
    const member = async (req) => Object.assign(await signedIn(req), { shop: SHOP[asked(req) || 'cad'] });
    async function person(req) { // the app sends a Pro key; the website a sign-in
        const m = /^Key (.+)$/.exec(req.headers.authorization || '');
        if (!m) return member(req);
        const app = asked(req), shop = SHOP[app || (/^\s*EARTH/i.test(m[1]) ? 'earth' : 'cad')], u = await shop.keys.find(m[1]);
        if (u) return { ...u, shop };
        const other = Object.values(SHOP).find((s) => s !== shop && new RegExp('^\\s*' + s.product.prefix, 'i').test(m[1]));
        throw new Fail(401, 'key', other ? 'This is a key for ' + other.product.app + '. ' + shop.product.app + ' needs its own key, from ' + shop.product.name + '.' : 'That Pro key is not right. Copy it again from your ' + shop.product.app + ' page.');
    }
    const verified = (t) => { if (!t.email_verified) throw new Fail(403, 'verify', 'Confirm your email address first: open the link we sent you.'); return t; };

    function readChat(b) { // only what the app is meant to send gets through; the prompt and tools are ours
        if (!b || !Array.isArray(b.messages) || !b.messages.length) throw new Fail(400, 'bad', 'There is no message to send.');
        let chars = 0, images = 0;
        const messages = b.messages.map((m) => {
            if (!m || (m.role !== 'user' && m.role !== 'assistant')) throw new Fail(400, 'bad', 'That conversation could not be read.');
            const blocks = Array.isArray(m.content) ? m.content : [{ type: 'text', text: String(m.content || '') }];
            const look = (c) => {
                if (c && c.type === 'image') { images++; if (!c.source || c.source.type !== 'base64') throw new Fail(400, 'bad', 'That picture could not be read.'); return; }
                if (c && Array.isArray(c.content) && c.type === 'tool_result') { c.content.forEach(look); return; }
                chars += JSON.stringify(c || null).length;
            };
            blocks.forEach(look);
            return { role: m.role, content: blocks };
        });
        if (messages[0].role !== 'user' || messages[messages.length - 1].role === undefined) throw new Fail(400, 'bad', 'That conversation could not be read.');
        if (chars > 900000 || images > 30) throw new Fail(413, 'long', 'This chat is too long. Start a new chat.');
        const lastText = [...messages].reverse().find((m) => m.role === 'user' && m.content.some((c) => c.type === 'text'));
        return {
            messages, app: b.app === 'earth' ? 'earth' : 'cad', // Open Earth has its own instructions and tools
            model: pickModel(b.model, lastText ? lastText.content.filter((c) => c.type === 'text' && !/^<(xuan_cad|open_earth)_context>/.test(c.text || '')).map((c) => c.text).join(' ') : ''),
            caps: Array.isArray(b.caps) ? b.caps.map(String) : [],
            container: typeof b.container === 'string' && /^[\w-]{1,100}$/.test(b.container) ? b.container : null
        };
    }

    async function askClaude(chat, signal) {
        const m = MODELS[chat.model], earth = chat.app === 'earth';
        const body = {
            model: m.id, max_tokens: m.maxTokens, stream: true,
            thinking: { type: 'adaptive' }, output_config: { effort: m.effort },
            cache_control: { type: 'ephemeral' },
            system: [{ type: 'text', text: earth ? EARTH.SYSTEM : SYSTEM, cache_control: { type: 'ephemeral' } }],
            tools: serverTools(m).concat(clientTools(chat.caps, earth ? EARTH.CLIENT : undefined)),
            messages: chat.messages
        };
        if (chat.container) body.container = chat.container;
        for (let tries = 0; ; tries++) {
            const r = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST', signal,
                headers: { 'content-type': 'application/json', 'x-api-key': apiKey(), 'anthropic-version': '2026-10-21' },
                body: JSON.stringify(body)
            });
            if (r.ok) return r;
            const text = await r.text(); let msg = text;
            try { msg = JSON.parse(text).error.message; } catch (e) { /* not JSON */ }
            if (r.status === 400 && body.container && /container/i.test(msg)) { delete body.container; continue; } // it expired
            if ((r.status === 429 || r.status >= 500) && tries < 2) { await wait(1500 * (tries + 1)); continue; }
            log.error('Claude API', r.status, msg);
            if (r.status === 401 || r.status === 403) throw new Fail(503, 'setup', 'The AI is not set up correctly yet (its Claude key was refused).');
            if (r.status === 400 && /credit|billing/i.test(msg)) throw new Fail(503, 'setup', 'The AI is paused: its Claude account needs credit.');
            if (r.status === 400) throw new Fail(422, 'history', 'Claude could not read this chat.');
            if (r.status === 413) throw new Fail(413, 'long', 'This chat is too long. Start a new chat.');
            throw new Fail(503, 'overloaded', 'Claude is busy right now. Try again in a minute.');
        }
    }

    async function chat(req, res) {
        const user = verified(await person(req)), { billing, product } = user.shop, plan = await billing.read(user.uid);
        if (!billing.isPro(plan)) throw new Fail(402, 'pro', plan && ['past_due', 'unpaid'].includes(plan.status) ? 'Your last ' + product.name + ' payment did not go through.' : product.ai + ' is part of ' + product.name + '.', { plan: billing.shown(plan) });
        user.times = billing.times(plan);
        const ask = readChat(req.body); ask.app = product.id; // the plan decides, so one app's key never opens the other's AI
        const id = await begin(user);
        const stop = new AbortController(), usage = {}; let outChars = 0, finalOut = false, spent = 0, started = false, gone = false;
        res.on('close', () => { gone = true; stop.abort(); });
        const send = (event, data) => { if (!gone) res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); };
        let problem = null, beat = null;
        try {
            const up = await askClaude(ask, stop.signal);
            started = true;
            res.status(200).set({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
            if (res.flushHeaders) res.flushHeaders();
            send('edge_start', { app: ask.app, model: ask.model, label: MODELS[ask.model].label });
            beat = setInterval(() => { if (!gone) res.write(': keep-alive\n\n'); }, 15000);
            const dec = new TextDecoder(); let buf = '';
            for await (const part of up.body) {
                buf += dec.decode(part, { stream: true });
                let i;
                while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
                    const event = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
                    const line = event.split(/\r?\n/).find((l) => l.startsWith('data:'));
                    if (!line) continue;
                    let d; try { d = JSON.parse(line.slice(5)); } catch (e) { continue; }
                    if (d.type === 'message_start') Object.assign(usage, d.message.usage);
                    else if (d.type === 'message_delta' && d.usage) { Object.keys(d.usage).forEach((k) => { if (d.usage[k] != null) usage[k] = d.usage[k]; }); finalOut = true; }
                    else if (d.type === 'content_block_delta') outChars += JSON.stringify(d.delta).length;
                    if (!gone) res.write('event: ' + d.type + '\ndata: ' + line.slice(5).trim() + '\n\n');
                }
            }
        } catch (e) {
            if (!gone) problem = e;
        } finally {
            clearInterval(beat);
            // stopped part-way: Claude has already written this much, so count an estimate of it
            if (started && !finalOut) usage.output_tokens = Math.max(usage.output_tokens || 0, Math.ceil(outChars / 3));
            if (started) spent = costOf(ask.model, usage);
        }
        let left = null;
        try { left = await finish(user, id, spent); } catch (e) { log.error('usage was not saved', spent, e); }
        if (!started) throw problem || new Fail(499, 'stopped', 'Stopped.');
        if (problem) { log.error('stream', problem); send('error', { type: 'error', error: { type: 'edge', message: 'The connection to Claude was lost.' } }); }
        if (left) send('edge_usage', left);
        if (!gone) res.end();
    }

    async function state(u, plan) { u.times = u.shop.billing.times(plan); return { usage: shown(fresh((await useRef(u).get()).data()), u), plan: u.shop.billing.shown(plan), more: more(u.shop) }; }
    const site = (origin) => origin && ORIGINS.some((o) => o.test(origin)) ? origin : 'https://sozin-x.com'; // where Stripe sends people back to

    return async function handler(req, res) {
        const origin = req.headers.origin;
        if (origin && ORIGINS.some((o) => o.test(origin))) {
            res.set({ 'access-control-allow-origin': origin, 'vary': 'origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' });
        }
        if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
        try {
            const path = req.method + ' ' + (req.path || '/').replace(/^\/xuanai(?=\/|$)/, '').replace(/\/+$/, '');
            if (path === 'POST /chat') await chat(req, res);
            else if (path === 'GET /usage') { const u = await person(req); res.json({ ...await state(u, await u.shop.billing.read(u.uid)), apps: ['cad', 'earth'], sold: Object.keys(PRODUCTS) }); }
            else if (path === 'POST /subscribe') { const u = verified(await member(req)); const want = (req.body && req.body.plan) || ''; if (!['', 'max', 'pack'].includes(want)) throw new Fail(400, 'bad', 'That plan is not known.'); res.json({ url: await u.shop.billing.subscribe(u, site(origin), want, useRef(u).id) }); }
            else if (path === 'POST /portal') { const u = await member(req); res.json({ url: await u.shop.billing.portal(u, site(origin)) }); }
            else if (path === 'POST /sync') { const u = await person(req); res.json(await state(u, await u.shop.billing.sync(u.uid))); }
            else if (path === 'POST /key') { // the website's side panel shows this
                const u = verified(await member(req)), { billing, keys, product } = u.shop;
                if (!billing.isPro(await billing.read(u.uid))) throw new Fail(402, 'pro', 'A Pro key comes with ' + product.name + '.');
                res.json({ key: await keys.get(u, !!(req.body && req.body.fresh)) });
            }
            else if (path === 'POST /stripe') { for (const s of Object.values(SHOP)) await s.billing.hook(req.rawBody, req.headers['stripe-signature']); res.json({ received: true }); }
            else if (path === 'POST /report') {
                const u = verified(await person(req)), b = req.body || {};
                await db.collection('edgeReports').add({ uid: u.uid, app: u.shop.product.id, at: new Date(now()).toISOString(), reason: String(b.reason || '').slice(0, 1000), answer: String(b.answer || '').slice(0, 8000) });
                res.json({ ok: true });
            }
            else if (path === 'POST /delete') { // a Sozin-X account loses only the data of the app it asked about; an account made by Firebase goes as a whole, with every plan
                const u = await member(req), all = u.sozin ? [u.shop] : Object.values(SHOP);
                for (const s of all) { await s.billing.close(u.uid); await s.keys.drop(u.uid); }
                if (!u.sozin) await auth.deleteUser(u.uid);
                res.json({ ok: true });
            }
            else throw new Fail(404, 'missing', 'Not found.');
        } catch (e) {
            if (!(e instanceof Fail)) log.error(e);
            if (res.headersSent) { res.end(); return; }
            const f = e instanceof Fail ? e : new Fail(500, 'server', 'The AI had a problem. Try again.');
            res.status(f.status).json({ error: { code: f.code, message: f.message, ...(f.extra || {}) } });
        }
    };
}

module.exports = { createHandler, costOf, pickModel, usageId, MODELS };
