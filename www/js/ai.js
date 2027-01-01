/* Xuan AI: the chat beside the drawing (and in the Chemistry window), powered by Claude.
   The chat goes to the Xuan AI server (server/), which holds the Claude key and the usage limits. Claude answers with text
   and with tool calls; the tools run here on the open drawing (ai-tools.js), and their results go back until it is done.
   People open it with their Pro key, which the Xuan CAD page on sozin-x.com shows to accounts with Xuan CAD Pro. The key is
   typed in the start window (splash.js) or here. Usage is counted for the account the key belongs to. */
(function () {
    'use strict';
    var A = window.EdgeCAD, UI = A.ui, I = window.ICONS, U = A.usage, T = A.aiTools, h = UI.h;
    var CFG = window.EDGE_AI || {}, AI = A.ai = { live: !!CFG.server };
    if (!AI.live) return; // not set up yet: the panel keeps its "coming soon" page
    U.live = true;
    var SERVER = String(CFG.server).replace(/\/+$/, ''), KEY = 'edgecad.ai';
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

    // ================= the Pro key =================
    var me = null; // { key, pro }
    try { me = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { me = null; }
    if (me && !me.key) me = null; // from before Pro keys
    function saveMe() { try { if (me) localStorage.setItem(KEY, JSON.stringify(me)); else localStorage.removeItem(KEY); } catch (e) { /* storage blocked: kept until the app closes */ } }
    async function send(key, method, path, body, signal) {
        var r;
        try { r = await fetch(SERVER + path, { method: method, signal: signal, headers: { authorization: 'Key ' + key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); }
        catch (e) { if (signal && signal.aborted) throw e; var off = new Error('Xuan AI can’t be reached. Check the internet and try again.'); off.code = 'offline'; throw off; }
        if (r.ok) return r;
        var d = {}; try { d = (await r.json()).error || {}; } catch (e) { /* not from our server */ }
        var x = new Error(d.message || 'Xuan AI had a problem. Try again.'); x.code = d.code || 'server'; x.usage = d.usage; throw x;
    }
    async function api(method, path, body, signal) {
        if (!me) { var no = new Error('Enter your Pro key first.'); no.code = 'key'; throw no; }
        try { return await send(me.key, method, path, body, signal); }
        catch (e) {
            if (e.usage) U.sync(e.usage);
            if (e.code === 'pro' && me) { me.pro = false; saveMe(); }
            if (e.code === 'key') dropKey('That Pro key does not work any more. Copy the new one from our website.');
            throw e;
        }
    }
    // is this key right, and does its account have Pro? Only then is it kept
    async function setKey(text) {
        var key = String(text || '').replace(/[^\w-]+/g, '').toUpperCase();
        if (key.replace(/^XUAN|-/g, '').length !== 25) throw new Error('That is not a whole Pro key. It looks like XUAN-A1B2C-… with five groups after XUAN.');
        var d = await (await send(key, 'GET', '/usage')).json();
        if (!d.plan.pro) throw new Error(/past_due|unpaid/.test(d.plan.status) ? 'This key is right, but the last Pro payment did not go through.' : 'This key is right, but its Pro plan has ended.');
        if (busy) stop();
        me = { key: key, pro: true }; U.tier = d.plan.tier || ''; U.sold = !!(d.more && d.more.open); saveMe(); U.sync(d.usage); render();
    }
    var why = '';
    function dropKey(text) { why = typeof text === 'string' ? text : ''; if (busy) stop(); me = null; saveMe(); newChat(); U.sync({ hour: { percent: 0, resetsAt: 0 }, week: { percent: 0, resetsAt: 0 } }); render(); }
    function setPlan(p) { if (!me || !p) return; var was = me.pro; me.pro = !!p.pro; U.tier = p.tier || ''; saveMe(); if (was !== me.pro && !busy) render(); }
    function refreshUsage() { if (!me) return Promise.resolve(); return api('GET', '/usage').then(function (r) { return r.json(); }).then(function (d) { U.sold = !!(d.more && d.more.open); U.sync(d.usage); setPlan(d.plan); }).catch(function () { /* offline: asked again with the next message */ }); }
    U.check = async function () { // asks the server to look for anything that was just bought
        var d = await (await api('POST', '/sync', {})).json(); if (!d.usage) d = Object.assign(await (await api('GET', '/usage')).json(), { plan: d.plan }); // a server from before usage packs
        U.sold = !!(d.more && d.more.open); setPlan(d.plan); U.sync(d.usage); return d;
    };
    AI.setKey = setKey; AI.refresh = refreshUsage;
    AI.state = function () { return !me ? 'none' : me.pro ? 'pro' : 'ended'; };
    AI.keyEnd = function () { return me ? me.key.slice(-5) : ''; };

    // the same field in the start window and in the panel
    AI.keyForm = function (cls, done) {
        var f, i = h('input', { type: 'text', class: 'Key_Input', placeholder: 'XUAN-', 'aria-label': 'Pro key', autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', maxlength: '60' });
        var b = h('button', { class: 'Button Primary', type: 'submit', text: 'Confirm' }), say = h('p', { class: 'AI_Say', role: 'status' });
        i.addEventListener('keydown', function (e) { e.stopPropagation(); });
        f = h('form', { class: cls }, [h('div', { class: 'Key_Row' }, [i, b]), say]);
        f.addEventListener('submit', async function (e) {
            e.preventDefault(); if (b.disabled) return;
            b.disabled = true; say.className = 'AI_Say'; say.textContent = 'Checking your key…';
            try { await setKey(i.value); i.blur(); if (done) done(); } catch (x) { say.className = 'AI_Say Bad'; say.textContent = x.message; }
            b.disabled = false;
        });
        return f;
    };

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
    var turns = [], container = null, busy = null, lastTokens = 0, photos = [], loading = 0, batch = 0, pasteT = 0, MAX_PICS = 4;
    // turns: [{ messages: [...as Claude needs them...], said: what the person wrote, answer: Claude's words }]
    function history() { return turns.reduce(function (a, t) { return a.concat(t.messages); }, []); }
    // a finished turn as plain words: for turns that were cut short, and to shorten a long chat. Claude can read the drawing again.
    function plain(t, note) {
        var a = (t.answer || '').replace(CITE, '').trim();
        if (note) a += (a ? '\n\n' : '') + '[' + note + ']';
        t.messages = [{ role: 'user', content: [{ type: 'text', text: t.said }] }, { role: 'assistant', content: [{ type: 'text', text: a || '[Done.]' }] }];
    }
    function pictures() { return JSON.stringify(history()).split('"type":"image"').length - 1; }
    function newChat() { if (busy) stop(); turns = []; container = null; lastTokens = 0; photos = []; loading = 0; batch++; if (view.log) { view.log.innerHTML = ''; hello(); showPhotos(); } }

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

    // given: the pictures of a question that is asked again; without it, the ones waiting in the box
    async function ask(text, given) {
        text = (text || '').trim();
        if (busy || (!given && loading) || (!text && !(given || photos).length)) return;
        if (U.blocked()) { U.open(); return; }
        turns.forEach(function (t) { if (t.resume) { t.resume = false; plain(t, 'This answer was interrupted.' + (t.edited ? KEPT : '')); } }); // nobody pressed Retry
        if (lastTokens > 120000) { turns = turns.slice(-12); turns.forEach(function (t) { plain(t); }); container = null; }
        var pics = given || photos; if (!given) { photos = []; showPhotos(); }
        // the server takes 30 pictures in one chat: the oldest turns that have some become plain words first
        for (var old = 0; old < turns.length && pictures() + pics.length > 20; old++) plain(turns[old]);
        var turn = { said: text || (pics.length > 1 ? 'Look at these pictures.' : 'Look at this picture.'), answer: '', messages: [], pics: pics, doc: A.doc, undo0: A.doc.undo.length, model: A.settings.aiModel || 'auto', steps: 0, edited: false, resume: false };
        turn.ui = bubble(turn, pics);
        var content = [{ type: 'text', text: '<xuan_cad_context>' + JSON.stringify(T.context()) + '</xuan_cad_context>' }];
        pics.forEach(function (p) { content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.split(',')[1] } }); });
        content.push({ type: 'text', text: turn.said });
        turn.messages.push({ role: 'user', content: content });
        turns.push(turn); await run(turn);
    }
    var KEPT = ' Changes already made are still in the drawing.', LOST = 'The connection was lost. Check the internet, then press Retry.';
    var dropped = function (e) { return e.code === 'offline' || (!e.code && (e instanceof TypeError || /connection was lost|network/i.test(e.message))); };
    // answers a turn, from the start or from the last step that came through
    async function run(turn) {
        var ctl = new AbortController(), ui = turn.ui, doc = turn.doc, note = null, again = false, redials = 0, waits = 0, asking = false, stopped = function () { if (ctl.signal.aborted) throw new Error('stopped'); };
        var pause = function (ms) { return new Promise(function (z) { setTimeout(z, ms); }).then(stopped); };
        busy = ctl; T.edited = turn.edited; setBusy(true);
        try {
            for (;;) {
                if (++turn.steps > 40) { note = 'Stopped after 40 steps.'; ui.note('That was a lot of steps, so I stopped here. Say “continue” to go on.'); break; }
                var out; asking = true; ui.mark();
                try { out = await listen(await api('POST', '/chat', { messages: history(), model: turn.model, caps: T.names, container: container || undefined }, ctl.signal), ui); stopped(); }
                catch (e) {
                    stopped();
                    if (e.code === 'busy' && waits < (redials ? 5 : 1) && (turn.steps === 1 || redials)) { waits++; turn.steps--; await pause(1500); continue; } // the server may still be closing the last one
                    if (e.code === 'history' && turn.steps === 1 && turns.length > 1 && !again) { again = true; turn.steps--; turns.slice(0, -1).forEach(function (t) { plain(t); }); container = null; continue; }
                    if (dropped(e) && !redials) { redials++; turn.steps--; ui.rewind(); ui.say('Connection lost. Trying again…'); await pause(1500); continue; } // once by itself, then the person decides
                    throw e;
                }
                asking = false; redials = 0; waits = 0;
                if (out.model) turn.model = out.model; // the same model for the whole turn
                if (!out.content.length) out.content.push({ type: 'text', text: '[Done.]' });
                var calls = out.content.filter(function (b) { return b.type === 'tool_use'; });
                if (out.stop === 'refusal') { note = 'Declined.'; if (!turn.answer) ui.note('Xuan AI can’t help with that one.'); break; }
                if (out.stop === 'max_tokens' || out.stop === 'model_context_window_exceeded' || calls.some(function (b) { return b.broken; })) { note = 'This answer was cut off because it was too long.'; ui.note('That answer was too long and got cut off. Say “continue”, or ask for it in smaller parts.'); break; }
                turn.messages.push({ role: 'assistant', content: out.content });
                if (out.stop === 'pause_turn') continue;
                if (!calls.length) break;
                var results = [];
                for (var k = 0; k < calls.length; k++) {
                    stopped();
                    var res = A.doc === doc ? await T.run(calls[k].name, calls[k].input, ctl.signal) : { content: 'The person switched to another drawing (' + A.doc.name + '), so this was not done. Stop and tell them.', is_error: true };
                    ui.done(calls[k], res);
                    results.push(Object.assign({ type: 'tool_result', tool_use_id: calls[k].id }, res));
                }
                stopped();
                turn.messages.push({ role: 'user', content: results });
            }
        } catch (e) {
            var redo = ['Retry', function () { retry(turn); }, true];
            if (ctl.signal.aborted) { note = 'The person stopped this answer.'; ui.note('Stopped.', redo); }
            else {
                console.warn('Xuan AI', e);
                if (asking && ['pro', 'key', 'history'].indexOf(e.code) < 0) turn.resume = true; // every step so far is kept, so Retry goes on from there
                else note = 'This answer was interrupted.';
                ui.note(dropped(e) ? LOST : e.message, e.code === 'limit' ? ['Get more usage', U.more] : e.code === 'pro' ? ['See details', render] : redo);
                if (e.code === 'history') container = null;
            }
        }
        turn.edited = T.edited; turn.undo1 = doc.undo.length;
        if (note) plain(turn, note + (turn.edited ? KEPT : ''));
        busy = null; setBusy(false);
        ui.end(turn.edited && A.doc === doc && doc.undo.length > turn.undo0 ? { doc: doc, from: turn.undo0, to: doc.undo.length } : null);
    }
    // the last question again: goes on after a lost connection, otherwise starts over without what the first try drew
    function retry(turn) {
        if (busy || turns[turns.length - 1] !== turn) return; if (U.blocked()) { U.open(); return; }
        var d = turn.doc, here = A.doc === d, n = d.undo.length;
        if (turn.resume && here && !(turn.edited && n < turn.undo1)) { turn.resume = false; turn.steps = 0; turn.ui.again(); run(turn); return; }
        var clean = !turn.edited || (here && (n === turn.undo1 || n === turn.undo0));
        if (clean) {
            if (turn.edited && n > turn.undo0) { if (A.physics.active) A.physics.stop(); if (A.particleSim.active) A.particleSim.stop(); while (d.undo.length > turn.undo0) A.undo(); }
            turns.pop(); turn.ui.remove();
        } else A.toast('The drawing has changed since then, so what Xuan AI drew before is kept', 'warn');
        ask(turn.said, turn.pics);
    }
    function stop() { if (busy && !busy.signal.aborted) { busy.abort(); if (view.send) { view.send.disabled = true; view.send.lastChild.textContent = 'Stopping'; } } }
    AI.ask = ask; AI.stop = stop; AI.newChat = newChat;
    // one question outside the chat, for other parts of the app (cost.js): the words of the answer and every link its web search returned
    AI.lookup = async function (text, signal) {
        if (busy) throw new Error('Xuan AI is answering in the chat. Try again when it is done.');
        if (U.blocked()) throw new Error('Your Xuan AI usage limit is reached. Try again later.');
        var none = function () {}, ui = { start: none, text: none, cite: none, ready: none, model: none }, messages = [{ role: 'user', content: [{ type: 'text', text: text }] }], out, said = '', urls = [], box;
        for (var i = 0; i < 6; i++) {
            out = await listen(await api('POST', '/chat', { messages: messages, model: 'sonnet', caps: [], container: box }, signal), ui); if (container) box = undefined;
            out.content.forEach(function (b) { if (b.type === 'text') { said += b.text; (b.citations || []).forEach(function (c) { if (c.url) urls.push(c.url); }); } else if (/_result$/.test(b.type)) urls = urls.concat(JSON.stringify(b).match(/https?:\/\/[^\s"'\\<>)]+/g) || []); });
            if (out.stop === 'refusal') throw new Error('Xuan AI can\u2019t help with that one.');
            if (out.stop !== 'pause_turn') break;
            messages = messages.concat([{ role: 'assistant', content: out.content }]);
        }
        return { text: said, urls: urls };
    };

    // ================= the panel =================
    var view = {}, root = h('div', { class: 'AI_Root' }), home = null;
    var hasFiles = function (e) { return !!view.pic && !!e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0; };
    root.addEventListener('dragover', function (e) { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); } });
    root.addEventListener('drop', function (e) { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); addFiles(e.dataTransfer.files); } });
    var btn = function (ic, title, fn, cls) { return h('button', { class: cls || 'Icon_Button Small', title: title, 'aria-label': title, html: I[ic] || '', onclick: fn }); };
    AI.mount = function (el) { // move the chat into another window
        var head = el.querySelector('.Ch_AI_Head'); el.innerHTML = ''; if (head) el.appendChild(head);
        el.appendChild(root); bottom(true);
    };
    AI.unmount = function () { if (home) { home.appendChild(root); bottom(true); } };

    function render() {
        root.innerHTML = ''; view = {};
        $('#aiNew').hidden = $('#aiMe').hidden = !me;
        if (AI.changed) AI.changed();
        if (!me) root.appendChild(keyPage()); else if (!me.pro) root.appendChild(proPage()); else chatPage();
    }
    function keyPage() { // Google Play: an app may say Pro is sold on the website, but must not link there or sell it here another way
        return h('div', { class: 'AI_Sign' }, [h('h3', { text: 'Enter your Pro key' }), h('p', { text: why || 'Draw, simulate, research, estimate and check your designs with Claude. Xuan AI is part of Xuan CAD Pro. Your key is on our website, on the Xuan CAD page.' }), AI.keyForm('Key_Form'),
            h('p', { class: 'AI_Fine', text: 'When you send a message, it goes to Claude (made by Anthropic) with the parts of your drawing it needs. AI can make mistakes: check important work.' })]);
    }
    function proPage() {
        var say = h('p', { class: 'AI_Say', role: 'status' });
        return h('div', { class: 'AI_Sign' }, [h('h3', { text: 'Your Pro plan has ended' }), h('p', { text: 'Xuan AI is part of Xuan CAD Pro. When Pro is on again for this key, tap Check again.' }),
            h('div', { class: 'AI_Row' }, [h('button', { class: 'Button Primary', text: 'Check again', onclick: async function () {
                say.className = 'AI_Say'; say.textContent = 'Checking…';
                try { var d = await (await api('POST', '/sync', {})).json(); if (d.plan.pro) setPlan(d.plan); else { say.className = 'AI_Say Bad'; say.textContent = /past_due|unpaid/.test(d.plan.status) ? 'Your last Pro payment did not go through. Update your card on our website.' : 'This key does not have Pro right now.'; } }
                catch (e) { say.className = 'AI_Say Bad'; say.textContent = e.message; }
            } }), h('button', { class: 'Button', text: 'Use another key', onclick: dropKey })]), say, h('p', { class: 'AI_Fine', text: 'Drawing, physics and particle simulations stay free.' })]);
    }
    function chatPage() {
        view.log = h('div', { class: 'AI_Log' });
        view.pic = h('div', { class: 'AI_Pic', hidden: true });
        view.text = h('textarea', { class: 'Ch_Input AI_Text', rows: '2', placeholder: 'Ask Xuan AI, or paste a picture…', 'aria-label': 'Message Xuan AI' });
        view.text.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } else if (e.key === 'Escape' && busy) { e.preventDefault(); stop(); } });
        // Android gives no paste event at all when only a picture was copied, so look a moment after Ctrl+V
        view.text.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'v') { clearTimeout(pasteT); pasteT = setTimeout(function () { pastePicture(true); }, 250); } });
        view.text.addEventListener('paste', onPaste);
        view.text.addEventListener('input', grow);
        view.send = btn('send', 'Send', function () { if (busy) stop(); else submit(); }, 'Ch_Send AI_Send');
        var file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
        file.addEventListener('change', function () { addFiles(file.files); file.value = ''; });
        var model = h('select', { class: 'AI_Model', title: 'Which Claude model answers', 'aria-label': 'Claude model' }, [['auto', 'Auto'], ['sonnet', 'Sonnet 5.6 · fast'], ['opus', 'Opus 5.6 · deep']].map(function (m) { return h('option', { value: m[0], text: m[1] }); }));
        model.value = A.settings.aiModel || 'auto';
        model.addEventListener('change', function () { A.settings.aiModel = model.value; A.saveSettings(); });
        root.appendChild(view.log);
        root.appendChild(h('div', { class: 'AI_Compose' }, [view.pic, view.text, h('div', { class: 'AI_Tools' }, [file, btn('plus', 'Add pictures', function (e) { UI.menu(e.currentTarget, [{ label: 'Choose pictures', icon: 'plus', fn: function () { file.click(); } }, { label: 'Paste picture', icon: 'clippaste', key: 'Ctrl+V', fn: function () { pastePicture(); } }]); }), model, h('span', { class: 'AI_Gap' }), view.send])]));
        hello(); setBusy(!!busy); showPhotos();
    }
    function submit() { var t = view.text.value; if (busy || loading || (!t.trim() && !photos.length)) return; if (U.blocked()) { U.open(); return; } view.text.value = ''; grow(); ask(t); }
    function grow() { view.text.style.height = 'auto'; view.text.style.height = Math.min(140, view.text.scrollHeight + 2) + 'px'; }
    function setBusy(on) { if (!view.send) return; view.send.disabled = false; view.send.innerHTML = on ? I.stop + '<span>Stop</span>' : I.send; view.send.title = on ? 'Stop the answer (Esc)' : 'Send'; view.send.setAttribute('aria-label', view.send.title); view.send.classList.toggle('Stop', on); }
    // ----- pictures: from the + button, pasted, or dropped on the chat -----
    function addFiles(list) { Array.prototype.slice.call(list || []).filter(function (f) { return /^image\//.test(f.type); }).forEach(function (f) { var url = URL.createObjectURL(f); addPicture(url, function () { URL.revokeObjectURL(url); }); }); }
    function addPicture(src, done) {
        if (photos.length + loading >= MAX_PICS) { if (done) done(); A.toast('You can add up to ' + MAX_PICS + ' pictures to a message', 'warn'); return; }
        var im = new Image(), mine = batch, end = function () { if (mine === batch) loading--; if (done) done(); }; loading++;
        im.onload = function () {
            var k = Math.min(1, 1500 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
            var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
            end(); if (mine === batch) { photos.push(c.toDataURL('image/jpeg', 0.85)); showPhotos(); }
        };
        im.onerror = function () { end(); A.toast('That picture could not be opened', 'warn'); };
        im.src = src;
    }
    // Android does not hand copied pictures to a web page, so the app reads them (ClipImagePlugin.java); quiet: say nothing when there is none
    async function pastePicture(quiet) {
        var Cap = window.Capacitor, P = Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.Plugins && Cap.Plugins.ClipImage, none = 'Copy a picture first, then paste it here';
        try {
            if (P) { var r = await P.read(); if (r.data) { addPicture(r.data); return; } }
            else if (navigator.clipboard && navigator.clipboard.read) {
                var items = await navigator.clipboard.read();
                for (var i = 0; i < items.length; i++) { var t = items[i].types.filter(function (x) { return /^image\//.test(x); })[0]; if (t) { addFiles([await items[i].getType(t)]); return; } }
            } else none = 'Pasting pictures is blocked here. Use Choose pictures instead';
        } catch (e) { none = P ? 'That picture could not be opened' : 'Pasting pictures is blocked here. Use Choose pictures instead'; }
        if (!quiet) A.toast(none, 'warn');
    }
    function onPaste(e) {
        clearTimeout(pasteT); var d = e.clipboardData, files = d ? Array.prototype.filter.call(d.files, function (f) { return /^image\//.test(f.type); }) : [];
        if (d && d.getData('text/plain')) return; // words, also when they come with a picture of themselves (Word, Excel)
        e.preventDefault();
        if (files.length) addFiles(files); else pastePicture();
    }
    function showPhotos() {
        if (!view.pic) return;
        view.pic.hidden = !photos.length; view.pic.innerHTML = '';
        photos.forEach(function (p) { view.pic.appendChild(h('div', { class: 'AI_Pic_One' }, [pic(p), btn('close', 'Remove the picture', function () { photos = photos.filter(function (x) { return x !== p; }); showPhotos(); })])); });
    }
    var pic = function (p) { return h('img', { src: p, alt: 'Your picture. Tap to see it bigger', title: 'Tap to see it bigger', role: 'button', tabindex: '0', onclick: function () { A.viewer.picture(p); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); A.viewer.picture(p); } } }); };
    var words = function () { return !!String(window.getSelection()); }; // some words are being picked: that is not a tap
    var IDEAS = [['Draw a bracket', 'Draw a wall bracket: 80 × 60 mm plate, 6 mm corner radius, four 6 mm mounting holes, with dimensions'], ['Crank and piston', 'Build a working crank, connecting rod and piston with joints, then test that it runs'], ['Boil water', 'Make a small tank with water over a burner and simulate it until it boils'], ['Estimate cost', 'Estimate what this drawing would cost to make'], ['Review my design', 'Review this drawing and tell me what to fix first']];
    function hello() {
        view.log.appendChild(h('div', { class: 'AI_Hello' }, [h('b', { text: 'What are you working on?' }), h('div', { class: 'Ch_Chips' }, IDEAS.map(function (x) { return h('button', { class: 'Ch_Chip', text: x[0], title: x[1], onclick: function () { view.text.value = x[1]; grow(); view.text.focus(); } }); }))]));
    }
    var stick = true;
    function bottom(force) { if (view.log && (force || stick)) view.log.scrollTop = view.log.scrollHeight; }

    // one question and its answer in the log
    function bubble(turn, pics) {
        var log = view.log, hi = log.querySelector('.AI_Hello'), first = log.lastChild, parts; if (hi) { hi.remove(); first = log.lastChild; }
        log.querySelectorAll('.AI_Retry').forEach(function (b) { b.remove(); }); // only the last question can be asked again
        log.onscroll = function () { stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40; }; stick = true;
        var mine = turn.said, full = function () { A.viewer.text('Your message', mine); };
        log.appendChild(h('div', { class: 'Ch_Msg Me' }, pics.map(pic).concat(h('div', { class: 'AI_Said', text: mine, title: 'Tap to see it bigger', onclick: function () { if (mine && !words()) full(); } }))));
        log.appendChild(h('div', { class: 'AI_Acts AI_Mine' }, [mine ? h('button', { class: 'AI_Link', text: 'Copy text', onclick: function () { A.viewer.copyText(mine); } }) : null].concat(pics.map(function (p, i) { return h('button', { class: 'AI_Link', text: 'Copy picture' + (pics.length > 1 ? ' ' + (i + 1) : ''), onclick: function () { A.viewer.copyPicture(p); } }); }))));
        var box = h('div', { class: 'AI_Bot' }), wait = h('div', { class: 'AI_Wait', role: 'status' }, [h('i'), h('span', { text: 'Thinking…' })]), cur = null, raf = 0, src = [], steps = {}, who = '';
        box.appendChild(wait); log.appendChild(box); bottom(true); parts = []; for (var el = first ? first.nextSibling : log.firstChild; el; el = el.nextSibling) parts.push(el);
        var from = { el: null, said: 0, src: 0 };
        var paint = function () { raf = 0; if (cur) { cur.el.innerHTML = markdown(cur.text, src); bottom(); } };
        var flush = function () { if (raf) { cancelAnimationFrame(raf); paint(); } };
        var put = function (el) { box.insertBefore(el, wait); bottom(); };
        var say = function (t) { wait.hidden = !t; if (t) wait.lastChild.textContent = t; bottom(); };
        var row = function (b) { var L = T.label(b.name, b.input), s = steps[b.id]; if (!s) { flush(); cur = null; s = steps[b.id] = h('div', { class: 'AI_Step' }, [h('i'), h('span')]); put(s); } s.lastChild.textContent = L[0]; return s; };
        var answer = function () { // the words as they look, without the ** and # marks
            var d = h('div', { class: 'AI_Md', html: markdown(turn.answer.replace(CITE, ''), []), style: 'position:fixed;left:-9999px;top:0;width:700px' }); document.body.appendChild(d); var t = d.innerText.trim(); d.remove(); return t;
        }, read = function () { A.viewer.text('Xuan AI', answer(), markdown(turn.answer, src)); }, over = false;
        box.addEventListener('click', function (e) { if (over && e.target.closest('.AI_Md') && !e.target.closest('a, button') && !words()) read(); });
        return {
            model: function (l) { who = l; }, say: say,
            mark: function () { flush(); cur = null; from = { el: wait.previousSibling, said: turn.answer.length, src: src.length }; }, // a step starts here
            rewind: function () { // drops the half of a step that came before the connection was lost
                flush(); cur = null; while (wait.previousSibling && wait.previousSibling !== from.el) wait.previousSibling.remove(); turn.answer = turn.answer.slice(0, from.said); src.length = from.src;
                Object.keys(steps).forEach(function (k) { if (!box.contains(steps[k])) delete steps[k]; });
            },
            again: function () { box.querySelectorAll('.AI_Acts, .AI_Src').forEach(function (b) { b.remove(); }); box.appendChild(wait); over = false; this.rewind(); say('Trying again…'); stick = true; bottom(true); },
            remove: function () { parts.forEach(function (b) { b.remove(); }); },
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
            note: function (t, act) { flush(); cur = null; put(h('div', { class: 'AI_Note' }, [h('span', { text: t }), act ? h('button', act[2] ? { class: 'Button Primary AI_Retry', html: I.refresh + '<span>' + act[0] + '</span>', onclick: act[1] } : { class: 'AI_Link', text: act[0], onclick: act[1] }) : null])); },
            end: function (change) {
                flush(); wait.remove(); over = true;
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
                    acts.appendChild(h('button', { class: 'AI_Link', text: 'Copy', onclick: function () { A.viewer.copyText(answer()); } }));
                    acts.appendChild(h('button', { class: 'AI_Link', text: 'Full view', onclick: read }));
                    acts.appendChild(h('button', { class: 'AI_Link', text: 'Report', title: 'Tell Sozin-X about a wrong or harmful answer', onclick: async function () {
                        var b = this, why = await UI.promptDialog('What is wrong with this answer?', '', 'Send report'); if (!why) return;
                        try { await api('POST', '/report', { reason: why, answer: turn.answer }); b.textContent = 'Reported'; b.disabled = true; } catch (e) { A.toast(e.message, 'warn'); }
                    } }));
                }
                if (!box.querySelector('.AI_Retry')) acts.appendChild(h('button', { class: 'AI_Link AI_Retry', text: 'Retry', title: 'Ask the same thing again', onclick: function () { retry(turn); } }));
                if (who) acts.appendChild(h('span', { text: who }));
                box.appendChild(acts); bottom();
            }
        };
    }

    // ================= start =================
    function widen() { A.settings.aiWide = !A.settings.aiWide; A.saveSettings(); wide(); }
    function wide() { $('#right').classList.toggle('AI_Wide', !!A.settings.aiWide); $('#aiWide').title = A.settings.aiWide ? 'Smaller' : 'Bigger'; setTimeout(function () { if (A.canvas) A.resize(); }, 0); }
    function account(e) {
        UI.menu(e.currentTarget, [{ label: 'Pro key …' + AI.keyEnd(), disabled: true }, '-', { label: 'Usage', icon: 'usage', fn: U.open }, { label: 'Remove key from this tablet', icon: 'trash', fn: function () { dropKey(); } }], { right: true });
    }
    function init() {
        home = $('#aiBody'); home.innerHTML = ''; home.dataset.done = '1'; home.classList.add('AI_Live'); home.appendChild(root);
        var acts = $('#aiHeader .Panel_Actions'), first = acts.firstChild;
        [['aiNew', 'plus', 'New chat', newChat], ['aiMe', 'user', 'Pro key', account], ['aiWide', 'expand', 'Bigger', widen]].forEach(function (x) { var b = btn(x[1], x[2], x[3]); b.id = x[0]; acts.insertBefore(b, first); });
        document.querySelectorAll('[data-act=show-ai]').forEach(function (b) { b.title = 'Xuan AI'; var t = b.querySelector('.Pill_Tag, .Badge'); if (t) t.remove(); });
        render(); wide(); AI.ready = refreshUsage();
    }
    init();
})();
