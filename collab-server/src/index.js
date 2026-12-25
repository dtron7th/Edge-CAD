// The Xuan CAD collaboration server. It runs on Neon Functions, next to the Sozin-X database, and uses the same
// accounts and sessions tables as the website (made by the account server in Sozin-X-Login).
// Everything is an ordinary POST. For news the app keeps asking /poll, which waits a while until there is something to tell.
// Several copies of this server can run at once, so what they share goes through the database; a waiting /poll looks
// for news a few times a second. Changes made through this same copy are passed on right away.
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';

const SESSION_DAYS = 90, GRANT_SECONDS = 120, ONLINE_SECONDS = 25, SITE_ONLINE_SECONDS = 150;
const MAX_BODY = 1500000, MAX_OPS = 500, MAX_ITEM = 400000, MAX_ITEMS = 30000, MAX_TEXT = 2000;
const MAX_MEMBERS = 20, MAX_CHAT = 30, MAX_CALL = 8, HISTORY = 100;

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
pool.on('error', () => {});    // Neon closes idle connections; the next query opens a new one
const q = async (text, values) => (await pool.query(text, values)).rows;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS xc_grants (code_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, challenge text NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS xc_presence (account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, last_seen timestamptz NOT NULL DEFAULT now(), news bigint NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS xc_projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, name text NOT NULL,
    rev bigint NOT NULL DEFAULT 0, next_slot int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), active_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS xc_members (project_id uuid NOT NULL REFERENCES xc_projects(id) ON DELETE CASCADE, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    color text NOT NULL, cursor text, last_seen timestamptz NOT NULL DEFAULT '-infinity', joined_at timestamptz NOT NULL DEFAULT now(), booted boolean NOT NULL DEFAULT false, PRIMARY KEY (project_id, account_id));
CREATE TABLE IF NOT EXISTS xc_items (project_id uuid NOT NULL REFERENCES xc_projects(id) ON DELETE CASCADE, key text NOT NULL, data text, rev bigint NOT NULL, ord bigserial, PRIMARY KEY (project_id, key));
CREATE INDEX IF NOT EXISTS xc_items_rev ON xc_items (project_id, rev);
CREATE TABLE IF NOT EXISTS xc_invites (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES xc_projects(id) ON DELETE CASCADE,
    from_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, to_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (project_id, to_id));
CREATE INDEX IF NOT EXISTS xc_invites_to ON xc_invites (to_id);
CREATE TABLE IF NOT EXISTS xc_chats (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, name text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS xc_messages (id bigserial PRIMARY KEY, chat_id uuid NOT NULL REFERENCES xc_chats(id) ON DELETE CASCADE, from_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
    body text NOT NULL, note boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS xc_messages_chat ON xc_messages (chat_id, id);
CREATE TABLE IF NOT EXISTS xc_chat_members (chat_id uuid NOT NULL REFERENCES xc_chats(id) ON DELETE CASCADE, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    since bigint NOT NULL DEFAULT 0, seen bigint NOT NULL DEFAULT 0, joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (chat_id, account_id));
CREATE INDEX IF NOT EXISTS xc_chat_members_account ON xc_chat_members (account_id);
CREATE TABLE IF NOT EXISTS xc_calls (chat_id uuid NOT NULL REFERENCES xc_chats(id) ON DELETE CASCADE, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, dev text NOT NULL,
    last_seen timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (chat_id, account_id));
CREATE TABLE IF NOT EXISTS xc_signals (id bigserial PRIMARY KEY, to_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, to_dev text NOT NULL, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS xc_signals_to ON xc_signals (to_id, id);`;

let ready = null;
const prepare = () => {
    ready ??= tx(async (c) => {
        await c.query('SELECT pg_advisory_xact_lock(7203142)');   // one server at a time makes the tables
        const { rows } = await c.query(`SELECT to_regclass('accounts') IS NOT NULL AND to_regclass('sessions') IS NOT NULL AS ok`);
        if (!rows[0].ok) { throw new Error('the accounts tables are missing: run "Set Up Accounts.bat" in Sozin-X-Login first'); }
        await c.query(SCHEMA);
    }).catch((error) => { ready = null; throw error; });
    return ready;
};
const tx = async (work) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
    } finally { client.release(); }
};

class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }
const hash = (text) => createHash('sha256').update(text).digest('hex');
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const uuid = (v) => { if (typeof v !== 'string' || !UUID.test(v)) { throw new Refused(400, 'That request could not be read.'); } return v; };
const uuids = (v, max) => { if (!Array.isArray(v) || !v.length || v.length > max) { throw new Refused(400, 'Choose at least one person.'); } return [...new Set(v.map(uuid))]; };
const line = (v, max) => (typeof v === 'string' ? [...v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()].slice(0, max).join('') : '');
const device = (v) => { if (typeof v !== 'string' || !/^[a-z0-9]{8,32}$/.test(v)) { throw new Refused(400, 'That request could not be read.'); } return v; };

// ---------- limits ----------
let counts = new Map(), minute = 0;
const limit = (who, what, max) => {
    const now = Math.floor(Date.now() / 60000);
    if (now !== minute) { minute = now; counts = new Map(); }
    const key = who + ' ' + what, n = (counts.get(key) || 0) + 1;
    counts.set(key, n);
    if (n > max) { throw new Refused(429, 'That was a lot at once. Wait a minute and try again.'); }
};

// ---------- who is asking ----------
const known = new Map();       // token hash -> { id, until }
const bearer = (request) => {
    const match = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') || '');
    if (!match) { throw new Refused(401, 'Log in first.'); }
    return hash(match[1]);
};
const whoIs = async (request) => {
    const token = bearer(request), hit = known.get(token);
    if (hit && hit.until > Date.now()) { return hit.id; }
    const rows = await q('SELECT account_id FROM sessions WHERE token_hash = $1 AND expires_at > now()', [token]);
    if (!rows.length) { known.delete(token); throw new Refused(401, 'You were logged out. Log in again.'); }
    if (known.size > 5000) { known.clear(); }
    known.set(token, { id: rows[0].account_id, until: Date.now() + 15000 });
    return rows[0].account_id;
};
// Pictures are big, so lists only carry their version (0: none); the app asks for each picture once.
const PIC = `CASE WHEN a.picture = '' THEN 0 ELSE floor(extract(epoch FROM a.updated_at))::bigint END`;
const account = async (id) => (await q(`SELECT a.id, a.name, ${PIC}::float8 AS pic FROM accounts a WHERE a.id = $1`, [id]))[0];

// ---------- apps waiting for news ----------
const waiters = new Set();
const wakeAccounts = (ids) => { for (const s of waiters) { if (ids.includes(s.me)) { s.wake(); } } };
const wakeProject = (id) => { for (const s of waiters) { if (s.project === id) { s.wake(); } } };
// tells people that their notifications or chats changed
const news = async (ids, db = pool) => {
    if (!ids.length) { return; }
    // in id order, so two of these at once can never wait for each other
    await db.query(`INSERT INTO xc_presence (account_id, news, last_seen) SELECT x, 1, '-infinity' FROM unnest($1::uuid[]) x ORDER BY x
        ON CONFLICT (account_id) DO UPDATE SET news = xc_presence.news + 1`, [[...new Set(ids)]]);
};

// ---------- projects ----------
const COLORS = ['#3b82f6', '#22c55e', '#f97316', '#e879f9', '#facc15', '#14b8a6', '#ef4444', '#a78bfa'];
const inProject = async (me, project, db = pool) => {
    const { rows } = await db.query(`SELECT p.id, p.name, p.owner_id FROM xc_projects p JOIN xc_members m ON m.project_id = p.id AND m.account_id = $2 AND NOT m.booted WHERE p.id = $1`, [uuid(project), me]);
    if (!rows.length) { throw new Refused(410, 'You are not in that collab session anymore.'); }
    return rows[0];
};
const addMember = async (c, project, id) => {
    const { rows } = await c.query('SELECT color FROM xc_members WHERE project_id = $1 AND NOT booted', [project]);
    if (rows.length >= MAX_MEMBERS) { throw new Refused(409, `A collab session holds up to ${MAX_MEMBERS} people.`); }
    const color = COLORS.find((x) => !rows.some((r) => r.color === x)) || COLORS[rows.length % COLORS.length];
    await c.query(`INSERT INTO xc_members (project_id, account_id, color) VALUES ($1, $2, $3)
        ON CONFLICT (project_id, account_id) DO UPDATE SET booted = false, joined_at = CASE WHEN xc_members.booted THEN now() ELSE xc_members.joined_at END`, [project, id, color]);
};
// every time someone opens the project they get a new number; the app numbers new objects from it, so no two people make the same id
const takeSlot = async (c, project) => (await c.query('UPDATE xc_projects SET next_slot = next_slot + 1, active_at = now() WHERE id = $1 RETURNING next_slot - 1 AS slot', [project])).rows[0].slot;
const leaveProject = (project, id, booted) => tx(async (c) => {
    const { rows } = await c.query('SELECT owner_id FROM xc_projects WHERE id = $1 FOR UPDATE', [project]);
    if (!rows.length) { return; }
    if (booted) { await c.query('UPDATE xc_members SET booted = true, cursor = NULL WHERE project_id = $1 AND account_id = $2', [project, id]); }
    else { await c.query('DELETE FROM xc_members WHERE project_id = $1 AND account_id = $2', [project, id]); }
    const left = (await c.query('SELECT account_id FROM xc_members WHERE project_id = $1 AND NOT booted ORDER BY joined_at LIMIT 1', [project])).rows[0];
    if (!left) {                                                   // the last one out closes it
        const waiting = (await c.query('DELETE FROM xc_invites WHERE project_id = $1 RETURNING to_id', [project])).rows.map((r) => r.to_id);
        await c.query('DELETE FROM xc_projects WHERE id = $1', [project]);
        await news(waiting, c);
    } else if (rows[0].owner_id === id) { await c.query('UPDATE xc_projects SET owner_id = $2 WHERE id = $1', [project, left.account_id]); }
});

// ---------- chats ----------
const inChat = async (me, chat, db = pool) => {
    const { rows } = await db.query(`SELECT c.id, c.owner_id, c.name, (SELECT array_agg(account_id::text) FROM xc_chat_members WHERE chat_id = c.id) AS people
        FROM xc_chats c JOIN xc_chat_members m ON m.chat_id = c.id AND m.account_id = $2 WHERE c.id = $1`, [uuid(chat), me]);
    if (!rows.length) { throw new Refused(410, 'You are not in that chat anymore.'); }
    return rows[0];
};
const lockChat = (c, chat) => c.query('SELECT 1 FROM xc_chats WHERE id = $1 FOR UPDATE', [uuid(chat)]);
const say = (c, chat, from, body, note) => c.query('INSERT INTO xc_messages (chat_id, from_id, body, note) VALUES ($1, $2, $3, $4) RETURNING id::float8 AS id, extract(epoch FROM created_at)::float8 * 1000 AS at', [chat, from, body, !!note]);
const dropFromChat = async (c, chat, id, note) => {
    await c.query('DELETE FROM xc_calls WHERE chat_id = $1 AND account_id = $2', [chat, id]);
    await c.query('DELETE FROM xc_chat_members WHERE chat_id = $1 AND account_id = $2', [chat, id]);
    const left = (await c.query('SELECT account_id FROM xc_chat_members WHERE chat_id = $1 ORDER BY joined_at', [chat])).rows.map((r) => r.account_id);
    if (!left.length) { await c.query('DELETE FROM xc_chats WHERE id = $1', [chat]); return; }
    await c.query('UPDATE xc_chats SET owner_id = $2 WHERE id = $1 AND owner_id = $3', [chat, left[0], id]);
    await say(c, chat, id, note, true);
    return left;
};
const inbox = async (me) => {
    const [notes, chats] = await Promise.all([
        q(`SELECT i.id, p.name AS project, extract(epoch FROM i.created_at)::float8 * 1000 AS at, a.id AS "from", a.name, ${PIC}::float8 AS pic
           FROM xc_invites i JOIN xc_projects p ON p.id = i.project_id JOIN accounts a ON a.id = i.from_id WHERE i.to_id = $1 ORDER BY i.created_at DESC LIMIT 50`, [me]),
        q(`SELECT c.id, c.name, c.owner_id AS owner, m.seen::float8 AS seen,
            (SELECT json_agg(json_build_object('id', a.id, 'name', a.name, 'pic', ${PIC}) ORDER BY x.joined_at) FROM xc_chat_members x JOIN accounts a ON a.id = x.account_id WHERE x.chat_id = c.id) AS people,
            (SELECT json_build_object('id', l.id, 'from', l.from_id, 'body', left(l.body, 80), 'note', l.note, 'at', extract(epoch FROM l.created_at) * 1000) FROM xc_messages l WHERE l.chat_id = c.id AND l.id > m.since ORDER BY l.id DESC LIMIT 1) AS last,
            (SELECT count(*)::int FROM (SELECT 1 FROM xc_messages u WHERE u.chat_id = c.id AND u.id > greatest(m.seen, m.since) AND u.from_id <> m.account_id AND NOT u.note LIMIT 99) z) AS unread,
            (SELECT coalesce(json_agg(k.account_id), '[]') FROM xc_calls k WHERE k.chat_id = c.id AND k.last_seen > now() - interval '35 seconds') AS call
           FROM xc_chat_members m JOIN xc_chats c ON c.id = m.chat_id WHERE m.account_id = $1
           ORDER BY (SELECT max(id) FROM xc_messages WHERE chat_id = c.id) DESC NULLS LAST LIMIT 60`, [me])
    ]);
    return { t: 'inbox', notes, chats };
};

// ---------- news for the app ----------
// The app asks "anything new since ...?" and this waits up to HOLD ms until there is. What was already seen comes from the app,
// so nothing is lost when an answer doesn't arrive: the next question asks for the same again.
const HOLD = 10000, NOBODY = '00000000-0000-0000-0000-000000000000';
const look = async (me, dev, project, seen) => {
    const out = [], now = { ...seen };
    let others = false;
    const state = (await q(`SELECT (SELECT news FROM xc_presence WHERE account_id = $1)::float8 AS news, (SELECT coalesce(max(id), 0) FROM xc_signals WHERE to_id = $1)::float8 AS signal,
        (SELECT rev FROM xc_projects WHERE id = $2)::float8 AS rev`, [me, project]))[0];
    if (state.news !== seen.news) { out.push(await inbox(me)); now.news = state.news; }
    if (seen.signal === null) { now.signal = state.signal; }
    else {
        for (const s of await q('SELECT id::float8 AS id, body FROM xc_signals WHERE to_id = $1 AND to_dev = $2 AND id > $3 ORDER BY id', [me, dev, seen.signal])) { out.push({ t: 'signal', ...JSON.parse(s.body) }); now.signal = s.id; }
    }
    if (project) {
        const people = await q(`SELECT a.id, a.name, ${PIC}::float8 AS pic, m.color, m.cursor, (m.last_seen > now() - make_interval(secs => $2)) AS online, (p.owner_id = a.id) AS owner
            FROM xc_members m JOIN accounts a ON a.id = m.account_id JOIN xc_projects p ON p.id = m.project_id WHERE m.project_id = $1 AND NOT m.booted ORDER BY m.joined_at`, [project, ONLINE_SECONDS]);
        if (me !== NOBODY && !people.some((p) => p.id === me)) {
            const was = await q('SELECT booted FROM xc_members WHERE project_id = $1 AND account_id = $2', [project, me]);
            out.push({ t: 'out', booted: !!(was[0] && was[0].booted) });
        } else {
            others = people.some((p) => p.id !== me && p.online);
            if (seen.since === null || state.rev > seen.since) {
                // rev was read before the items, so nothing can be missed; an item that arrives twice does no harm
                const items = await q(`SELECT key AS k, data AS v, rev::float8 AS r FROM xc_items WHERE project_id = $1 AND rev > $2 ${seen.since ? '' : 'AND data IS NOT NULL'} ORDER BY ord`, [project, seen.since || 0]);
                out.push({ t: 'items', rev: state.rev, items }); now.since = state.rev;
            }
            const members = hash(JSON.stringify(people)).slice(0, 16);
            if (members !== seen.members) { now.members = members; out.push({ t: 'members', people: people.map((p) => ({ ...p, cursor: p.cursor ? JSON.parse(p.cursor) : null })) }); }
        }
    }
    return { messages: out, seen: now, others };
};
const beats = new Map();       // who was marked as online, and when
const beat = async (me, project) => {
    const key = me + ' ' + project;
    if (Date.now() - (beats.get(key) || 0) < 8000) { return; }
    if (beats.size > 5000) { beats.clear(); }
    beats.set(key, Date.now());
    await q('INSERT INTO xc_presence (account_id, last_seen) VALUES ($1, now()) ON CONFLICT (account_id) DO UPDATE SET last_seen = now()', [me]);
    if (project) { await q('UPDATE xc_members SET last_seen = now() WHERE project_id = $1 AND account_id = $2 AND NOT booted', [project, me]); }
    if (Math.random() < 0.01) { tidy(); }
};
const poll = async (request, body) => {
    const me = await whoIs(request), dev = device(body.dev), project = body.project ? uuid(body.project) : null, got = body.seen && typeof body.seen === 'object' ? body.seen : {};
    limit(me, 'poll', 900);
    const number = (v) => (Number.isFinite(v) ? v : null);
    const seen = { news: number(got.news), signal: number(got.signal), since: number(got.since), members: typeof got.members === 'string' ? got.members : '' };
    const until = Date.now() + (body.quick === true ? 0 : HOLD), waiting = { me, project, wake: () => {} };
    let woken = false;
    waiting.wake = () => { woken = true; };
    waiters.add(waiting);
    try {
        for (;;) {
            woken = false;
            await beat(me, project);
            const { others, ...answer } = await look(me, dev, project, seen);
            seen.signal = answer.seen.signal;
            if (answer.messages.length || Date.now() >= until) { return answer; }
            if (!woken) {
                await new Promise((go) => {
                    const t = setTimeout(go, Math.min(others ? 250 : project ? 1000 : 2500, Math.max(50, until - Date.now())));
                    waiting.wake = () => { clearTimeout(t); go(); };
                });
                waiting.wake = () => { woken = true; };
            }
        }
    } finally { waiters.delete(waiting); }
};
const tidy = () => {
    pool.query(`DELETE FROM xc_signals WHERE created_at < now() - interval '2 minutes'`).catch(() => {});
    pool.query('DELETE FROM xc_grants WHERE expires_at < now()').catch(() => {});
    pool.query(`DELETE FROM xc_projects WHERE active_at < now() - interval '30 days'`).catch(() => {});
};

// ---------- requests ----------
const routes = {
    '/poll': poll,
    // logging in to the app: the website, where this person is logged in, asks for a one-time code for the app that opened it.
    // The code only works together with a secret that never leaves the app, so a code or link that reaches anyone else is useless.
    '/grant': async (request, body) => {
        const me = await whoIs(request);
        limit(me, 'grant', 20);
        if (typeof body.challenge !== 'string' || !/^[0-9a-f]{64}$/.test(body.challenge)) { throw new Refused(400, 'Start the login again from Xuan CAD.'); }
        const code = randomBytes(32).toString('hex');
        await q('INSERT INTO xc_grants (code_hash, account_id, challenge, expires_at) VALUES ($1, $2, $3, now() + make_interval(secs => $4))', [hash(code), me, body.challenge, GRANT_SECONDS]);
        return { code };
    },
    '/exchange': async (request, body) => {
        limit((request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '?', 'exchange', 30);
        const bad = new Refused(400, 'That login ran out. Press Login again.');
        if (![body.code, body.verifier].every((x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x))) { throw bad; }
        const rows = await q('DELETE FROM xc_grants WHERE code_hash = $1 RETURNING account_id, challenge, expires_at > now() AS fresh', [hash(body.code)]);
        if (!rows.length || !rows[0].fresh || rows[0].challenge !== hash(body.verifier)) { throw bad; }
        const token = randomBytes(32).toString('hex');
        await q('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))', [hash(token), rows[0].account_id, SESSION_DAYS]);
        return { token, account: await account(rows[0].account_id) };
    },
    '/me': async (request) => ({ account: await account(await whoIs(request)) }),
    '/logout': async (request) => {
        const token = bearer(request);
        known.delete(token);
        await q('DELETE FROM sessions WHERE token_hash = $1', [token]);
        return { ok: true };
    },
    // everyone logged in on the website, the ones online now first
    '/people': async (request, body) => {
        const me = await whoIs(request);
        limit(me, 'people', 90);
        const find = line(body.find, 24).replace(/[\\%_]/g, '\\$&');
        return { people: await q(`SELECT a.id, a.name, ${PIC}::float8 AS pic,
                (max(s.last_seen) > now() - make_interval(secs => $3) OR coalesce(max(x.last_seen) > now() - make_interval(secs => $4), false)) AS online
            FROM accounts a JOIN sessions s ON s.account_id = a.id AND s.expires_at > now() LEFT JOIN xc_presence x ON x.account_id = a.id
            WHERE a.id <> $1 AND a.name ILIKE '%' || $2 || '%' GROUP BY a.id ORDER BY online DESC, lower(a.name), a.id LIMIT 100`, [me, find, SITE_ONLINE_SECONDS, ONLINE_SECONDS]) };
    },
    '/pictures': async (request, body) => {
        await whoIs(request);
        return { pictures: await q('SELECT id, picture FROM accounts WHERE id = ANY($1::uuid[])', [uuids(body.ids, 12)]) };
    },

    '/collab/start': async (request, body) => {
        const me = await whoIs(request);
        limit(me, 'start', 20);
        return tx(async (c) => {
            const name = line(body.name, 80) || 'Drawing';
            const project = (await c.query('INSERT INTO xc_projects (owner_id, name) VALUES ($1, $2) RETURNING id', [me, name])).rows[0].id;
            await addMember(c, project, me);
            return { project, name, slot: await takeSlot(c, project) };
        });
    },
    '/collab/open': async (request, body) => {
        const me = await whoIs(request), p = await inProject(me, body.project);
        return { project: p.id, name: p.name, slot: await takeSlot(pool, p.id) };
    },
    // changes to the drawing. Each object is its own row and the newest change to an object wins
    '/sync': async (request, body) => {
        const me = await whoIs(request);
        limit(me, 'sync', 900);
        const project = (await inProject(me, body.project)).id;
        let rev = 0;
        if (body.cursor !== undefined) {
            const at = body.cursor, ok = at && Number.isFinite(at.x) && Number.isFinite(at.y);
            await q('UPDATE xc_members SET cursor = $3, last_seen = now() WHERE project_id = $1 AND account_id = $2', [project, me, ok ? JSON.stringify({ x: at.x, y: at.y }) : null]);
        }
        if (body.ops !== undefined) {
            if (!Array.isArray(body.ops) || body.ops.length > MAX_OPS) { throw new Refused(400, 'Those changes could not be read.'); }
            const ops = new Map();
            for (const op of body.ops) {
                if (!op || typeof op.k !== 'string' || !/^(e:\d{1,16}|[gl]:.{1,120}|chem)$/su.test(op.k) || !(op.v === null || (typeof op.v === 'string' && op.v.length <= MAX_ITEM))) { throw new Refused(400, 'One of those objects is too big to share.'); }
                if (op.v !== null) { try { if (typeof JSON.parse(op.v) !== 'object') { throw 0; } } catch { throw new Refused(400, 'Those changes could not be read.'); } }
                ops.set(op.k, op.v);
            }
            if (ops.size) {
                rev = await tx(async (c) => {
                    // this also makes the changes of two people wait for each other, so revisions are handed out in order
                    const got = (await c.query('UPDATE xc_projects SET rev = rev + 1, active_at = now() WHERE id = $1 RETURNING rev::float8 AS rev', [project])).rows[0];
                    if (!got) { throw new Refused(410, 'That collab session has ended.'); }
                    await c.query(`INSERT INTO xc_items (project_id, key, data, rev) SELECT $1, k, v, $4 FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(k, v, n) ORDER BY n
                        ON CONFLICT (project_id, key) DO UPDATE SET data = excluded.data, rev = excluded.rev`, [project, [...ops.keys()], [...ops.values()], got.rev]);
                    if (Math.random() < 0.05 || ops.size > 100) {
                        const n = (await c.query('SELECT count(*)::int AS n FROM xc_items WHERE project_id = $1 AND data IS NOT NULL', [project])).rows[0].n;
                        if (n > MAX_ITEMS) { throw new Refused(413, 'This drawing is too big to share live.'); }
                    }
                    return got.rev;
                });
            }
        }
        wakeProject(project);
        return { rev };
    },
    '/collab/color': async (request, body) => {
        const me = await whoIs(request), p = await inProject(me, body.project);
        if (typeof body.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(body.color)) { throw new Refused(400, 'Choose a color.'); }
        await q('UPDATE xc_members SET color = $3 WHERE project_id = $1 AND account_id = $2', [p.id, me, body.color.toLowerCase()]);
        wakeProject(p.id);
        return { ok: true };
    },
    '/collab/leave': async (request, body) => {
        const me = await whoIs(request), project = uuid(body.project);
        await leaveProject(project, me, false);
        wakeProject(project);
        return { ok: true };
    },
    '/collab/boot': async (request, body) => {
        const me = await whoIs(request), p = await inProject(me, body.project), id = uuid(body.id);
        if (p.owner_id !== me) { throw new Refused(403, 'Only the person who runs the session can remove people.'); }
        if (id === me) { throw new Refused(400, 'Use Leave to leave the session yourself.'); }
        await leaveProject(p.id, id, true);
        wakeProject(p.id);
        return { ok: true };
    },
    '/invite': async (request, body) => {
        const me = await whoIs(request), p = await inProject(me, body.project), ids = uuids(body.ids, MAX_MEMBERS);
        limit(me, 'invite', 30);
        const sent = await q(`INSERT INTO xc_invites (project_id, from_id, to_id) SELECT $1, $2, a.id FROM accounts a
            WHERE a.id = ANY($3::uuid[]) AND a.id <> $2 AND NOT EXISTS (SELECT 1 FROM xc_members m WHERE m.project_id = $1 AND m.account_id = a.id AND NOT m.booted)
            ON CONFLICT (project_id, to_id) DO UPDATE SET from_id = $2, created_at = now() RETURNING to_id`, [p.id, me, ids]);
        await news(sent.map((r) => r.to_id)); wakeAccounts(sent.map((r) => r.to_id));
        return { sent: sent.length };
    },
    '/invite/list': async (request, body) => {
        const me = await whoIs(request), p = await inProject(me, body.project);
        limit(me, 'invites', 60);
        return { people: await q(`SELECT a.id, a.name, ${PIC}::float8 AS pic FROM xc_invites i JOIN accounts a ON a.id = i.to_id WHERE i.project_id = $1 ORDER BY i.created_at`, [p.id]) };
    },
    '/invite/cancel': async (request, body) => {
        const me = await whoIs(request), p = await inProject(me, body.project), id = uuid(body.id);
        const gone = await q('DELETE FROM xc_invites WHERE project_id = $1 AND to_id = $2 RETURNING 1', [p.id, id]);
        if (gone.length) { await news([id]); wakeAccounts([id]); }
        return { ok: true };
    },
    '/invite/answer': async (request, body) => {
        const me = await whoIs(request), id = uuid(body.id);
        const project = await tx(async (c) => {
            const row = (await c.query('DELETE FROM xc_invites WHERE id = $1 AND to_id = $2 RETURNING project_id', [id, me])).rows[0];
            if (row && body.accept === true) {
                await c.query('SELECT 1 FROM xc_projects WHERE id = $1 FOR UPDATE', [row.project_id]);
                await addMember(c, row.project_id, me);
            }
            await news([me], c);
            return row ? row.project_id : null;
        });
        wakeAccounts([me]);
        if (!project) { throw new Refused(410, 'That invite is not open anymore.'); }
        wakeProject(project);
        return { project: body.accept === true ? project : null };
    },

    // the one-on-one chat with someone, made the first time
    '/chat/open': async (request, body) => {
        const me = await whoIs(request), id = uuid(body.id);
        limit(me, 'open', 30);
        if (id === me || !(await account(id))) { throw new Refused(404, 'That person was not found.'); }
        const chat = await tx(async (c) => {
            await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7))', [[me, id].sort().join()]);   // both pressing Message at once still makes one chat
            const found = (await c.query(`SELECT chat_id FROM xc_chat_members GROUP BY chat_id HAVING count(*) = 2 AND bool_and(account_id IN ($1, $2)) ORDER BY max(joined_at) DESC LIMIT 1`, [me, id])).rows[0];
            if (found) { return found.chat_id; }
            const made = (await c.query('INSERT INTO xc_chats (owner_id) VALUES ($1) RETURNING id', [me])).rows[0].id;
            await c.query('INSERT INTO xc_chat_members (chat_id, account_id) VALUES ($1, $2), ($1, $3)', [made, me, id]);
            await news([me, id], c);
            return made;
        });
        wakeAccounts([me, id]);
        return { chat };
    },
    '/chat/add': async (request, body) => {
        const me = await whoIs(request), ids = uuids(body.ids, MAX_CHAT);
        limit(me, 'add', 30);
        const people = await tx(async (c) => {
            await lockChat(c, body.chat);
            const chat = await inChat(me, body.chat, c);
            if (chat.people.length + ids.length > MAX_CHAT) { throw new Refused(409, `A chat holds up to ${MAX_CHAT} people.`); }
            // people added later only see what is said from then on
            const added = (await c.query(`INSERT INTO xc_chat_members (chat_id, account_id, since, seen) SELECT $1, a.id, z.top, z.top FROM accounts a, (SELECT coalesce(max(id), 0) AS top FROM xc_messages WHERE chat_id = $1) z
                WHERE a.id = ANY($2::uuid[]) ON CONFLICT DO NOTHING RETURNING account_id`, [chat.id, ids])).rows.map((r) => r.account_id);
            for (const id of added) { await say(c, chat.id, id, 'was added', true); }
            const all = [...chat.people, ...added];
            await news(all, c);
            return all;
        });
        wakeAccounts(people);
        return { ok: true };
    },
    '/chat/name': async (request, body) => {
        const me = await whoIs(request), chat = await inChat(me, body.chat);
        limit(me, 'name', 20);
        await q('UPDATE xc_chats SET name = $2 WHERE id = $1', [chat.id, line(body.name, 40)]);
        await news(chat.people); wakeAccounts(chat.people);
        return { ok: true };
    },
    '/chat/boot': async (request, body) => {
        const me = await whoIs(request), id = uuid(body.id);
        const people = await tx(async (c) => {
            await lockChat(c, body.chat);
            const chat = await inChat(me, body.chat, c);
            if (chat.owner_id !== me || chat.people.length < 3) { throw new Refused(403, 'Only the person who runs a group chat can remove people.'); }
            if (id === me || !chat.people.includes(id)) { throw new Refused(400, 'That person is not in this chat.'); }
            await dropFromChat(c, chat.id, id, 'was removed');
            await news(chat.people, c);
            return chat.people;
        });
        wakeAccounts(people);
        return { ok: true };
    },
    '/chat/leave': async (request, body) => {
        const me = await whoIs(request);
        const people = await tx(async (c) => {
            await lockChat(c, body.chat);
            const chat = await inChat(me, body.chat, c);
            await dropFromChat(c, chat.id, me, chat.people.length === 2 ? 'ended the conversation' : 'left');
            await news(chat.people, c);
            return chat.people;
        });
        wakeAccounts(people);
        return { ok: true };
    },
    '/chat/send': async (request, body) => {
        const me = await whoIs(request), chat = await inChat(me, body.chat);
        limit(me, 'message', 60);
        const text = typeof body.text === 'string' ? body.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, MAX_TEXT) : '';
        if (!text) { throw new Refused(400, 'Type a message first.'); }
        if (chat.people.length < 2) { throw new Refused(409, 'This conversation has ended.'); }
        const made = (await say(pool, chat.id, me, text)).rows[0];
        await q('UPDATE xc_chat_members SET seen = greatest(seen, $3) WHERE chat_id = $1 AND account_id = $2', [chat.id, me, made.id]);
        await news(chat.people); wakeAccounts(chat.people);
        return made;
    },
    '/chat/messages': async (request, body) => {
        const me = await whoIs(request), chat = await inChat(me, body.chat), after = Number(body.after) || 0;
        const rows = await q(`SELECT * FROM (SELECT l.id::float8 AS id, l.from_id AS "from", a.name, ${PIC}::float8 AS pic, l.body, l.note, extract(epoch FROM l.created_at)::float8 * 1000 AS at
            FROM xc_messages l JOIN accounts a ON a.id = l.from_id WHERE l.chat_id = $1 AND l.id > greatest($2, (SELECT since FROM xc_chat_members WHERE chat_id = $1 AND account_id = $3)) ORDER BY l.id DESC LIMIT $4) z ORDER BY id`, [chat.id, after, me, HISTORY]);
        return { messages: rows };
    },
    '/chat/seen': async (request, body) => {
        const me = await whoIs(request);
        const moved = await q('UPDATE xc_chat_members SET seen = $3 WHERE chat_id = $1 AND account_id = $2 AND seen < $3 RETURNING 1', [uuid(body.chat), me, Math.floor(Number(body.id)) || 0]);
        if (moved.length) { await news([me]); wakeAccounts([me]); }
        return { ok: true };
    },

    // voice calls: the sound goes straight between the tablets (WebRTC). The server only says who is in the call and passes on the setup
    '/call/join': async (request, body) => {
        const me = await whoIs(request), dev = device(body.dev);
        limit(me, 'call', 30);
        const [chat, peers] = await tx(async (c) => {
            await lockChat(c, body.chat);
            const chat = await inChat(me, body.chat, c);
            await c.query(`DELETE FROM xc_calls WHERE chat_id = $1 AND (account_id = $2 OR last_seen < now() - interval '35 seconds')`, [chat.id, me]);
            const peers = (await c.query('SELECT account_id AS id, dev FROM xc_calls WHERE chat_id = $1', [chat.id])).rows;
            if (peers.length >= MAX_CALL) { throw new Refused(409, `A voice call holds up to ${MAX_CALL} people.`); }
            await c.query('INSERT INTO xc_calls (chat_id, account_id, dev) VALUES ($1, $2, $3)', [chat.id, me, dev]);
            if (!peers.length) { await say(c, chat.id, me, 'started a voice call', true); }
            await news(chat.people, c);
            return [chat, peers];
        });
        wakeAccounts(chat.people);
        return { peers };
    },
    '/call/ping': async (request, body) => {
        const me = await whoIs(request), chat = await inChat(me, body.chat), dev = device(body.dev);
        const mine = await q('UPDATE xc_calls SET last_seen = now() WHERE chat_id = $1 AND account_id = $2 AND dev = $3 RETURNING 1', [chat.id, me, dev]);
        const gone = await q(`DELETE FROM xc_calls WHERE chat_id = $1 AND last_seen < now() - interval '35 seconds' RETURNING 1`, [chat.id]);
        if (gone.length) { await news(chat.people); wakeAccounts(chat.people); }
        return { on: mine.length > 0 };
    },
    '/call/leave': async (request, body) => {
        const me = await whoIs(request), chat = await inChat(me, body.chat);
        await q('DELETE FROM xc_calls WHERE chat_id = $1 AND account_id = $2 AND dev = $3', [chat.id, me, device(body.dev)]);
        await news(chat.people); wakeAccounts(chat.people);
        return { ok: true };
    },
    '/call/signal': async (request, body) => {
        const me = await whoIs(request), chat = await inChat(me, body.chat), to = uuid(body.to), dev = device(body.dev);
        limit(me, 'signal', 600);
        const data = JSON.stringify(body.data || null);
        if (data.length > 20000) { throw new Refused(413, 'That is too big.'); }
        const both = await q('SELECT account_id AS id, dev FROM xc_calls WHERE chat_id = $1 AND account_id IN ($2, $3)', [chat.id, me, to]);
        const target = both.find((r) => r.id === to);
        if (!target || !both.some((r) => r.id === me && r.dev === dev)) { throw new Refused(409, 'That person is not in the call.'); }
        await q('INSERT INTO xc_signals (to_id, to_dev, body) VALUES ($1, $2, $3)', [to, target.dev, JSON.stringify({ chat: chat.id, from: me, dev, data: body.data })]);
        wakeAccounts([to]);
        return { ok: true };
    }
};

// Any page may call this server: nothing is trusted from cookies, only from a token that the app has to send.
const HEADERS = {
    'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400',
    'cache-control': 'no-store', 'content-type': 'application/json', 'x-content-type-options': 'nosniff'
};
const reply = (status, data) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: HEADERS });

export default {
    async fetch(request) {
        if (request.method === 'OPTIONS') { return reply(204); }
        try {
            const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
            if (!process.env.DATABASE_URL) { throw new Error('DATABASE_URL is missing'); }
            await prepare();
            if (request.method === 'GET' && path === '/health') {
                await look(NOBODY, 'health00', NOBODY, { news: null, signal: 0, since: null, members: '' });   // the queries for news also work on this database
                return reply(200, { ok: true, news: true });
            }
            const route = request.method === 'POST' && Object.hasOwn(routes, path) ? routes[path] : null;
            if (!route) { throw new Refused(404, 'Not found.'); }
            if (Number(request.headers.get('content-length')) > MAX_BODY) { throw new Refused(413, 'That is too big.'); }
            const text = await request.text();
            if (text.length > MAX_BODY) { throw new Refused(413, 'That is too big.'); }
            let body = {};
            try { body = text ? JSON.parse(text) : {}; } catch { body = null; }
            if (!body || typeof body !== 'object') { throw new Refused(400, 'That request could not be read.'); }
            return reply(200, await route(request, body));
        } catch (error) {
            if (error instanceof Refused) { return reply(error.status, { error: error.message }); }
            console.error('collab server:', error.message);   // never logs what people sent
            return reply(500, { error: 'The collaboration server had a problem. Try again in a minute.' });
        }
    }
};
