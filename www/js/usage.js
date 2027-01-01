/* Xuan AI usage, laid out like Claude's usage page: the Usage button in the status bar opens a window with
   two limits, hourly (a 5-hour session, as in Claude) and weekly. A limit's clock starts with the first Xuan AI
   message and the limit empties when its time is up.
   The server (server/functions/core.js) keeps the real count and enforces it, in US dollars of Claude usage: change the limits
   in server/functions/limits.js. After every answer the app calls EdgeCAD.usage.sync() with the server's numbers; this copy on the
   tablet is only for showing them. Until Xuan AI is set up (js/ai-config.js), nothing is counted and both limits show 0%. */
(function () {
    'use strict';
    var A = window.EdgeCAD, UI = A.ui, h = UI.h, KEY = 'edgecad.usage', HOUR = 3600e3;
    var U = A.usage = { live: false }; // ai.js sets live to true when Xuan AI is connected
    // how long each limit lasts (tokens are only used by record(), for a setup without a server)
    U.LIMITS = {
        hour: { tokens: 200000, ms: 5 * HOUR },
        week: { tokens: 2000000, ms: 7 * 24 * HOUR }
    };
    var extra = { sessions: 0, packs: 0 }; // usage from packs (bought on the website): only used when a limit is reached
    var data = {}, updated = Date.now(), win = null, timer = 0;

    function load() {
        var d = null;
        try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* blocked or damaged: start empty */ }
        Object.keys(U.LIMITS).forEach(function (k) {
            var x = d && d[k];
            data[k] = x && isFinite(x.percent) && isFinite(x.resetsAt) ? { percent: +x.percent, resetsAt: +x.resetsAt } : { percent: 0, resetsAt: 0 };
        });
        setExtra(d && d.extra);
    }
    function setExtra(x) { extra = { sessions: Math.max(0, x && +x.sessions || 0), packs: Math.max(0, x && +x.packs || 0) }; }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(Object.assign({ extra: extra }, data))); } catch (e) { /* storage full or blocked */ } }
    function expire() {
        var now = Date.now();
        Object.keys(data).forEach(function (k) { if (data[k].resetsAt <= now) data[k] = { percent: 0, resetsAt: 0 }; });
    }
    function changed() { updated = Date.now(); save(); refresh(); }

    U.get = function (k) { expire(); return { percent: Math.max(0, Math.min(100, data[k].percent)), resetsAt: data[k].resetsAt }; };
    U.extra = function () { return extra; };
    U.full = function () { return U.get('hour').percent >= 100 || U.get('week').percent >= 100; };
    U.blocked = function () { return U.full() && !(extra.sessions > 0); };
    U.record = function (tokens) {
        if (!(tokens > 0) || !isFinite(tokens)) return;
        expire();
        Object.keys(data).forEach(function (k) {
            if (!data[k].resetsAt) data[k].resetsAt = Date.now() + U.LIMITS[k].ms;
            data[k].percent += 100 * tokens / U.LIMITS[k].tokens;
        });
        changed();
    };
    U.sync = function (s) {
        Object.keys(data).forEach(function (k) { if (s && s[k]) data[k] = { percent: +s[k].percent || 0, resetsAt: +s[k].resetsAt || 0 }; });
        if (s && (s.extra || (s.hour && !s.hour.resetsAt && !s.hour.percent))) setExtra(s.extra);
        changed();
    };

    // ---------- the window ----------
    function resetText(k, u) {
        if (!u.resetsAt) return 'Starts when you message Xuan AI';
        if (k === 'week') return 'Resets ' + new Date(u.resetsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
        var m = Math.max(1, Math.ceil((u.resetsAt - Date.now()) / 60000)), hr = Math.floor(m / 60);
        return 'Resets in ' + (hr ? hr + ' hr ' : '') + (m % 60 || !hr ? m % 60 + ' min' : '');
    }
    function level(p) { return p >= 100 ? ' Full' : p >= 80 ? ' High' : ''; }
    function shown(p) { return p > 0 && p < 1 ? '<1' : String(Math.floor(p)); }
    function row(k, name) {
        return h('div', { class: 'Usage_Row', 'data-k': k }, [
            h('div', { class: 'Usage_Label' }, [h('b', { text: name }), h('span', { class: 'Usage_Reset' })]),
            h('div', { class: 'Usage_Bar', role: 'progressbar', 'aria-label': name, 'aria-valuemin': '0', 'aria-valuemax': '100' }, [h('span')]),
            h('span', { class: 'Usage_Pct' })
        ]);
    }
    function refresh() {
        var hour = U.get('hour'), week = U.get('week'), top = Math.max(hour.percent, week.percent);
        var b = document.querySelector('#usageBtn');
        b.className = 'Status_Toggle Usage_Btn' + level(top);
        b.title = 'Xuan AI usage: hourly ' + shown(hour.percent) + '%, weekly ' + shown(week.percent) + '%';
        if (!win || !win.isConnected) { win = null; clearInterval(timer); return; }
        if (!win.querySelector('.Usage_Row')) return; // the page about getting more
        [['hour', hour], ['week', week]].forEach(function (x) {
            var r = win.querySelector('[data-k=' + x[0] + ']'), u = x[1], bar = r.querySelector('.Usage_Bar');
            r.className = 'Usage_Row' + level(u.percent);
            r.querySelector('.Usage_Reset').textContent = resetText(x[0], u);
            r.querySelector('.Usage_Pct').textContent = shown(u.percent) + '% used';
            bar.setAttribute('aria-valuenow', String(Math.floor(u.percent)));
            bar.firstChild.style.width = u.percent + '%';
        });
        var x = win.querySelector('.Usage_Extra'), n = extra.sessions; x.hidden = !(n > 0 || extra.packs);
        x.lastChild.textContent = n > 0 ? (n < 1 ? 'Less than 1 full session left' : 'About ' + Math.round(n) + (Math.round(n) === 1 ? ' full session left' : ' full sessions left')) + (U.full() ? '. In use now' : '') : 'Used up';
        var get = win.querySelector('.Usage_More'); if (get) get.classList.toggle('Primary', U.blocked());
        var m = Math.floor((Date.now() - updated) / 60000);
        win.querySelector('.Usage_Updated').textContent = 'Last updated: ' + (m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' hr ago');
    }
    // Google Play: an app may say that more is sold on the website, but must not link there, show the price or sell it here another way
    function morePage(close) {
        var say = h('p', { class: 'Usage_Say', role: 'status' }), check = h('button', { class: 'Button Primary', text: 'Check for new usage', onclick: async function () {
            check.disabled = true; say.className = 'Usage_Say'; say.textContent = 'Checking\u2026'; var had = extra.packs, tier = U.tier, d = null, bad = '';
            try { d = await U.check(); } catch (e) { bad = e.message; } check.disabled = false; if (!win || !win.isConnected) return;
            var got = d && (extra.packs > had || (U.tier === 'max' && tier !== 'max')); say.classList.toggle('Bad', !!bad); say.classList.toggle('Good', !!got);
            say.textContent = bad || (got ? 'Your new usage is on. You can go back to work.' : U.blocked() ? 'Nothing new yet. If you just paid, wait a minute and check again.' : 'You have usage left, so you can go back to work.');
        } });
        return [h('div', { class: 'Usage_Head' }, [h('h3', { text: 'Get more usage' }), h('button', { class: 'Icon_Button', title: 'Close', 'aria-label': 'Close', html: window.ICONS.close, onclick: close })]),
            h('p', { class: 'Usage_Text', text: U.sold ? 'There are two ways to get more, both on our website:' : 'These are coming soon to our website. Until then, your usage comes back by itself when the limit resets.' }),
            h('div', { class: 'Usage_Way' }, [h('b', { text: 'Usage pack' }), h('span', { text: 'Bought once. It is only used after your hourly or weekly limit runs out, and it does not run out of time.' })]),
            h('div', { class: 'Usage_Way' }, [h('b', { text: 'Pro Max' }), h('span', { text: 'A bigger monthly plan, with twice the hourly and weekly usage of Pro.' })]),
            !U.sold ? null : h('p', { class: 'Usage_Text', text: 'Open our website in your browser, go to the Xuan CAD page and log in with the same account as your Pro key. Then come back here and check. Your key stays the same.' }),
            say, h('div', { class: 'Usage_Acts' }, [h('button', { class: 'Button', text: 'Back', onclick: U.open }), U.check && U.sold ? check : null])];
    }
    U.more = function () {
        UI.closePopups(); if (win) win.remove(); var back = h('div', { class: 'Modal_Back' }), close = function () { back.remove(); refresh(); };
        back.appendChild(h('div', { class: 'Modal Usage', role: 'dialog', 'aria-label': 'Get more usage' }, morePage(close))); back.addEventListener('pointerdown', function (e) { if (e.target === back) close(); });
        document.querySelector('#popups').appendChild(back); clearInterval(timer); win = back;
    };
    U.open = function () {
        UI.closePopups(); if (win) win.remove();
        var close = function () { win.remove(); refresh(); };
        win = h('div', { class: 'Modal_Back' }, [h('div', { class: 'Modal Usage', role: 'dialog', 'aria-label': 'Usage' }, [
            h('div', { class: 'Usage_Head' }, [h('h3', { text: 'Usage' }), h('button', { class: 'Icon_Button', title: 'Close', 'aria-label': 'Close', html: window.ICONS.close, onclick: close })]),
            h('h4', { text: 'Hourly usage' }), row('hour', 'Current session'),
            h('div', { class: 'Usage_Line' }),
            h('h4', { text: 'Weekly usage' }), row('week', 'All Xuan AI'),
            h('div', { class: 'Usage_Extra', hidden: true }, [h('b', { text: 'Usage packs' }), h('span')]),
            U.live ? null : h('p', { class: 'Usage_Note', text: 'Xuan AI is coming soon. Your usage will show here once it is on. Drawing and simulations never count.' }),
            h('div', { class: 'Usage_Foot' }, [
                h('span', { class: 'Usage_Updated' }),
                h('button', { class: 'Icon_Button Small', title: 'Refresh', 'aria-label': 'Refresh', html: window.ICONS.refresh, onclick: function () { load(); updated = Date.now(); refresh(); if (A.ai && A.ai.refresh) A.ai.refresh(); } }),
                U.live ? h('button', { class: 'Button Usage_More', text: 'Get more usage', onclick: U.more }) : null
            ])
        ])]);
        win.addEventListener('pointerdown', function (e) { if (e.target === win) close(); });
        document.querySelector('#popups').appendChild(win);
        refresh();
        clearInterval(timer); timer = setInterval(refresh, 20000);
    };

    A.define('USAGE', [], U.open, { instant: true, label: 'Xuan AI Usage' });
    load();
    document.querySelector('#usageBtn').addEventListener('click', U.open);
    refresh();
    setInterval(refresh, 60000); // so the button clears by itself when a limit resets
})();
