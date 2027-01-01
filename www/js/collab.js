/* Collaboration: several people in the same drawing at the same time.
   Every object, layer and group of the shared drawing is one item on the server (collab-server/). This file compares the
   drawing with what the server last had and sends only the difference; what others change comes in with the news
   (/poll), together with notifications, chats and the setup of voice calls (chat.js).
   When two people change the same object, the newest change wins. Undo only takes back your own changes. */
(function () {
    'use strict';
    var A = window.EdgeCAD, UI = A.ui, AC = A.account, h = UI.h, icon = AC.icon;
    var $ = function (s) { return document.querySelector(s); };
    var C = A.collab = { doc: null, project: null, name: '', people: [], notes: [], link: false, trouble: '' };
    var base = null, revs = {}, theirs = {}, joining = false, ready = false, since = 0, flushing = false, flushT = 0, retry = 0, opening = false;
    var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

    // ================= the drawing as items =================
    var dropped = {}; // pictures that an older version of the app threw away: not sent again and again
    function items(d) {
        var m = new Map();
        d.layers.forEach(function (l) { if (l.name.length <= 120) m.set('l:' + l.name, JSON.stringify(l)); });
        d.ents.forEach(function (e) { m.set('e:' + e.id, JSON.stringify(e)); });
        (d.groups || []).forEach(function (g) { m.set('g:' + g.id, JSON.stringify(g)); });
        if (A.images) { var used = A.images.used(d); Object.keys(used).forEach(function (k) { if (!dropped[k]) m.set('g:img-' + k, JSON.stringify(used[k])); }); } // pictures of image references
        if (A.three && A.three.pieces) A.three.pieces(d, function (k, v) { m.set('g:m3-' + k, v); }); // the 3D model
        if (d.chem) m.set('chem', JSON.stringify(d.chem));
        return m;
    }
    // puts items in the drawing. An object that is already there is changed in place, so a command that is using it keeps working
    function put(d, list) {
        var at = new Map(), gone = {}, any = false;
        d.ents.forEach(function (e) { at.set(e.id, e); });
        var named = function (arr, key, id, v) {
            var i = arr.findIndex(function (x) { return String(x[key]) === id; });
            if (v == null) { if (i >= 0) arr.splice(i, 1); } else if (i >= 0) refill(arr[i], v); else arr.push(v);
        };
        list.forEach(function (x) {
            var k = x.k, v = null;
            if (x.v != null) { try { v = JSON.parse(x.v); } catch (e) { return; } }
            if (k.slice(0, 6) === 'g:img-') { if (v == null) dropped[k.slice(6)] = 1; else if (A.images) A.images.put(k.slice(6), v); }
            else if (k.slice(0, 5) === 'g:m3-') { if (A.three) A.three.piece(d, k.slice(5), v); }
            else if (k === 'chem') d.chem = v;
            else if (k[0] === 'l') { if (v || d.layers.length > 1) named(d.layers, 'name', k.slice(2), v); }
            else if (k[0] === 'g') { d.groups = d.groups || []; named(d.groups, 'id', k.slice(2), v); }
            else {
                var id = +k.slice(2), e = at.get(id);
                if (v == null) { if (e) { gone[id] = any = true; at.delete(id); } }
                else if (v.type) { if (e) refill(e, v); else { delete gone[id]; d.ents.push(v); at.set(id, v); } }
            }
        });
        if (any) { d.ents = d.ents.filter(function (e) { return at.get(e.id) === e; }); d.sel = d.sel.filter(function (id) { return !gone[id]; }); }
        if (!d.layers.some(function (l) { return l.name === d.cur.layer; })) d.cur.layer = d.layers[0].name;
    }
    function refill(o, v) { Object.keys(o).forEach(function (k) { delete o[k]; }); Object.assign(o, v); }
    // others' changes redraw the panels too, but not while something is being typed there
    var shownT = 0;
    function show() {
        if (shownT) return;
        shownT = setTimeout(function () {
            shownT = 0;
            if (!C.doc) return;
            C.doc.dirty = true;
            if (A.doc !== C.doc) return;
            var f = document.activeElement;
            if (f && f.matches('input, textarea, select') && f.closest('#propsBody, #sideBody')) { A.redraw(); show.late = true; return; }
            show.late = false;
            if (A.hover && C.doc.ents.indexOf(A.hover) < 0) A.hover = null;
            A.changed(); A.emit('layers');
        }, 60);
    }

    document.addEventListener('focusout', function () { if (show.late) setTimeout(show, 0); });

    function take(msg) { // items from the server
        var d = C.doc, now, use = [];
        if (joining) {
            joining = false;
            base = new Map(); revs = {}; theirs = {};
            d.ents = []; d.groups = []; d.layers = []; d.sel = []; d.undo = []; d.redo = []; d.chem = null; d.m3 = null;
            msg.items.forEach(function (x) { base.set(x.k, x.v); revs[x.k] = x.r; });
            put(d, msg.items);
            if (!d.layers.length) d.layers.push({ name: '0', color: '#ffffff', lw: 'default', lt: 'Continuous', on: true, locked: false });
            d.cur.layer = d.layers.some(function (l) { return l.name === d.cur.layer; }) ? d.cur.layer : d.layers[0].name;
            ready = true; since = msg.rev;
            if (A.doc === d) { if (d.freshJoin) A.zoomExtents(); A.changed(); A.emit('doc'); }
            d.freshJoin = false;
            light(); return;
        }
        now = items(d);
        msg.items.forEach(function (x) {
            var v = x.v == null ? undefined : x.v, mine = now.get(x.k), was = base.get(x.k);
            revs[x.k] = x.r;
            if (v === undefined) base.delete(x.k); else base.set(x.k, v);
            if (mine === v) return;             // already the same, usually my own change coming back
            if (mine !== was) return;           // I changed it too and that is not sent yet: mine is newer and goes out next
            theirs[x.k] = true; use.push(x);
        });
        ready = true; since = msg.rev;
        if (use.length) { put(d, use); show(); }
        light();
    }

    // ================= sending =================
    var cursor = null, cursorSent = '', cursorAt = 0;
    function soon(ms) { clearTimeout(flushT); flushT = setTimeout(flush, ms); }
    function flush() {
        clearTimeout(flushT);
        if (!C.project || !ready || flushing) return;
        var project = C.project, ops = [], size = 0, now = items(C.doc), more = false;
        var add = function (k, v) {
            if (ops.length >= 400 || (size && size + (v ? v.length : 0) > 700000)) { more = true; return; }
            ops.push({ k: k, v: v }); size += (v ? v.length : 0) + 40;
        };
        now.forEach(function (v, k) { if (base.get(k) !== v) add(k, v); });
        base.forEach(function (v, k) { if (!now.has(k)) add(k, null); });
        var others = C.people.some(function (p) { return p.online && p.id !== AC.me.id; }), body = { project: project }, spot = JSON.stringify(cursor);
        if (others && spot !== cursorSent) body.cursor = cursor;
        if (ops.length) body.ops = ops;
        if (!ops.length && !has(body, 'cursor')) { if (C.trouble) { C.trouble = ''; light(); } soon(2000); return; } // some edits don't announce themselves
        flushing = true;
        AC.ask('/sync', body).then(function (r) {
            flushing = false;
            if (C.project !== project) return;
            if (has(body, 'cursor')) cursorSent = spot;
            ops.forEach(function (o) {
                delete theirs[o.k];
                if ((revs[o.k] || 0) > r.rev) return;   // someone changed it after me, and that change is already here
                revs[o.k] = r.rev;
                if (o.v == null) base.delete(o.k); else base.set(o.k, o.v);
            });
            retry = 0;
            if (C.trouble) { C.trouble = ''; light(); }
            soon(more ? 0 : 120);
        }).catch(function (e) {
            flushing = false;
            if (C.project !== project) return;
            if (e.status === 410) { ended('The collab session has ended.'); return; }
            if (e.status === 401) return;
            C.trouble = e.message; C.cut = !e.status; light();
            soon(Math.min(15000, 1000 * Math.pow(2, retry++)));
        });
    }
    A.on('change', function () { if (C.project && ready && !retry) soon(100); });
    A.on('cursor', function (p) {
        if (!C.project || A.doc !== C.doc) return;
        cursor = { x: +p.x.toPrecision(9), y: +p.y.toPrecision(9) };
        if (retry || flushing || Date.now() - cursorAt < 110) return;
        cursorAt = Date.now(); soon(0);
    });

    // ================= undo: only my own changes =================
    ['undo', 'redoCmd'].forEach(function (name) {
        var orig = A[name];
        A[name] = function () {
            if (!C.project || A.doc !== C.doc) { orig(); return; }
            var d = C.doc, before = items(d), next = d.nextId, keep = Object.keys(theirs);
            orig();
            d.nextId = Math.max(d.nextId, next);
            if (!keep.length) return;
            put(d, keep.map(function (k) { return { k: k, v: before.has(k) ? before.get(k) : null }; }));
            A.changed();
        };
    });

    // ================= news from the server =================
    // The app asks for news over and over; the server waits with its answer until there is some, 10 seconds at most
    var live = null, tries = 0, openT = 0, heard = 0, seen_ = { news: null, signal: null, members: '' };
    function connect() {
        clearTimeout(openT); live = null;
        if (!AC.token || !AC.server || (document.hidden && !C.project && !(A.chat && A.chat.inCall()))) { C.link = false; light(); return; }
        var me = live = {}, project = C.project;
        seen_.members = '';
        (function next() {
            var ask = { news: seen_.news, signal: seen_.signal, members: seen_.members, since: ready ? since : null };
            AC.ask('/poll', { dev: AC.dev, project: project, seen: ask, quick: !C.link }).then(function (r) {
                if (live !== me) return;
                heard = Date.now(); tries = 0; C.why = '';
                seen_.news = r.seen.news; seen_.signal = r.seen.signal; seen_.members = r.seen.members;
                if (!C.link) { C.link = true; light(); }
                r.messages.forEach(function (m) { if (live === me) got(m); });
                if (live === me) setTimeout(function () { if (live === me) next(); }, r.messages.length ? 100 : 0); // many small changes come as one
            }).catch(function (e) {
                if (live !== me) return;
                live = null; C.link = false; C.why = e.message || ''; light();
                if (e.status !== 401) openT = setTimeout(connect, Math.min(15000, 700 * Math.pow(2, tries++)));
            });
        })();
    }
    function hangUp() { clearTimeout(openT); live = null; }
    window.addEventListener('online', function () { tries = 0; if (AC.token) connect(); retry = 0; if (C.project) soon(0); });
    window.addEventListener('offline', function () { C.link = false; light(); });
    var hideT = 0;
    document.addEventListener('visibilitychange', function () {
        clearTimeout(hideT);
        if (document.hidden) { if (!C.project) hideT = setTimeout(function () { if (!(A.chat && A.chat.inCall())) { hangUp(); C.link = false; light(); } }, 120000); return; }
        if (AC.token && (!live || Date.now() - heard > 15000)) { tries = 0; connect(); }
    });
    function got(m) {
        if (m.t === 'items') { if (C.project) { take(m); soon(0); } }
        else if (m.t === 'members') { setPeople(m.people); }
        else if (m.t === 'inbox') { setNotes(m.notes); A.chat.inbox(m.chats); }
        else if (m.t === 'signal') { A.chat.signal(m); }
        else if (m.t === 'out') { ended(m.booted ? 'You were removed from the collab session.' : 'You left the collab session.'); }
    }

    // ================= starting, joining, leaving =================
    function begin(d, project, slot, name, asJoin) {
        C.doc = d; C.project = d.collab = project; C.name = name; C.people = []; C.trouble = '';
        base = new Map(); revs = {}; theirs = {}; since = 0; ready = false; joining = asJoin; cursor = null; cursorSent = ''; retry = 0;
        // new objects are numbered from this person's own range, so two people never make the same number
        d.nextId = Math.max(slot * 1e8, 1); d.nextGroup = slot * 1000;
        connect(); light(); draw(); A.saveSession();
    }
    // turns the open drawing into a shared one. Resolves to true when it is on
    C.start = function () {
        if (C.project || opening) return Promise.resolve(!!C.project);
        return (AC.me ? Promise.resolve(AC.me) : AC.login()).then(function (me) {
            if (!me || C.project) return !!C.project;
            var d = A.doc; opening = true; light();
            return AC.ask('/collab/start', { name: d.name }).then(function (r) {
                opening = false;
                if (A.docs.indexOf(d) < 0) { AC.ask('/collab/leave', { project: r.project }).catch(function () {}); light(); return false; }
                begin(d, r.project, r.slot, r.name, false);
                A.toast('Collab is on. Press Invite to add people'); return true;
            }).catch(function (e) { opening = false; light(); A.toast(e.message, 'warn'); return false; });
        });
    };
    C.join = function (project, d) { // d: this drawing was in that session before
        opening = true; light();
        return AC.ask('/collab/open', { project: project }).then(function (r) {
            opening = false;
            if (C.project) drop();
            if (!d) { d = A.newDoc(r.name, { entities: [], view: { cx: 0, cy: 0, scale: 4 } }); d.freshJoin = true; UI.showCenter(); }
            begin(d, r.project, r.slot, r.name, true);
        }).catch(function (e) { opening = false; if (d && e.status === 410) { delete d.collab; A.saveSession(); } light(); throw e; });
    };
    function drop() { // stops sharing here; the drawing stays open as this person's own copy
        clearTimeout(flushT);
        if (C.doc) { delete C.doc.collab; C.doc.nextId = Math.max.apply(null, [C.doc.nextId].concat(C.doc.ents.map(function (e) { return e.id + 1; }))); }
        C.doc = C.project = null; C.people = []; ready = joining = false; C.trouble = ''; base = null;
        A.saveSession(); A.redraw(); light(); draw();
    }
    function ended(words) { if (!C.project) return; drop(); connect(); A.toast(words + ' You keep your copy of the drawing', 'warn'); }
    C.leave = function () {
        if (!C.project) return Promise.resolve();
        var project = C.project, last = ready && !C.trouble ? sendRest() : Promise.resolve();
        return last.then(function () {
            if (C.project !== project) return;
            drop(); connect();
            return AC.ask('/collab/leave', { project: project }).catch(function (e) { A.toast(e.message, 'warn'); });
        });
    };
    function sendRest() { // what was changed in the last moment still goes out
        return new Promise(function (r) { flush(); var n = 0, t = setInterval(function () { if (!flushing || ++n > 30) { clearInterval(t); r(); } }, 60); });
    }
    C.toggle = function () {
        if (opening) return;
        if (!C.project) { C.start(); return; }
        if (C.trouble || !C.link) { retry = 0; tries = 0; connect(); soon(0); A.toast(C.trouble || 'Connecting again\u2026', 'warn'); }
        askLeave();
    };
    function askLeave() {
        var alone = C.people.length < 2;
        UI.choiceDialog('Turn Collab off?', alone ? 'The session closes. You keep this drawing.' : 'You leave the session and keep your copy of the drawing. The others can go on working.', [{ label: 'Stay', value: false }, { label: alone ? 'Turn off' : 'Leave', value: true, primary: true }])
            .then(function (yes) { if (yes) C.leave().then(function () { A.toast('Collab is off'); }); });
    }
    var closeDoc = A.closeDoc;
    A.closeDoc = function (d) { if (d === C.doc) C.leave(); closeDoc(d); };

    // ================= the lights =================
    C.state = function () {
        if (!C.project) return opening ? { c: 'Warn', words: 'Collab starting\u2026' } : { c: 'Off', words: 'Collab off', more: 'Collab is off' };
        if (!C.link || C.trouble || !ready) return { c: 'Warn', words: C.trouble && !C.cut ? 'Collab problem' : ready ? 'Collab reconnecting\u2026' : 'Collab connecting\u2026', more: C.trouble || C.why || 'Connecting. Your changes are kept and sent when the connection is back' };
        var n = C.people.filter(function (p) { return p.online; }).length;
        return { c: '', words: 'Collab on' + (n > 1 ? ' \u00b7 ' + n : ''), more: 'Collab is on: ' + (n > 1 ? n + ' people are here' : 'only you are here') };
    };
    function light() {
        var s = C.state(), b = $('#collabLight');
        b.className = 'Status_Toggle Wifi_Light Collab_Light ' + s.c; b.lastElementChild.textContent = s.words; b.title = s.more || s.words;
        document.querySelectorAll('.Collab_Main').forEach(function (m) { m.className = 'R_Large Collab_Main ' + (s.c || 'On'); m.title = s.more || s.words; m.querySelector('.Collab_Word').textContent = s.words.replace(' \u00b7 ', ', '); });
    }
    $('#collabLight').addEventListener('click', function () { UI.showRibbonTab('Collaboration'); A.toast(C.state().more || C.state().words, C.state().c === 'Warn' ? 'warn' : ''); });

    // ================= the ribbon tab =================
    var big = function (ic, label, fn, cls) { return h('button', { class: 'R_Large ' + (cls || ''), title: label, onclick: fn }, [icon(ic), h('span', { text: label })]); };
    UI.addRibbonTab({ tab: 'Collaboration', panels: [
        { title: 'Session', items: [{ custom: function () {
            var b = h('button', { class: 'R_Large Collab_Main', onclick: C.toggle }, [h('i', { class: 'Collab_Dot' }), icon('collab'), h('div', { class: 'Collab_Word' })]);
            setTimeout(light, 0); return b;
        } }] },
        { title: 'Account', items: [{ custom: function () { return big('login', AC.me ? 'Account' : 'Login', function () { AC.login(); }, 'Collab_Login'); } }, { custom: function () { return big('invite', 'Invite', C.invite); } }] },
        { title: 'Inbox', items: [{ custom: function () { return inboxBig('message', 'Messages', '#msgBtn', function (b) { A.chat.list(b); }); } }, { custom: function () { return inboxBig('bell', 'Notifications', '#noteBtn', C.list); } }] },
        { title: 'People', items: [{ custom: function () { var x = h('div', { class: 'Collab_People' }); setTimeout(drawPeople, 0); return x; } }] }
    ] });
    function inboxBig(ic, label, like, fn) {
        var b = h('button', { class: 'R_Large', title: label, 'data-menu': label, 'data-like': like }, [icon(ic), h('span', { text: label })]);
        b.addEventListener('click', function () { fn(b); }); setTimeout(function () { C.badge(like); }, 0);
        return b;
    }
    var counts = {};
    C.badge = function (sel, n) { // the number on an inbox button, in the title bar and in the ribbon
        if (n != null) counts[sel] = n;
        document.querySelectorAll(sel + ', [data-like="' + sel + '"]').forEach(function (b) {
            var x = b.querySelector('.Badge');
            if (!counts[sel]) { if (x) x.remove(); return; }
            if (!x) { x = h('b', { class: 'Badge' }); b.appendChild(x); }
            x.textContent = counts[sel] > 99 ? '99+' : counts[sel];
        });
    };
    function draw() { if (UI.ribbonTab() === 'Collaboration') drawPeople(); }

    // ================= the people in the session =================
    var seen = {}; // where each person's tag is on its way to
    function setPeople(list) {
        var had = C.people, same = function (p) { return [p.id, p.name, p.pic, p.color, p.online, p.owner].join('|'); };
        list.forEach(function (p) {
            var s = seen[p.id];
            if (!p.cursor || !p.online) delete seen[p.id];
            else if (!s) seen[p.id] = { x: p.cursor.x, y: p.cursor.y, tx: p.cursor.x, ty: p.cursor.y };
            else { s.tx = p.cursor.x; s.ty = p.cursor.y; }
        });
        C.people = list;
        if (had.map(same).join() !== list.map(same).join()) {
            if (had.length) list.forEach(function (p) { if (p.id !== AC.me.id && !had.some(function (x) { return x.id === p.id; })) A.toast(p.name + ' joined'); });
            if (had.length) had.forEach(function (p) { if (p.id !== AC.me.id && !list.some(function (x) { return x.id === p.id; })) { delete seen[p.id]; A.toast(p.name + ' left'); } });
            drawPeople(); light();
        }
        if (A.doc === C.doc) A.redraw();
    }
    function drawPeople() {
        document.querySelectorAll('.Collab_People').forEach(function (box) {
            box.innerHTML = '';
            if (!C.project) { box.appendChild(h('p', { class: 'Collab_None', text: 'Press Collab, then Invite, to work on this drawing together.' })); return; }
            C.people.forEach(function (p) {
                var me = AC.me && p.id === AC.me.id;
                var dots = h('span', { class: 'Mate_Dots' }, [h('i', { class: 'Mate_Online' + (p.online ? ' On' : ''), title: p.online ? 'Online' : 'Offline' }), h('i', { class: 'Mate_Color', style: 'background:' + p.color, title: 'Tag color' })]);
                var card = h('div', { class: 'Mate_Card' }, [h('button', { class: 'Mate_Who', title: me ? p.name + ' (you)' : p.name, onclick: function () { if (!me) C.person(p); } }, [AC.avatar(p), h('span', { class: 'Mate_Name', text: me ? 'You' : p.name }), dots])]);
                if (me) {
                    var caret = h('button', { class: 'Mate_Caret', 'data-menu': 'me', title: 'Change color or leave', 'aria-label': 'Change color or leave' }, [icon('chevdown')]);
                    caret.addEventListener('click', function () {
                        if (caret.classList.contains('Open')) { UI.closePopups(); return; }
                        UI.menu(caret, [
                            { label: 'Change Color', icon: 'pencil', fn: function () { UI.colorPicker(caret, p.color, { instant: false }, function (c) { AC.ask('/collab/color', { project: C.project, color: c }).catch(function (e) { A.toast(e.message, 'warn'); }); }); } },
                            { label: 'Leave', icon: 'leave', fn: askLeave }]);
                    });
                    card.appendChild(caret);
                }
                box.appendChild(card);
            });
        });
    }
    // tapping someone: their name, Message and Boot
    C.person = function (p) {
        var owner = C.people.some(function (x) { return x.owner && x.id === AC.me.id; }), w;
        w = AC.window('Person_Window', 'Person', [
            h('div', { class: 'Person' }, [AC.avatar(p, 'Big'), h('b', { class: 'Person_Name', text: p.name })]),
            h('div', { class: 'Person_Do' }, [
                h('button', { title: 'Message', 'aria-label': 'Message ' + p.name, onclick: function () { w.close(); A.chat.open(p.id); } }, [icon('message')]),
                owner ? h('button', { title: 'Boot', 'aria-label': 'Boot ' + p.name, onclick: function () {
                    w.close();
                    UI.choiceDialog('Boot ' + p.name + '?', 'They leave the session and keep their copy of the drawing.', [{ label: 'Cancel', value: false }, { label: 'Boot', value: true, primary: true }])
                        .then(function (yes) { if (yes) AC.ask('/collab/boot', { project: C.project, id: p.id }).catch(function (e) { A.toast(e.message, 'warn'); }); });
                } }, [icon('boot')]) : null
            ])]);
    };

    // name tags in the drawing, like the ones in Google Docs. Mine too: it follows my own cursor, where the others see it
    var drawDoc = A.draw;
    A.draw = function () {
        drawDoc();
        if (!C.project || A.doc !== C.doc || !A.canvas) return;
        var c = A.canvas.getContext('2d'), moving = false;
        C.people.forEach(function (p) {
            var me = AC.me && p.id === AC.me.id, s = me ? cursor && { x: cursor.x, y: cursor.y, tx: cursor.x, ty: cursor.y } : seen[p.id];
            if (!s || !AC.me) return;
            s.x += (s.tx - s.x) * 0.3; s.y += (s.ty - s.y) * 0.3;
            if (Math.hypot(s.tx - s.x, s.ty - s.y) * A.doc.view.scale > 0.4) moving = true; else { s.x = s.tx; s.y = s.ty; }
            var q = A.w2s(s);
            if (q.x < -20 || q.y < -20 || q.x > A.cw + 20 || q.y > A.ch + 20) return;
            c.save(); c.setLineDash([]); c.globalAlpha = 1;
            c.fillStyle = p.color; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1; c.lineJoin = 'round';
            var cross = me && A.mouse.inside && A.settings.crosshair && !A.panMode && (!A.mouse.touch || (A.req && A.req.kind !== 'select')); // the crosshair is my arrow
            if (!cross) { c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x + 4.5, q.y + 15); c.lineTo(q.x + 8, q.y + 8.5); c.lineTo(q.x + 15, q.y + 6); c.closePath(); c.fill(); c.stroke(); }
            c.font = '600 12px "Segoe UI", Roboto, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
            var w = c.measureText(p.name).width + 14, top = q.y + (cross ? -33 : 13); // above the crosshair: the measurements are below it
            c.beginPath(); if (c.roundRect) c.roundRect(q.x + 11, top, w, 20, 5); else c.rect(q.x + 11, top, w, 20); c.fill();
            c.fillStyle = A.luminance(p.color) > 0.55 ? '#111' : '#fff'; c.fillText(p.name, q.x + 18, top + 10.5);
            c.restore();
        });
        if (moving) A.redraw();
    };

    // ================= choosing people =================
    // the small window with a search bar and everyone who is logged in on the website. Tap someone to pick them; - takes them off again
    C.pick = function (title, action, skip, done) {
        var chosen = {}, found = [], turn = 0, t = 0;
        var find = h('input', { type: 'text', placeholder: 'Search people', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search people' }), list = h('div', { class: 'People_List' });
        var go = h('button', { class: 'Button Primary', text: action, disabled: true, onclick: function () {
            var ids = Object.keys(chosen); go.disabled = true;
            Promise.resolve(done(ids.map(function (id) { return chosen[id]; }))).then(function () { w.close(); }, function (e) { go.disabled = false; A.toast(e.message, 'warn'); });
        } });
        var w = AC.window('People_Window', title, [h('label', { class: 'People_Find' }, [icon('search'), find]), list, h('div', { class: 'Modal_Buttons' }, [go])]);
        var row = function (p) {
            var on = !!chosen[p.id], flip = function () { if (chosen[p.id]) delete chosen[p.id]; else chosen[p.id] = p; paint(); };
            return h('div', { class: 'People_Row' + (on ? ' On' : '') }, [
                h('button', { class: 'People_Who', 'aria-pressed': String(on), onclick: flip }, [AC.avatar(p), h('span', { text: p.name }), h('i', { class: 'Mate_Online' + (p.online ? ' On' : ''), title: p.online ? 'Online' : 'Offline' })]),
                on ? h('button', { class: 'Icon_Button', title: 'Take ' + p.name + ' off', 'aria-label': 'Take ' + p.name + ' off', onclick: flip }, [icon('minus')]) : null]);
        };
        var paint = function (words) {
            var n = Object.keys(chosen).length, at = list.scrollTop;
            list.innerHTML = '';
            found.filter(function (p) { return !skip[p.id]; }).forEach(function (p) { list.appendChild(row(p)); });
            if (!list.firstChild) list.appendChild(h('p', { class: 'People_None', text: words || (find.value.trim() ? 'Nobody with that name is logged in.' : 'Nobody else is logged in on sozin-x.com yet.') }));
            list.scrollTop = at; go.disabled = !n; go.textContent = action + (n ? ' (' + n + ')' : '');
        };
        var load = function () {
            var mine = ++turn;
            AC.ask('/people', { find: find.value.trim() }).then(function (d) { if (mine === turn) { found = d.people; paint(); } }, function (e) { if (mine === turn) { found = []; paint(e.message); } });
        };
        find.addEventListener('input', function () { clearTimeout(t); t = setTimeout(load, 220); });
        paint('Loading\u2026'); load();
        return w;
    };
    C.invite = function () {
        if (!AC.me) { AC.login().then(function (me) { if (me) C.invite(); }); return; }
        var list = h('div', { class: 'People_List' }), waiting = [], w, turn = 0;
        var row = function (p, words, btn) { return h('div', { class: 'People_Row' }, [h('div', { class: 'People_Who' }, [AC.avatar(p), h('span', { text: p.name }), h('em', { text: words })]), btn]); };
        var paint = function () {
            list.innerHTML = '';
            C.people.forEach(function (p) { if (p.id !== AC.me.id) list.appendChild(row(p, 'In the session', null)); });
            waiting.forEach(function (p) {
                if (C.people.some(function (x) { return x.id === p.id; })) return;
                list.appendChild(row(p, 'Invited', h('button', { class: 'Icon_Button', title: 'Take back the invite for ' + p.name, 'aria-label': 'Take back the invite for ' + p.name, onclick: function () {
                    this.disabled = true;
                    AC.ask('/invite/cancel', { project: C.project, id: p.id }).then(function () { A.toast('Invite for ' + p.name + ' taken back'); }, function (e) { A.toast(e.message, 'warn'); }).then(load);
                } }, [icon('minus')])));
            });
            if (!list.firstChild) list.appendChild(h('p', { class: 'People_None', text: 'Press + to choose people.' }));
        };
        // who was invited and has not answered yet, also from before the app was closed
        var load = function () {
            var mine = ++turn;
            if (!C.project) { waiting = []; paint(); return Promise.resolve(); }
            return AC.ask('/invite/list', { project: C.project }).then(function (r) { if (mine === turn) { waiting = r.people; paint(); } }).catch(function () { /* the list stays as it was */ });
        };
        w = AC.window('Invite_Window', 'Invite people', [h('p', { class: 'Invite_What', text: 'To work on ' + (C.project ? C.name : A.doc.name) + ' with you.' }), list,
            h('button', { class: 'Invite_Plus', title: 'Add people', 'aria-label': 'Add people', onclick: function () {
                var skip = {}; C.people.concat(waiting).forEach(function (p) { skip[p.id] = true; });
                C.pick('Add people', 'Invite', skip, function (people) {
                    return (C.project ? Promise.resolve(true) : C.start()).then(function (on) {
                        if (!on) throw new Error('Collab could not start. Try again.');
                        return AC.ask('/invite', { project: C.project, ids: people.map(function (p) { return p.id; }) });
                    }).then(function (r) { A.toast(r.sent === 1 ? 'Invite sent' : r.sent + ' invites sent'); load(); });
                });
            } }, [icon('plus')])], function () { clearInterval(t); });
        var t = setInterval(load, 4000);
        paint(); load();
    };

    // ================= notifications =================
    var known = null;
    function setNotes(list) {
        var fresh = list.filter(function (n) { return !known || !known[n.id + n.at]; })[0]; // also the ones that came while the app was closed
        known = {}; list.forEach(function (n) { known[n.id + n.at] = true; });
        C.notes = list; C.badge('#noteBtn', list.length);
        if (fresh) C.tell({ id: fresh.from, name: fresh.name, pic: fresh.pic }, fresh.name, 'invited you to ' + fresh.project, function () { C.answer(fresh); });
    }
    // a small card at the top right that can be tapped, also in full screen
    C.tell = function (person, name, words, fn) {
        var box = $('#tells') || $('#app').appendChild(h('div', { id: 'tells', class: 'Tells', 'aria-live': 'polite' })), t;
        var card = h('button', { class: 'Tell', onclick: function () { clearTimeout(t); card.remove(); fn(); } }, [AC.avatar(person), h('span', {}, [h('b', { text: name }), h('em', { text: words })])]);
        box.appendChild(card); while (box.children.length > 3) box.firstChild.remove();
        t = setTimeout(function () { card.remove(); }, 9000);
    };
    C.popover = function (anchor, title, rows, none) { // the lists under Messages and Notifications
        if (anchor.classList.contains('Open')) { UI.closePopups(); return null; }
        UI.closePopups(); anchor.classList.add('Open');
        var m = h('div', { class: 'Menu Inbox' }, [h('h3', { text: title })].concat(rows.length ? rows : [h('p', { class: 'People_None', text: none })]));
        UI.place(m, anchor);
        return m;
    };
    C.ago = function (at) { var m = Math.floor((Date.now() - at) / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' hr' : new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' }); };
    C.list = function (anchor) {
        C.popover(anchor, 'Notifications', C.notes.map(function (n) {
            return h('button', { class: 'Inbox_Row', onclick: function () { UI.closePopups(); C.answer(n); } }, [AC.avatar({ id: n.from, name: n.name, pic: n.pic }), h('span', {}, [h('b', { text: n.name }), h('em', { text: 'invited you to ' + n.project })]), h('small', { text: C.ago(n.at) })]);
        }), AC.me ? 'No notifications.' : 'Log in to get invites.');
    };
    C.answer = function (n) {
        var cards = $('#tells'); if (cards) cards.innerHTML = '';
        var w, row, reply = function (yes) {
            row.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
            var before = yes && C.project ? C.leave() : Promise.resolve();
            before.then(function () { return AC.ask('/invite/answer', { id: n.id, accept: yes }); })
                .then(function (r) { w.close(); if (yes) return C.join(r.project).then(function () { UI.showRibbonTab('Collaboration'); }); })
                .catch(function (e) { w.close(); A.toast(e.message, 'warn'); });
        };
        row = h('div', { class: 'Modal_Buttons' }, [h('button', { class: 'Button', text: 'Decline', onclick: function () { reply(false); } }), h('button', { class: 'Button Primary', text: 'Accept', onclick: function () { reply(true); } })]);
        w = AC.window('Answer_Window', 'Collab invite', [h('div', { class: 'Person' }, [AC.avatar({ id: n.from, name: n.name, pic: n.pic }, 'Big'), h('b', { text: n.name })]),
            h('p', { text: 'wants you to work together on ' + n.project + '.' + (C.project ? ' Accepting takes you out of ' + C.name + '.' : '') }), row]);
    };
    $('#noteBtn').addEventListener('click', function () { C.list(this); });

    // ================= wiring =================
    A.define('COLLAB', ['COLLABORATE'], C.toggle, { instant: true, label: 'Collaboration on/off' });
    A.define('INVITE', [], C.invite, { instant: true, label: 'Invite people' });
    var wasMe = null;
    A.on('beforelogout', function () { if (C.project) { AC.ask('/collab/leave', { project: C.project }).catch(function () {}); drop(); } });
    A.on('account', function () {
        document.querySelectorAll('.Collab_Login span').forEach(function (s) { s.textContent = AC.me ? 'Account' : 'Login'; });
        var id = AC.me ? AC.me.id : null;
        if (id === wasMe) return;
        wasMe = id; known = null; seen_ = { news: null, signal: null, members: '' };
        if (!id) { if (C.project) drop(); hangUp(); C.link = false; setNotes([]); known = null; A.chat.reset(); light(); return; }
        tries = 0; connect();
    });
    function boot() {
        AC.start(); light();
        // a drawing that was shared when the app closed goes back into its session
        var d = A.docs.filter(function (x) { return x.collab; })[0];
        A.docs.forEach(function (x) { if (x !== d) delete x.collab; });
        if (!d) return;
        if (!AC.me) { delete d.collab; return; }
        (function again() {
            if (C.project || !d.collab || !AC.me) return;
            C.join(d.collab, d).catch(function (e) { if (e.status !== 410 && e.status !== 401) setTimeout(again, 8000); }); // no internet yet
        })();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0); }); else setTimeout(boot, 0);
})();
