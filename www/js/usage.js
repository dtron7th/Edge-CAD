/* Edge AI usage, laid out like Claude's usage page: the Usage button in the status bar opens a window with
   two limits, hourly (a 5-hour session, as in Claude) and weekly. A limit's clock starts with the first Edge AI
   message and the limit empties when its time is up.
   Edge AI is not connected yet, so nothing is counted and both limits show 0%. When it is:
   - after every AI reply:              EdgeCAD.usage.record(inputTokens + outputTokens)
   - before sending a message:          if (EdgeCAD.usage.blocked()) { EdgeCAD.usage.open(); return; }
   - if a server keeps the real count:  EdgeCAD.usage.sync({ hour: { percent: 40, resetsAt: ms }, week: { percent: 12, resetsAt: ms } })
   This count lives on the tablet and can be cleared, so real limits must also be enforced by the server. */
(function () {
    'use strict';
    var A = window.EdgeCAD, UI = A.ui, h = UI.h, KEY = 'edgecad.usage', HOUR = 3600e3;
    var U = A.usage = { live: false }; // set live to true when Edge AI is connected
    // tokens allowed in each limit: placeholders until Edge AI has plans
    U.LIMITS = {
        hour: { tokens: 200000, ms: 5 * HOUR },
        week: { tokens: 2000000, ms: 7 * 24 * HOUR }
    };
    var data = {}, updated = Date.now(), win = null, timer = 0;

    function load() {
        var d = null;
        try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* blocked or damaged: start empty */ }
        Object.keys(U.LIMITS).forEach(function (k) {
            var x = d && d[k];
            data[k] = x && isFinite(x.percent) && isFinite(x.resetsAt) ? { percent: +x.percent, resetsAt: +x.resetsAt } : { percent: 0, resetsAt: 0 };
        });
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage full or blocked */ } }
    function expire() {
        var now = Date.now();
        Object.keys(data).forEach(function (k) { if (data[k].resetsAt <= now) data[k] = { percent: 0, resetsAt: 0 }; });
    }
    function changed() { updated = Date.now(); save(); refresh(); }

    U.get = function (k) { expire(); return { percent: Math.max(0, Math.min(100, data[k].percent)), resetsAt: data[k].resetsAt }; };
    U.blocked = function () { return U.get('hour').percent >= 100 || U.get('week').percent >= 100; };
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
        changed();
    };

    // ---------- the window ----------
    function resetText(k, u) {
        if (!u.resetsAt) return 'Starts when you message Edge AI';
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
        b.title = 'Edge AI usage: hourly ' + shown(hour.percent) + '%, weekly ' + shown(week.percent) + '%';
        if (!win || !win.isConnected) { win = null; clearInterval(timer); return; }
        [['hour', hour], ['week', week]].forEach(function (x) {
            var r = win.querySelector('[data-k=' + x[0] + ']'), u = x[1], bar = r.querySelector('.Usage_Bar');
            r.className = 'Usage_Row' + level(u.percent);
            r.querySelector('.Usage_Reset').textContent = resetText(x[0], u);
            r.querySelector('.Usage_Pct').textContent = shown(u.percent) + '% used';
            bar.setAttribute('aria-valuenow', String(Math.floor(u.percent)));
            bar.firstChild.style.width = u.percent + '%';
        });
        var m = Math.floor((Date.now() - updated) / 60000);
        win.querySelector('.Usage_Updated').textContent = 'Last updated: ' + (m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' hr ago');
    }
    U.open = function () {
        UI.closePopups();
        var close = function () { win.remove(); refresh(); };
        win = h('div', { class: 'Modal_Back' }, [h('div', { class: 'Modal Usage', role: 'dialog', 'aria-label': 'Usage' }, [
            h('div', { class: 'Usage_Head' }, [h('h3', { text: 'Usage' }), h('button', { class: 'Icon_Button', title: 'Close', 'aria-label': 'Close', html: window.ICONS.close, onclick: close })]),
            h('h4', { text: 'Hourly usage' }), row('hour', 'Current session'),
            h('div', { class: 'Usage_Line' }),
            h('h4', { text: 'Weekly usage' }), row('week', 'All Edge AI'),
            U.live ? null : h('p', { class: 'Usage_Note', text: 'Edge AI is coming soon. Your usage will show here once it is on. Drawing and simulations never count.' }),
            h('div', { class: 'Usage_Foot' }, [
                h('span', { class: 'Usage_Updated' }),
                h('button', { class: 'Icon_Button Small', title: 'Refresh', 'aria-label': 'Refresh', html: window.ICONS.refresh, onclick: function () { load(); updated = Date.now(); refresh(); } })
            ])
        ])]);
        win.addEventListener('pointerdown', function (e) { if (e.target === win) close(); });
        document.querySelector('#popups').appendChild(win);
        refresh();
        clearInterval(timer); timer = setInterval(refresh, 20000);
    };

    A.define('USAGE', [], U.open, { instant: true, label: 'Edge AI Usage' });
    load();
    document.querySelector('#usageBtn').addEventListener('click', U.open);
    refresh();
    setInterval(refresh, 60000); // so the button clears by itself when a limit resets
})();
