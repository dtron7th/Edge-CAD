/* The Sozin-X account inside Xuan CAD, and the way to the collaboration server.
   Logging in borrows the login of sozin-x.com: the website opens in the tablet's browser with a challenge, and when someone is
   logged in there it sends a one-time code straight back to this app. The code only works together with a secret kept here.
   Nobody logged in there: the Sozin-X Login app opens instead (AccountPlugin.java). */
(function () {
    'use strict';
    var A = window.EdgeCAD, UI = A.ui, h = UI.h, UP = null;
    var SERVER = (window.XUAN_COLLAB && window.XUAN_COLLAB.server) || '', PAGE = 'https://sozin-x.com/xuan-cad-login.html', KEY = 'edgecad.account', SECRET = 'edgecad.login';
    var Cap = window.Capacitor, native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
    var plugin = function (n) { return native && Cap.Plugins && Cap.Plugins[n] || null; };
    var AC = A.account = { me: null, token: '', server: SERVER, dev: '' };
    var read = function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    var write = function (k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
    var hex = function (n) { return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(n)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); };
    AC.dev = hex(10);
    AC.icon = function (n) { var s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = window.ICONS[n] || ''; return s.firstChild; };

    // answers with the server's data, or fails with words for the person; e.status is 0 when the server was not reached
    AC.ask = function (path, body) {
        var fail = function (words, status) { var e = new Error(words); e.status = status || 0; return e; };
        if (!SERVER) return Promise.reject(fail('Collaboration is not set up yet.'));
        var head = { 'content-type': 'application/json' }, stop = new AbortController(), t = setTimeout(function () { stop.abort(); }, 20000), used = AC.token;
        if (used) head.authorization = 'Bearer ' + used;
        return fetch(SERVER + path, { method: 'POST', headers: head, body: JSON.stringify(body || {}), signal: stop.signal }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
                clearTimeout(t);
                if (r.ok) return d;
                if (r.status === 401 && used && used === AC.token) set(null);
                throw fail(d.error || 'The collaboration server had a problem. Try again in a minute.', r.status);
            });
        }, function () { clearTimeout(t); throw fail('Could not reach the collaboration server. Check the internet and try again.'); });
    };
    function set(v) { // { token, account } or null
        AC.token = v ? v.token : ''; AC.me = v ? v.account : null;
        write(KEY, v); drawMe(); A.emit('account');
    }
    AC.logout = function () { A.emit('beforelogout'); return AC.ask('/logout').catch(function () { /* the token is dropped here either way */ }).then(function () { set(null); }); };

    // ---------- profile pictures ----------
    var pics = {}, want = {}, wantT = 0; // id -> { v: version, src }
    var COL = ['#3b82f6', '#16a34a', '#ea580c', '#c026d3', '#ca8a04', '#0d9488', '#dc2626', '#7c3aed'];
    AC.avatar = function (p, cls) {
        var n = 0; for (var i = 0; i < p.id.length; i++) n = (n * 31 + p.id.charCodeAt(i)) >>> 0;
        var el = h('span', { class: 'Face ' + (cls || ''), 'data-face': p.id, title: p.name, style: 'background-color:' + COL[n % COL.length], text: Array.from(p.name || '?')[0].toUpperCase() });
        var have = pics[p.id];
        if (have && have.src) paint(el, have.src);
        if (p.pic && (!have || have.v !== p.pic)) { want[p.id] = p.pic; clearTimeout(wantT); wantT = setTimeout(load, 60); }
        return el;
    };
    function paint(el, src) { el.style.backgroundImage = 'url("' + src + '")'; el.textContent = ''; }
    function load() {
        var ids = Object.keys(want).slice(0, 12), v = want;
        if (!ids.length) return;
        ids.forEach(function (id) { pics[id] = { v: v[id], src: pics[id] && pics[id].src || '' }; });
        want = {}; Object.keys(v).slice(12).forEach(function (id) { want[id] = v[id]; });
        AC.ask('/pictures', { ids: ids }).then(function (d) {
            d.pictures.forEach(function (x) {
                if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.picture)) return;
                pics[x.id].src = x.picture;
                document.querySelectorAll('[data-face="' + x.id + '"]').forEach(function (el) { paint(el, x.picture); });
            });
            if (Object.keys(want).length) load();
        }).catch(function () { ids.forEach(function (id) { delete pics[id]; }); });
    }
    function drawMe() {
        var old = document.querySelector('.Bar_Title .Avatar, .Bar_Title .Me'), el;
        if (AC.me) { el = AC.avatar(AC.me, 'Me'); el.title = 'Logged in as ' + AC.me.name; } else el = h('span', { class: 'Avatar', title: 'Log in', text: 'XC' });
        el.style.cursor = 'pointer'; el.addEventListener('click', function () { AC.login(); });
        old.replaceWith(el);
    }

    // ---------- small windows ----------
    AC.window = function (cls, title, kids, onClose) {
        var back, close = function () { if (!back.isConnected) return; back.remove(); if (onClose) onClose(); };
        back = h('div', { class: 'Modal_Back' }, [h('div', { class: 'Modal CW ' + cls, role: 'dialog', 'aria-label': title }, [
            h('div', { class: 'CW_Head' }, [h('h3', { text: title }), h('button', { class: 'Icon_Button', title: 'Close', 'aria-label': 'Close', html: window.ICONS.close, onclick: close })])].concat(kids))]);
        back.addEventListener('pointerdown', function (e) { if (e.target === back) close(); });
        back.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') close(); }); // typing here must not reach the command line
        document.querySelector('#popups').appendChild(back);
        return { el: back, close: close };
    };

    // ---------- logging in ----------
    var L = null; // the open login window
    function step(words, more, buttons) {
        if (!L) return;
        L.say.textContent = words; L.more.textContent = more || '';
        L.bar.hidden = !!buttons; L.row.innerHTML = '';
        (buttons || []).forEach(function (b) { L.row.appendChild(h('button', { class: 'Button' + (b[2] ? ' Primary' : ''), text: b[0], onclick: b[1] })); });
    }
    // resolves with the account, or null when the window was closed first
    AC.login = function () {
        if (AC.me) { showAccount(); return Promise.resolve(AC.me); }
        if (L) return L.promise;
        UI.closePopups();
        var done, p = new Promise(function (r) { done = r; });
        var title = h('div', { class: 'Login_Title', text: 'Logging In' }), bar = h('div', { class: 'Login_Loader' }, [h('span')]), say = h('p', { class: 'Login_Say', 'aria-live': 'polite' }), more = h('p', { class: 'Login_More' }), row = h('div', { class: 'Modal_Buttons' });
        var w = AC.window('Login', 'Sozin-X account', [title, bar, say, more, row], function () { L = null; done(AC.me); });
        L = { title: title, bar: bar, say: say, more: more, row: row, close: w.close, promise: p, at: 'server', tried: 0 };
        step('Connecting\u2026');
        begin();
        return p;
    };
    function begin() {
        if (!SERVER) { step('Collaboration is not set up yet.', '', [['Close', L.close]]); return; }
        var mine = L;
        fetch(SERVER + '/health').then(function (r) { if (!r.ok) throw 0; }).then(function () { if (L === mine) toWebsite(); }, function () {
            if (L === mine) step('Could not reach the collaboration server.', 'Check the internet and try again.', [['Close', L.close], ['Try again', function () { step('Connecting\u2026'); begin(); }, true]]);
        });
    }
    function toWebsite() {
        var P = plugin('Account');
        if (!P) { step('Logging in works in the Xuan CAD app on your tablet.', '', [['Close', L.close]]); return; }
        step('Checking your account on sozin-x.com\u2026');
        var secret = hex(32);
        crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)).then(function (d) {
            write(SECRET, { secret: secret, at: Date.now() });
            L.at = 'website';
            return P.open({ url: PAGE + '#c=' + Array.prototype.map.call(new Uint8Array(d), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('') });
        }).catch(function () { step('No web browser was found on this tablet.', '', [['Close', L.close]]); });
    }
    function toLoginApp() {
        L.at = 'app';
        step('Opening the Sozin-X Login app\u2026', 'You are not logged in on sozin-x.com yet.');
        plugin('Account').loginApp().then(function (r) {
            if (!L) return;
            if (r.opened) step('Log in with Sozin-X Login, then come back here.', 'Xuan CAD checks again by itself.');
            else step('The Sozin-X Login app is not on this tablet.', 'Get it from the profile menu on sozin-x.com, log in, then come back here.', [['Check again', toWebsite], ['Open sozin-x.com', function () { plugin('Account').open({ url: 'https://sozin-x.com/' }); L.tried = 0; }, true]]);
        });
    }
    // the website's answer: xuancad://login?code=... or xuancad://login?state=out
    function answer(url) {
        var m = /^xuancad:\/\/login\/?\?(.*)$/.exec(url || ''); if (!m) return;
        var q = new URLSearchParams(m[1]), saved = read(SECRET);
        if (AC.me) return;
        if (q.get('state') === 'out') { if (L) toLoginApp(); return; }
        if (!saved || Date.now() - saved.at > 600000 || !/^[0-9a-f]{64}$/.test(q.get('code') || '')) return; // not a login that started here
        write(SECRET, null);
        if (!L) AC.login();
        L.at = 'code';
        step('Returning your account to Xuan CAD\u2026');
        AC.ask('/exchange', { code: q.get('code'), verifier: saved.secret }).then(function (d) {
            set({ token: d.token, account: d.account });
            if (!L) return;
            L.title.textContent = 'Logged in';
            step('Welcome, ' + d.account.name + '.'); L.bar.hidden = true;
            setTimeout(function () { if (L) L.close(); }, 1300);
        }).catch(function (e) { if (L) step(e.message, '', [['Close', L.close], ['Try again', toWebsite, true]]); });
    }
    function cameBack() {
        if (document.hidden || !L || (L.at !== 'website' && L.at !== 'app')) return;
        var was = L.at, mine = L;
        setTimeout(function () { // an answer from the website arrives right after coming back
            if (L !== mine || L.at !== was || document.hidden) return;
            if (was === 'app' && !L.tried++) { toWebsite(); return; }
            step('Not logged in yet.', 'Log in on sozin-x.com, then check again.', [['Close', L.close], ['Check again', toWebsite, true]]);
        }, 1500);
    }
    function showAccount() {
        var w = AC.window('Login', 'Sozin-X account', [
            h('div', { class: 'Person' }, [AC.avatar(AC.me, 'Big'), h('b', { text: AC.me.name })]),
            h('div', { class: 'Modal_Buttons' }, [h('button', { class: 'Button', text: 'Log out', onclick: function () { w.close(); AC.logout(); } }), h('button', { class: 'Button Primary', text: 'Done', onclick: function () { w.close(); } })])]);
    }

    AC.start = function () {
        var saved = read(KEY);
        if (saved && saved.token && saved.account) { AC.token = saved.token; AC.me = saved.account; }
        drawMe();
        var App = plugin('App');
        if (App) {
            App.addListener('appUrlOpen', function (e) { answer(e.url); });
            App.getLaunchUrl().then(function (r) { if (r && r.url) answer(r.url); }).catch(function () { /* opened the usual way */ });
        }
        document.addEventListener('visibilitychange', cameBack);
        if (AC.token) AC.ask('/me').then(function (d) { if (AC.token) set({ token: AC.token, account: d.account }); }).catch(function () { /* offline: use what is saved */ });
        A.emit('account');
    };
    AC.answer = answer;
})();
