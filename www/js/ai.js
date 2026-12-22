/* Edge AI: the chat beside the drawing (and in the Chemistry window), powered by Claude.
   The chat goes to the Edge AI server (server/), which holds the Claude key and the usage limits. Claude answers with text
   and with tool calls; the tools run here on the open drawing (ai-tools.js), and their results go back until it is done.
   People sign in with an email address (Firebase Authentication), because each person has their own usage. */
(function () {
    'use strict';
    var A = window.EdgeCAD, UI = A.ui, I = window.ICONS, U = A.usage, T = A.aiTools, h = UI.h;
    var CFG = window.EDGE_AI || {}, AI = A.ai = { live: !!(CFG.server && CFG.firebaseKey) };
    if (!AI.live) return; // not set up yet: the panel keeps its "coming soon" page
    U.live = true;
    var SERVER = String(CFG.server).replace(/\/+$/, ''), KEY = 'edgecad.ai';
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

    // ================= account =================
    var me = null; // { email, refresh, token, until, verified }
    try { me = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { me = null; }
    if (me && !me.refresh) me = null;
    function saveMe() { try { if (me) localStorage.setItem(KEY, JSON.stringify(me)); else localStorage.removeItem(KEY); } catch (e) { /* storage blocked: signed in until the app closes */ } }
    var WORDS = {
        EMAIL_EXISTS: 'That email already has an account. Tap Sign in instead.', INVALID_LOGIN_CREDENTIALS: 'That email or password is not right.', EMAIL_NOT_FOUND: 'That email or password is not right.', INVALID_PASSWORD: 'That email or password is not right.',
        INVALID_EMAIL: 'Check the email address.', MISSING_EMAIL: 'Enter your email address.', MISSING_PASSWORD: 'Enter your password.', WEAK_PASSWORD: 'Use a password with at least 6 characters.', PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'Use a longer password with letters and numbers.',
        TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many tries. Wait a few minutes and try again.', USER_DISABLED: 'This account has been turned off.', OPERATION_NOT_ALLOWED: 'Email sign-in is not turned on in Firebase yet.'
    };
    async function google(url, body, form) {
        var r, d;
        try { r = await fetch(url + '?key=' + encodeURIComponent(CFG.firebaseKey), { method: 'POST', headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' }, body: form ? new URLSearchParams(body).toString() : JSON.stringify(body) }); d = await r.json(); }
        catch (e) { throw new Error('No connection. Check the internet and try again.'); }
        if (!r.ok) { var c = String(d.error && d.error.message || '').split(' ')[0], x = new Error(WORDS[c] || 'Sign-in did not work. Try again.'); x.code = c; throw x; }
        return d;
    }
    var acct = function (what, body) { return google('https://identitytoolkit.googleapis.com/v1/accounts:' + what, body); };
    function claims(tok) { try { return JSON.parse(decodeURIComponent(escape(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return {}; } }
    function setToken(id, refresh, secs) { var c = claims(id); me = { email: c.email || (me && me.email) || '', refresh: refresh, token: id, until: Date.now() + (+secs || 3600) * 1000, verified: !!c.email_verified, pro: me ? me.pro : undefined }; saveMe(); }
    async function token(force) {
        if (!me) throw signinError();
        if (force || !me.token || me.until - Date.now() < 120000) {
            try { var d = await google('https://securetoken.googleapis.com/v1/token', { grant_type: 'refresh_token', refresh_token: me.refresh }, true); setToken(d.id_token, d.refresh_token, d.expires_in); }
            catch (e) { if (e.code) { signOut(); throw signinError(); } throw e; }
        }
        return me.token;
    }
    function signinError() { var e = new Error('Please sign in again.'); e.code = 'signin'; return e; }
    async function signIn(email, password, create) {
        var d = await acct(create ? 'signUp' : 'signInWithPassword', { email: email, password: password, returnSecureToken: true });
        setToken(d.idToken, d.refreshToken, d.expiresIn);
        if (!me.verified && create) await acct('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: me.token });
    }
    function signOut() { if (busy) stop(); me = null; saveMe(); newChat(); U.sync({ hour: { percent: 0, resetsAt: 0 }, week: { percent: 0, resetsAt: 0 } }); render(); }
    async function api(method, path, body, signal) {
        for (var again = false; ; again = true) {
            var r;
            try { r = await fetch(SERVER + path, { method: method, signal: signal, headers: { authorization: 'Bearer ' + await token(again), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); }
            catch (e) { if (e.code || (signal && signal.aborted)) throw e; var off = new Error('Edge AI can’t be reached. Check the internet and try again.'); off.code = 'offline'; throw off; }
            if (r.ok) return r;
            var d = {}; try { d = (await r.json()).error || {}; } catch (e) { /* not from our server */ }
            if (r.status === 401 && !again) continue; // the sign-in may just have run out
            if (d.usage) U.sync(d.usage);
            if (d.code === 'pro' && me) { me.pro = false; saveMe(); }
            if (d.code === 'verify') { me.verified = false; saveMe(); render(); }
            var x = new Error(d.message || 'Edge AI had a problem. Try again.'); x.code = d.code || 'server'; throw x;
        }
    }
    // usage and the plan. Edge AI is for Edge CAD Pro, bought on sozin-x.com with the same account
    function setPlan(p) { if (!me || !p) return; var was = me.pro; me.pro = !!p.pro; saveMe(); if (was !== me.pro && !busy) render(); }
    function refreshUsage() { if (me && me.verified) return api('GET', '/usage').then(function (r) { return r.json(); }).then(function (d) { U.sync(d.usage); setPlan(d.plan); }).catch(function (e) { if (me && me.pro === undefined) { me.pro = false; render(); } }); }

    // ================= Markdown (only what Claude is asked to use; everything is escaped first) =================
    var CITE = /\u0001(\d+)\u0002/g;
    function inline(s, src) {
        var codes = [];
        s = s.replace(/`([^`\n]+)`/g, function (m, c) { codes.push(c); return '\u0003' + (codes.length - 1) + '\u0003'; });
        s = esc(s).replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
            .replace(/\*\*([^\n]+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^\s*][^*\n]*?)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>');
        s = s.replace(CITE, function (m, n) { var c = src[n - 1]; return c ? '<a class="AI_Cite" href="' + esc(c.url) + '" title="' + esc(c.title || c.url) + '" target="_blank" rel="noopener noreferrer">' + n + '</a>' : ''; });
        return s.replace(/\u0003(\d+)\u0003/g, function (m, n) { return '<code>' + esc(codes[n]) + '</code>'; });
    }
    function markdown(text, src) {
        var L = text.replace(/\r/g, '').split('\n'), out = '', i = 0, cells = function (l) { return l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(function (c) { return c.trim().replace(/\\\|/g, '|'); }); };
        while (i < L.length) {
            var l = L[i], m;
            if (/^\s*```/.test(l)) { var code = []; i++; while (i < L.length && !/^\s*```/.test(L[i])) code.push(L[i++]); i++; out += '<pre>' + esc(code.join('\n')) + '</pre>'; continue; }
            if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { out += '<h4>' + inline(m[2], src) + '</h4>'; i++; continue; }
            if (/\|/.test(l) && i + 1 < L.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(L[i + 1]) && /-/.test(L[i + 1])) {
                var head = cells(l), rows = ''; i += 2;
                while (i < L.length && /\|/.test(L[i]) && L[i].trim()) { rows += '<tr>' + cells(L[i]).map(function (c) { return '<td' + (/^[^a-z]*\d[\d.,\s–-]*[^\s\d]{0,4}$/i.test(c) ? ' class="Num"' : '') + '>' + inline(c, src) + '</td>'; }).join('') + '</tr>'; i++; }
                out += '<div class="AI_Table"><table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c, src) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>'; continue;
            }
            if ((m = /^\s*([-*•]|\d+[.)])\s+/.exec(l))) {
                var num = /\d/.test(m[1]), items = '', re = /^(\s*)([-*•]|\d+[.)])\s+(.*)/, start = parseInt(m[1], 10);
                while (i < L.length && (m = re.exec(L[i])) && (/\d/.test(m[2]) === num || m[1].length > 1)) { var t = m[3], deep = m[1].length > 1; i++; while (i < L.length && /^\s{2,}\S/.test(L[i]) && !re.test(L[i])) t += ' ' + L[i++].trim(); items += '<li' + (deep ? ' class="Deep"' : '') + '>' + inline(t, src) + '</li>'; }
                out += num ? '<ol start="' + (start || 1) + '">' + items + '</ol>' : '<ul>' + items + '</ul>'; continue;
            }
            if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { out += '<hr>'; i++; continue; }
            if (!l.trim()) { i++; continue; }
            var p = []; do { p.push(L[i++]); } while (i < L.length && L[i].trim() && !/^(\s*```|#{1,6}\s|\s*([-*•]|\d+[.)])\s)/.test(L[i]) && !(/\|/.test(L[i]) && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] || '')));
            out += '<p>' + p.map(function (x) { return inline(x, src); }).join('<br>') + '</p>';
        }
        return out;
    }
    AI.markdown = markdown;

    // ================= the conversation =================
    var turns = [], container = null, busy = null, lastTokens = 0, photo = null;
    // turns: [{ messages: [...as Claude needs them...], said: what the person wrote, answer: Claude's words }]
    function history() { return turns.reduce(function (a, t) { return a.concat(t.messages); }, []); }
    // a finished turn as plain words: for turns that were cut short, and to shorten a long chat. Claude can read the drawing again.
    function plain(t, note) {
        var a = (t.answer || '').replace(CITE, '').trim();
        if (note) a += (a ? '\n\n' : '') + '[' + note + ']';
        t.messages = [{ role: 'user', content: [{ type: 'text', text: t.said }] }, { role: 'assistant', content: [{ type: 'text', text: a || '[Done.]' }] }];
    }
    function newChat() { if (busy) stop(); turns = []; container = null; lastTokens = 0; photo = null; if (view.log) { view.log.innerHTML = ''; hello(); showPhoto(); } }

    // reads one streamed answer; ui gets the pieces as they come
    async function listen(r, ui) {
        var rd = r.body.getReader(), dec = new TextDecoder(), buf = '', out = { content: [], stop: null }, json = {}, over = false;
        var take = function (d) {
            var b = out.content[d.index];
            switch (d.type) {
                case 'content_block_start': b = out.content[d.index] = d.content_block; if (b.type === 'tool_use' || b.type === 'server_tool_use') json[d.index] = ''; ui.start(b, d.index); break;
                case 'content_block_delta':
                    var x = d.delta; if (!b) break;
                    if (x.type === 'text_delta') { b.text += x.text; ui.text(x.text); }
                    else if (x.type === 'input_json_delta') json[d.index] = (json[d.index] || '') + x.partial_json;
                    else if (x.type === 'thinking_delta') { if (b.thinking != null) b.thinking += x.thinking || ''; }
                    else if (x.type === 'signature_delta') b.signature = (b.signature || '') + x.signature;
                    else if (x.type === 'citations_delta') { (b.citations = b.citations || []).push(x.citation); ui.cite(x.citation); }
                    break;
                case 'content_block_stop': if (b && json[d.index] != null) { if (json[d.index]) { try { b.input = JSON.parse(json[d.index]); } catch (e) { b.broken = true; } } ui.ready(b); } break;
                case 'message_start': var u = d.message.usage || {}; lastTokens = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); if (d.message.container) container = d.message.container.id; break;
                case 'message_delta': if (d.delta.stop_reason) out.stop = d.delta.stop_reason; if (d.delta.container) container = d.delta.container.id; break;
                case 'message_stop': over = true; break;
                case 'error': throw new Error(d.error && d.error.type === 'edge' ? d.error.message : 'Claude had a problem. Try again.');
            }
        };
        for (;;) {
            var n = await rd.read(); if (n.done) break;
            buf += dec.decode(n.value, { stream: true });
            for (var i; (i = buf.indexOf('\n\n')) >= 0;) {
                var ev = buf.slice(0, i), name = /^event: (.*)$/m.exec(ev), data = /^data: (.*)$/m.exec(ev); buf = buf.slice(i + 2);
                if (!data) continue;
                var d = JSON.parse(data[1]);
                if (name && name[1] === 'edge_start') out.model = d.model, ui.model(d.label);
                else if (name && name[1] === 'edge_usage') U.sync(d);
                else take(d);
            }
        }
        if (!over) throw new Error('The connection was lost.');
        out.content = out.content.filter(function (b) { return b && !(b.type === 'text' && !b.text); });
        return out;
    }

    async function ask(text) {
        text = (text || '').trim();
        if (busy || (!text && !photo)) return;
        if (U.blocked()) { U.open(); return; }
        if (lastTokens > 120000) { turns = turns.slice(-12); turns.forEach(function (t) { plain(t); }); container = null; }
        var ctl = new AbortController(), pic = photo, doc = A.doc, undo0 = doc.undo.length; busy = ctl; photo = null; showPhoto();
        var turn = { said: text || 'Look at this photo.', answer: '', messages: [] }, ui = bubble(turn, pic), model = A.settings.aiModel || 'auto', steps = 0, again = false;
        var content = [{ type: 'text', text: '<edge_cad_context>' + JSON.stringify(T.context()) + '</edge_cad_context>' }];
        if (pic) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: pic.split(',')[1] } });
        content.push({ type: 'text', text: turn.said });
        turn.messages.push({ role: 'user', content: content });
        turns.push(turn); T.edited = false; setBusy(true);
        var note = null;
        try {
            for (;;) {
                if (++steps > 40) { note = 'Stopped after 40 steps.'; ui.note('That was a lot of steps, so I stopped here. Say “continue” to go on.'); break; }
                var r;
                try { r = await api('POST', '/chat', { messages: history(), model: model, caps: T.names, container: container || undefined }, ctl.signal); }
                catch (e) {
                    if (e.code === 'busy' && steps === 1 && !again) { again = true; steps--; await new Promise(function (z) { setTimeout(z, 1500); }); if (ctl.signal.aborted) throw e; continue; }
                    if (e.code === 'history' && steps === 1 && turns.length > 1 && !again) { again = true; steps--; turns.slice(0, -1).forEach(function (t) { plain(t); }); container = null; continue; }
                    throw e;
                }
                var out = await listen(r, ui);
                if (out.model) model = out.model; // the same model for the whole turn
                if (!out.content.length) out.content.push({ type: 'text', text: '[Done.]' });
                var calls = out.content.filter(function (b) { return b.type === 'tool_use'; });
                if (out.stop === 'refusal') { note = 'Declined.'; if (!turn.answer) ui.note('Edge AI can’t help with that one.'); break; }
                if (out.stop === 'max_tokens' || out.stop === 'model_context_window_exceeded' || calls.some(function (b) { return b.broken; })) { note = 'This answer was cut off because it was too long.'; ui.note('That answer was too long and got cut off. Say “continue”, or ask for it in smaller parts.'); break; }
                turn.messages.push({ role: 'assistant', content: out.content });
                if (out.stop === 'pause_turn') continue;
                if (!calls.length) break;
                var results = [];
                for (var k = 0; k < calls.length; k++) {
                    if (ctl.signal.aborted) throw new Error('stopped');
                    var res = A.doc === doc ? await T.run(calls[k].name, calls[k].input, ctl.signal) : { content: 'The person switched to another drawing (' + A.doc.name + '), so this was not done. Stop and tell them.', is_error: true };
                    ui.done(calls[k], res);
                    results.push(Object.assign({ type: 'tool_result', tool_use_id: calls[k].id }, res));
                }
                if (ctl.signal.aborted) throw new Error('stopped');
                turn.messages.push({ role: 'user', content: results });
            }
        } catch (e) {
            if (ctl.signal.aborted) { note = 'The person stopped this answer.'; ui.note('Stopped.'); }
            else {
                console.warn('Edge AI', e); note = 'This answer was interrupted.';
                ui.note(e.message, e.code === 'limit' ? ['See usage', U.open] : e.code === 'pro' ? ['See details', render] : null);
                if (e.code === 'history') container = null;
            }
        }
        if (note) plain(turn, note + (T.edited ? ' Changes already made are still in the drawing.' : ''));
        busy = null; setBusy(false);
        ui.end(T.edited && A.doc === doc && doc.undo.length > undo0 ? { doc: doc, from: undo0, to: doc.undo.length } : null);
    }
    function stop() { if (busy) busy.abort(); }
    AI.ask = ask; AI.stop = stop; AI.newChat = newChat;

    // ================= the panel =================
    var view = {}, root = h('div', { class: 'AI_Root' }), home = null;
    var btn = function (ic, title, fn, cls) { return h('button', { class: cls || 'Icon_Button Small', title: title, 'aria-label': title, html: I[ic] || '', onclick: fn }); };
    AI.mount = function (el) { // move the chat into another window
        var head = el.querySelector('.Ch_AI_Head'); el.innerHTML = ''; if (head) el.appendChild(head);
        el.appendChild(root); bottom(true);
    };
    AI.unmount = function () { if (home) { home.appendChild(root); bottom(true); } };

    function render() {
        root.innerHTML = ''; view = {};
        $('#aiNew').hidden = $('#aiMe').hidden = !me;
        if (!me) root.appendChild(signInPage()); else if (!me.verified) root.appendChild(verifyPage());
        else if (me.pro === undefined) root.appendChild(h('div', { class: 'AI_Sign' }, [h('p', { text: 'Checking your plan…' })]));
        else if (!me.pro) root.appendChild(proPage()); else chatPage();
    }
    function field(type, label, auto) { var i = h('input', { type: type, placeholder: label, 'aria-label': label, autocomplete: auto, autocapitalize: 'off', spellcheck: 'false' }); i.addEventListener('keydown', function (e) { e.stopPropagation(); }); return i; }
    function signInPage() {
        var mail = field('email', 'Email', 'username'), pass = field('password', 'Password', 'current-password'), say = h('p', { class: 'AI_Say', role: 'status' }), bs = [];
        var go = function (what) {
            return async function () {
                say.className = 'AI_Say'; say.textContent = ''; bs.forEach(function (b) { b.disabled = true; });
                try {
                    if (what === 'forgot') { await acct('sendOobCode', { requestType: 'PASSWORD_RESET', email: mail.value.trim() }); say.textContent = 'If that email has an account, a link to set a new password is on its way.'; }
                    else { await signIn(mail.value.trim(), pass.value, what === 'create'); render(); refreshUsage(); }
                } catch (e) { say.className = 'AI_Say Bad'; say.textContent = e.message; }
                bs.forEach(function (b) { b.disabled = false; });
            };
        };
        bs = [h('button', { class: 'Button Primary', type: 'submit', text: 'Sign in' }), h('button', { class: 'Button', type: 'button', text: 'Create account', onclick: go('create') }), h('button', { class: 'AI_Link', type: 'button', text: 'Forgot password?', onclick: go('forgot') })];
        var f = h('form', { class: 'AI_Sign' }, [h('h3', { text: 'Sign in to Edge AI' }), h('p', { text: 'Draw, simulate, research, estimate and check your designs with Claude. It is part of Edge CAD Pro.' }), mail, pass, h('div', { class: 'AI_Row' }, bs.slice(0, 2)), bs[2], say,
            h('p', { class: 'AI_Fine', text: 'When you send a message, it goes to Claude (made by Anthropic) with the parts of your drawing it needs. AI can make mistakes: check important work.' })]);
        f.addEventListener('submit', function (e) { e.preventDefault(); go('in')(); });
        return f;
    }
    function verifyPage() {
        var say = h('p', { class: 'AI_Say', role: 'status' });
        var tell = function (t, bad) { say.className = 'AI_Say' + (bad ? ' Bad' : ''); say.textContent = t; };
        return h('div', { class: 'AI_Sign' }, [h('h3', { text: 'Confirm your email' }), h('p', { text: 'Open the link we sent to ' + me.email + ', then come back here. It may be in your spam folder.' }),
            h('div', { class: 'AI_Row' }, [
                h('button', { class: 'Button Primary', text: 'I’ve confirmed it', onclick: async function () { try { await token(true); if (me.verified) { render(); refreshUsage(); } else tell('Not confirmed yet. Open the link in the email first.', true); } catch (e) { tell(e.message, true); } } }),
                h('button', { class: 'Button', text: 'Send it again', onclick: async function () { try { await acct('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: await token() }); tell('Sent.'); } catch (e) { tell(e.message, true); } } })]),
            h('button', { class: 'AI_Link', text: 'Use a different email', onclick: signOut }), say]);
    }
    function proPage() { // Google Play: an app may say Pro is sold on the website, but must not link there or sell it here another way
        var say = h('p', { class: 'AI_Say', role: 'status' });
        return h('div', { class: 'AI_Sign' }, [h('h3', { text: 'Edge AI is part of Edge CAD Pro' }), h('p', { text: 'Go to our website to upgrade to Pro. Then use Edge AI here with the same account: ' + me.email }),
            h('div', { class: 'AI_Row' }, [h('button', { class: 'Button Primary', text: 'Check again', onclick: async function () {
                say.className = 'AI_Say'; say.textContent = 'Checking…';
                try { var d = await (await api('POST', '/sync', {})).json(); if (d.plan.pro) setPlan(d.plan); else { say.className = 'AI_Say Bad'; say.textContent = /past_due|unpaid/.test(d.plan.status) ? 'Your last Pro payment did not go through. Update your card on our website.' : 'This account does not have Pro yet.'; } }
                catch (e) { say.className = 'AI_Say Bad'; say.textContent = e.message; }
            } })]), say, h('p', { class: 'AI_Fine', text: 'Drawing, physics and particle simulations stay free.' })]);
    }
    function chatPage() {
        view.log = h('div', { class: 'AI_Log' });
        view.pic = h('div', { class: 'AI_Pic', hidden: true });
        view.text = h('textarea', { class: 'Ch_Input AI_Text', rows: '2', placeholder: 'Ask Edge AI to draw, simulate, research…', 'aria-label': 'Message Edge AI' });
        view.text.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
        view.text.addEventListener('input', grow);
        view.send = btn('send', 'Send', function () { if (busy) stop(); else submit(); }, 'Ch_Send AI_Send');
        var file = h('input', { type: 'file', accept: 'image/*', hidden: true });
        file.addEventListener('change', function () { if (file.files[0]) loadPhoto(file.files[0]); file.value = ''; });
        var model = h('select', { class: 'AI_Model', title: 'Which Claude model answers', 'aria-label': 'Claude model' }, [['auto', 'Auto'], ['sonnet', 'Sonnet 5.6 · fast'], ['opus', 'Opus 5.6 · deep']].map(function (m) { return h('option', { value: m[0], text: m[1] }); }));
        model.value = A.settings.aiModel || 'auto';
        model.addEventListener('change', function () { A.settings.aiModel = model.value; A.saveSettings(); });
        root.appendChild(view.log);
        root.appendChild(h('div', { class: 'AI_Compose' }, [view.pic, view.text, h('div', { class: 'AI_Tools' }, [file, btn('plus', 'Add a photo or a sketch', function () { file.click(); }), model, h('span', { class: 'AI_Gap' }), view.send])]));
        hello(); setBusy(!!busy); showPhoto();
    }
    function submit() { var t = view.text.value; if (busy || (!t.trim() && !photo)) return; if (U.blocked()) { U.open(); return; } view.text.value = ''; grow(); ask(t); }
    function grow() { view.text.style.height = 'auto'; view.text.style.height = Math.min(140, view.text.scrollHeight + 2) + 'px'; }
    function setBusy(on) { if (!view.send) return; view.send.innerHTML = on ? I.stop : I.send; view.send.title = on ? 'Stop' : 'Send'; view.send.setAttribute('aria-label', view.send.title); view.send.classList.toggle('Stop', on); }
    function loadPhoto(f) {
        var url = URL.createObjectURL(f), im = new Image();
        im.onload = function () { var k = Math.min(1, 1500 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); photo = c.toDataURL('image/jpeg', 0.85); URL.revokeObjectURL(url); showPhoto(); };
        im.onerror = function () { URL.revokeObjectURL(url); A.toast('That picture could not be opened', 'warn'); };
        im.src = url;
    }
    function showPhoto() { if (!view.pic) return; view.pic.hidden = !photo; view.pic.innerHTML = ''; if (photo) { view.pic.appendChild(h('img', { src: photo, alt: 'Your picture' })); view.pic.appendChild(btn('close', 'Remove the picture', function () { photo = null; showPhoto(); })); } }
    var IDEAS = [['Draw a bracket', 'Draw a wall bracket: 80 × 60 mm plate, 6 mm corner radius, four 6 mm mounting holes, with dimensions'], ['Crank and piston', 'Build a working crank, connecting rod and piston with joints, then test that it runs'], ['Boil water', 'Make a small tank with water over a burner and simulate it until it boils'], ['Estimate cost', 'Estimate what this drawing would cost to make'], ['Review my design', 'Review this drawing and tell me what to fix first']];
    function hello() {
        view.log.appendChild(h('div', { class: 'AI_Hello' }, [h('b', { text: 'What are you working on?' }), h('div', { class: 'Ch_Chips' }, IDEAS.map(function (x) { return h('button', { class: 'Ch_Chip', text: x[0], title: x[1], onclick: function () { view.text.value = x[1]; grow(); view.text.focus(); } }); }))]));
    }
    var stick = true;
    function bottom(force) { if (view.log && (force || stick)) view.log.scrollTop = view.log.scrollHeight; }

    // one question and its answer in the log
    function bubble(turn, pic) {
        var log = view.log, hi = log.querySelector('.AI_Hello'); if (hi) hi.remove();
        log.onscroll = function () { stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40; }; stick = true;
        log.appendChild(h('div', { class: 'Ch_Msg Me' }, [pic ? h('img', { src: pic, alt: 'Your picture' }) : null, h('div', { text: turn.said })]));
        var box = h('div', { class: 'AI_Bot' }), wait = h('div', { class: 'AI_Wait', role: 'status' }, [h('i'), h('span', { text: 'Thinking…' })]), cur = null, raf = 0, src = [], steps = {}, who = '';
        box.appendChild(wait); log.appendChild(box); bottom(true);
        var paint = function () { raf = 0; if (cur) { cur.el.innerHTML = markdown(cur.text, src); bottom(); } };
        var flush = function () { if (raf) { cancelAnimationFrame(raf); paint(); } };
        var put = function (el) { box.insertBefore(el, wait); bottom(); };
        var say = function (t) { wait.hidden = !t; if (t) wait.lastChild.textContent = t; bottom(); };
        var row = function (b) { var L = T.label(b.name, b.input), s = steps[b.id]; if (!s) { flush(); cur = null; s = steps[b.id] = h('div', { class: 'AI_Step' }, [h('i'), h('span')]); put(s); } s.lastChild.textContent = L[0]; return s; };
        return {
            model: function (l) { who = l; },
            start: function (b) {
                if (b.type === 'thinking' || b.type === 'redacted_thinking') say('Thinking…');
                else if (b.type === 'tool_use' || b.type === 'server_tool_use') { say(''); row(b); }
                else if (/_tool_result$/.test(b.type)) { var s = steps[b.tool_use_id], e = b.content && (/_error$/.test(b.content.type || '')); if (s) { s.className = 'AI_Step ' + (e ? 'Bad' : 'Ok'); if (s.dataset.after) s.lastChild.textContent = s.dataset.after; } say('Thinking…'); }
                else if (b.type === 'text' && b.text) this.text(b.text);
            },
            text: function (t) { say(''); if (!cur) { cur = { text: '', el: h('div', { class: 'AI_Md' }) }; put(cur.el); if (turn.answer) turn.answer += '\n\n'; } cur.text += t; turn.answer += t; if (!raf) raf = requestAnimationFrame(paint); },
            cite: function (c) {
                if (!c || !/^https?:\/\//.test(c.url || '') || !cur) return;
                var n = src.findIndex(function (s) { return s.url === c.url; }) + 1; if (!n) { src.push({ url: c.url, title: c.title }); n = src.length; }
                var mark = '\u0001' + n + '\u0002'; if (cur.text.slice(-mark.length) !== mark) { cur.text += mark; turn.answer += mark; } if (!raf) raf = requestAnimationFrame(paint);
            },
            ready: function (b) { var s = row(b), L = T.label(b.name, b.input); s.dataset.after = L[1]; },
            done: function (b, r) { var s = steps[b.id]; if (s) { s.className = 'AI_Step ' + (r.is_error ? 'Bad' : 'Ok'); s.lastChild.textContent = r.is_error ? 'Trying another way' : s.dataset.after; if (r.is_error) s.title = String(r.content); } say('Thinking…'); },
            note: function (t, act) { flush(); cur = null; put(h('div', { class: 'AI_Note' }, [h('span', { text: t }), act ? h('button', { class: 'AI_Link', text: act[0], onclick: act[1] }) : null])); },
            end: function (change) {
                flush(); wait.remove();
                Object.keys(steps).forEach(function (k) { if (!/Ok|Bad/.test(steps[k].className)) steps[k].className = 'AI_Step Bad'; });
                if (src.length) box.appendChild(h('details', { class: 'AI_Src' }, [h('summary', { text: src.length + ' source' + (src.length > 1 ? 's' : '') })].concat(src.map(function (s, i) { return h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: (i + 1) + '. ' + (s.title || s.url) }); }))));
                var acts = h('div', { class: 'AI_Acts' });
                if (change) acts.appendChild(h('button', { class: 'AI_Link', text: 'Undo changes', onclick: function () {
                    if (A.doc !== change.doc || change.doc.undo.length !== change.to) { A.toast('The drawing has changed since then. Use Undo to step back.', 'warn'); return; }
                    if (A.physics.active) A.physics.stop(); if (A.particleSim.active) A.particleSim.stop();
                    while (change.doc.undo.length > change.from) A.undo();
                    this.remove();
                } }));
                if (turn.answer) {
                    acts.appendChild(h('button', { class: 'AI_Link', text: 'Copy', onclick: function () { navigator.clipboard.writeText(turn.answer.replace(CITE, '')).then(function () { A.toast('Copied'); }, function () { A.toast('Copying is blocked here', 'warn'); }); } }));
                    acts.appendChild(h('button', { class: 'AI_Link', text: 'Report', title: 'Tell Sozin-X about a wrong or harmful answer', onclick: async function () {
                        var b = this, why = await UI.promptDialog('What is wrong with this answer?', '', 'Send report'); if (!why) return;
                        try { await api('POST', '/report', { reason: why, answer: turn.answer }); b.textContent = 'Reported'; b.disabled = true; } catch (e) { A.toast(e.message, 'warn'); }
                    } }));
                }
                if (who) acts.appendChild(h('span', { text: who }));
                box.appendChild(acts); bottom();
            }
        };
    }

    // ================= start =================
    function widen() { A.settings.aiWide = !A.settings.aiWide; A.saveSettings(); wide(); }
    function wide() { $('#right').classList.toggle('AI_Wide', !!A.settings.aiWide); $('#aiWide').title = A.settings.aiWide ? 'Smaller' : 'Bigger'; setTimeout(function () { if (A.canvas) A.resize(); }, 0); }
    function account(e) {
        UI.menu(e.currentTarget, [{ label: me ? me.email : '', disabled: true }, '-', { label: 'Usage', icon: 'usage', fn: U.open }, { label: 'Sign out', fn: signOut },
            { label: 'Delete account…', icon: 'trash', fn: async function () {
                if (!await UI.choiceDialog('Delete your Edge AI account?', 'Your sign-in is removed for good, and Edge CAD Pro is cancelled right away. Drawings on this tablet stay.', [{ label: 'Cancel', value: false }, { label: 'Delete account', value: true, primary: true }])) return;
                try { await api('POST', '/delete', {}); signOut(); A.toast('Account deleted'); } catch (err) { A.toast(err.message, 'warn'); }
            } }], { right: true });
    }
    function init() {
        home = $('#aiBody'); home.innerHTML = ''; home.dataset.done = '1'; home.classList.add('AI_Live'); home.appendChild(root);
        var acts = $('#aiHeader .Panel_Actions'), first = acts.firstChild;
        [['aiNew', 'plus', 'New chat', newChat], ['aiMe', 'user', 'Account', account], ['aiWide', 'expand', 'Bigger', widen]].forEach(function (x) { var b = btn(x[1], x[2], x[3]); b.id = x[0]; acts.insertBefore(b, first); });
        document.querySelectorAll('[data-act=show-ai]').forEach(function (b) { b.title = 'Edge AI'; var t = b.querySelector('.Pill_Tag, .Badge'); if (t) t.remove(); });
        render(); wide(); refreshUsage();
    }
    init();
})();
