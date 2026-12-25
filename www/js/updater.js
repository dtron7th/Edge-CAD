/* Xuan CAD updates, like Open Earth, Barn IDE and the Snippet Tool.
   GitHub builds every push. Every start, the start window (splash.js) checks for a newer version and has the Update
   button; "Check for updates" later on uses the update window (Later / Update now):
   - installed from Google Play: Google Play downloads and installs the new version inside the app
   - installed another way (an APK from GitHub): it reads this repo's latest GitHub release and downloads its APK
   - in a web browser there is nothing to update (reload the page)
   After an update, the first start shows a "What's new" window with that build's notes (the commit message). */
window.EdgeUpdater = (function () {
    'use strict';
    var REPO = 'dtron7th/Edge-CAD';
    var A = window.EdgeCAD;
    var Cap = window.Capacitor;
    var native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
    // Android puts its plugins in Capacitor.Plugins. (Capacitor.registerPlugin only exists in apps made with a bundler: not here.)
    var plugin = function (name) { return native && Cap.Plugins && Cap.Plugins[name] || null; };
    var Play = plugin('AppUpdate'), AppInfo = plugin('App');
    var current = { version: 'web', build: 0 };
    var offer = null, noteText = '';
    var $ = function (s) { return document.querySelector(s); };
    var win, title, text, bar, notes, now, later, splash = false;
    var use = function (box) {
        var q = function (c) { return box.querySelector('.Update_' + c); };
        win = box; title = q('Title'); text = q('Text'); bar = q('Bar'); notes = q('Notes'); now = q('Now'); later = q('Later');
    };
    use($('.Update'));

    var note = function (t) { noteText = t; var n = $('[data-note="update"]'); if (n) { n.textContent = t; } };
    var info = function () {
        if (!native || !AppInfo) { return Promise.resolve(current); }
        return AppInfo.getInfo().then(function (i) {
            if (i && +i.build) { current = { version: i.version || current.version, build: +i.build }; }
            A.version = current.version;
            return current;
        }).catch(function () { return current; });
    };
    var versionText = function () { return native ? current.version + (current.build ? ' (build ' + current.build + ')' : '') + ' \u00b7 Android app' : 'web copy'; };
    var showVersion = function () { $$('[data-version]').forEach(function (v) { v.textContent = versionText(); }); };
    var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

    /* ---------- the window ---------- */
    var badge = function (on) {
        var g = $('.Activity_Button[data-act="settings"]');
        if (!g) { return; }
        var b = g.querySelector('.Badge');
        if (on && offer) { if (!b) { b = document.createElement('span'); b.className = 'Badge'; b.textContent = '1'; g.appendChild(b); } g.title = 'Update available \u2014 Settings'; }
        else { if (b) { b.remove(); } g.title = 'Settings'; }
    };
    var show = function (o) {
        delete win.dataset.idle; bar.classList.remove('Busy');
        title.textContent = o.title;
        text.textContent = o.text;
        notes.hidden = !o.notes;
        if (o.notes) { notes.querySelector('div').textContent = o.notes; }
        bar.hidden = true; now.disabled = false; later.disabled = false;
        later.textContent = o.laterText || 'Later';
        later.hidden = !!o.noLater;
        now.textContent = o.action || (splash ? 'Update' : 'Update now');
        win.hidden = false;
    };
    var open = function (o) { offer = o; o.title = o.title || 'Update available'; show(o); badge(false); if (splash) { splash.found(); } };
    var close = function () {
        win.hidden = true;
        if (offer && !offer.whatsNew) { badge(true); }
    };
    var say = function (t) { text.textContent = t; };
    var progress = function (pct) { bar.hidden = false; bar.firstElementChild.style.width = Math.max(0, Math.min(100, pct)) + '%'; };

    /* ---------- one update file ----------
       The APK is downloaded by the app itself (ApkUpdate plugin) into Downloads as ONE file, XuanCAD-update.apk.
       Each update deletes the last one first, so there are no more "(1)", "(2)", "(3)" copies. */
    var ApkUpdate = plugin('ApkUpdate');
    var UPDATE_FILE = 'XuanCAD-update.apk';
    var fromBrowser = function (o) { // older way, only if the app's own download can't start
        say('Downloading Xuan CAD ' + o.version + ' from GitHub. When it finishes, tap the download to install it \u2014 your drawings stay.');
        later.disabled = false; later.textContent = 'Close';
        location.href = o.url;
    };
    var oneFile = function (o) {
        if (o.browser) { fromBrowser(o); return; }
        if (o.ready) { // already downloaded: open Downloads, where the one file sits
            ApkUpdate.openDownloads().catch(function () {});
            say('Tap ' + UPDATE_FILE + ' in Downloads to install Xuan CAD ' + o.version + ' \u2014 your drawings stay.');
            now.disabled = false; later.disabled = false; later.textContent = 'Close';
            return;
        }
        if (A.saveSession) { A.saveSession(); }
        if (!ApkUpdate) { fromBrowser(o); return; }
        ApkUpdate.download({ url: o.url, fileName: UPDATE_FILE, title: 'Xuan CAD ' + o.version }).then(function () {
            say('Downloading Xuan CAD ' + o.version + '\u2026'); progress(0);
            later.disabled = false; later.textContent = 'Hide';
            var t = setInterval(function () {
                ApkUpdate.status().then(function (s) {
                    if (s.total > 0) { progress(100 * s.bytes / s.total); }
                    if (s.state === 'done') {
                        clearInterval(t); progress(100); o.ready = true;
                        say('Xuan CAD ' + o.version + ' is downloaded as ' + UPDATE_FILE + ' (it replaces the last update file). Tap Install, then tap that file \u2014 your drawings stay.');
                        now.textContent = 'Install'; now.disabled = false; later.textContent = 'Close';
                    } else if (s.state === 'failed' || s.state === 'none') {
                        clearInterval(t);
                        say('The download did not finish. Check the internet connection and try again.');
                        now.textContent = 'Try again'; now.disabled = false; later.disabled = false;
                    }
                }).catch(function () { clearInterval(t); });
            }, 700);
        }).catch(function (e) {
            // show why, instead of quietly making another browser copy
            say('The app could not download the update itself (' + (e && (e.message || e.code) || e) + '). Tap "Download in browser" to get it the old way.');
            o.browser = true; now.textContent = 'Download in browser'; now.disabled = false; later.disabled = false;
        });
    };
    later.addEventListener('click', close);
    win.addEventListener('pointerdown', function (e) { if (!splash && e.target === win && !now.disabled) { close(); } });
    var press = function () {
        var o = offer;
        if (!o) { if (splash) { splashCheck(); } return; }
        if (o.whatsNew) { offer = null; if (splash) { splashCheck(); } else { win.hidden = true; } return; }
        now.disabled = later.disabled = true;
        var failed = function (e) { say('The update could not start: ' + (e && e.message || e) + '. Try again later.'); later.disabled = false; };
        if (o.source === 'play') {
            if (o.info.immediateUpdateAllowed) {
                A.saveSession();
                win.hidden = true; // Google Play shows its own install screen, then restarts Xuan CAD
                Play.performImmediateUpdate().then(function (r) { if (r && r.code !== 0) { open(o); } }).catch(function () { open(o); });
            } else if (o.info.flexibleUpdateAllowed) {
                say('Downloading the update\u2026'); progress(0);
                Play.addListener('onFlexibleUpdateStateChange', function (st) {
                    if (st.totalBytesToDownload) { progress(100 * st.bytesDownloaded / st.totalBytesToDownload); }
                    if (st.installStatus === 11) { A.saveSession(); say('Installing\u2026 Xuan CAD will restart. Your open drawings come back.'); Play.completeFlexibleUpdate(); }
                    if (st.installStatus === 5 || st.installStatus === 6) { say('The update did not finish. Try again later.'); later.disabled = false; }
                });
                Play.startFlexibleUpdate().catch(failed);
            } else { Play.openAppStore(); win.hidden = true; }
        } else if (o.source === 'github') {
            oneFile(o);
        }
    };
    now.addEventListener('click', press);

    /* ---------- release notes ---------- */
    var release = function (path) {
        return fetch('https://api.github.com/repos/' + REPO + '/releases/' + path, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
            .then(function (r) { if (r.status === 404) { return null; } if (!r.ok) { throw new Error('GitHub ' + r.status); } return r.json(); });
    };
    var cleanNotes = function (body) { return (body || '').replace(/\r/g, '').trim().slice(0, 1500); };

    /* ---------- checks ---------- */
    var fromGitHub = function (byHand) {
        return release('latest').then(function (rel) {
            if (!rel) { if (byHand) { note('No Xuan CAD release on GitHub yet.'); } return false; }
            // the release name has the form "Xuan CAD <version> (<versionCode>)"
            var code = +((/\((\d+)\)/.exec(rel.name || '') || [])[1] || 0);
            var apk = (rel.assets || []).filter(function (a) { return /\.apk$/i.test(a.name); })[0];
            if (!apk || code <= current.build) { if (byHand) { note('Xuan CAD is up to date (' + current.version + ').'); } return false; }
            var version = (/(\d+\.\d+\.\d+)/.exec(rel.name || '') || [])[1] || rel.tag_name;
            note('Xuan CAD ' + version + ' is ready.');
            open({ source: 'github', version: version, url: apk.browser_download_url, notes: cleanNotes(rel.body),
                text: 'Xuan CAD ' + version + ' is ready with new features. You have ' + current.version + '. Update now?' });
            return true;
        });
    };
    var check = function (byHand) {
        if (byHand) { note('Checking for updates\u2026'); }
        if (!native) { if (byHand) { note('This is the web copy: reload the page for the newest version. The tablet app updates itself.'); } return Promise.resolve(false); }
        return info().then(function () {
            showVersion();
            return ApkUpdate ? ApkUpdate.installer().then(function (r) { return r.name === 'com.android.vending'; }, function () { return true; }) : true;
        }).then(function (fromPlay) { // Google Play can only update the copies it installed itself
            if (!Play || !fromPlay) { return fromGitHub(byHand); }
            return Play.getAppUpdateInfo().then(function (i) {
                if (i.currentVersionName) { current.version = i.currentVersionName; }
                if (i.updateAvailability === 2) {
                    var v = i.availableVersionName || ('build ' + i.availableVersionCode);
                    note('A new version is ready.');
                    var o = { source: 'play', info: i, text: 'Xuan CAD ' + v + ' is ready with new features. You have ' + current.version + '. Update now?' };
                    open(o);
                    // the notes live on the GitHub release of that build
                    release('tags/v' + v).then(function (rel) { if (rel && offer === o && !win.hidden) { o.notes = cleanNotes(rel.body); show(o); } }).catch(function () {});
                    return true;
                }
                if (byHand) { note('Xuan CAD is up to date (' + current.version + ').'); }
                return false;
            }, function () {
                return fromGitHub(byHand); // not installed from Google Play: use GitHub releases
            });
        }).catch(function (e) { if (byHand) { note('Could not check for updates: ' + (e && e.message || e)); } return false; });
    };

    // first start after an update: show what's new in this build
    var whatsNew = function () {
        if (!native || !current.build) { return Promise.resolve(false); }
        var last = 0;
        try { last = +(localStorage.getItem('edgecad.lastBuild') || 0); localStorage.setItem('edgecad.lastBuild', String(current.build)); } catch (e) { return Promise.resolve(false); }
        if (!last || last >= current.build) { return Promise.resolve(false); }
        return release('tags/v' + current.version).then(function (rel) {
            var body = rel ? cleanNotes(rel.body) : '';
            offer = { whatsNew: true };
            show({ title: 'What\u2019s new in Xuan CAD ' + current.version, text: 'Xuan CAD was updated. Here is what changed:', notes: body || 'Improvements and fixes.', action: 'Got it', noLater: true });
            return true;
        }).catch(function () { return false; });
    };

    // Android back button: close whatever is open first, otherwise send Xuan CAD to the background
    var back = function () {
        if (splash) { AppInfo.minimizeApp(); return; }
        if (!win.hidden) { close(); return; }
        var pop = document.querySelector('#popups');
        var ask = document.querySelector('.Full_Ask');
        if (ask) { ask.remove(); return; }
        if (pop && pop.children.length) { A.ui.closePopups(); return; }
        if (A.req || A.cmd) { A.cancel(); return; }
        if (A.ui.drawingUnitsOpen()) { A.ui.drawingUnits(false); return; }
        if (A.ui.snapSettingsOpen()) { A.ui.snapSettings(false); return; }
        if (A.ui.closeWindow()) { return; }
        if (A.ui.full) { A.ui.leaveFull(); return; }
        if (A.tab === 'settings') { A.ui.settingsOpen = false; A.tab = 'doc'; A.ui.showCenter(); return; }
        if (A.doc && A.doc.sel.length) { A.clearSel(); return; }
        if (A.settings.side && window.innerWidth < 1100) { A.ui.setSide(null); return; }
        A.saveSession();
        AppInfo.minimizeApp();
    };

    /* ---------- the start window ---------- */
    var idle = function (head, words, button, busy) { // no update to offer: say so, and let the button look again
        title.textContent = head; title.title = text.textContent = words; notes.hidden = true;
        win.dataset.idle = ''; bar.hidden = !busy; bar.classList.toggle('Busy', !!busy); bar.firstElementChild.style.width = '';
        now.textContent = button || 'Check again'; now.disabled = !native;
    };
    var splashCheck = function () {
        idle('Checking for updates\u2026', native ? 'You have Xuan CAD ' + current.version + '.' : 'This is the web copy.', 'Update', true); now.disabled = true;
        noteText = '';
        var slow; // a slow connection must not hold the app up
        return Promise.race([check(true), new Promise(function (r) { slow = setTimeout(r, 8000, 'slow'); })]).then(function (found) {
            clearTimeout(slow);
            if (!splash || offer) { return !!offer; }
            if (!native) { idle('Up to date', 'Web copy: reload the page for the newest version.', 'Update'); }
            else if (found === 'slow' || /^Could not/.test(noteText)) { idle('Could not check', 'Check the internet and try again. You have Xuan CAD ' + current.version + '.'); }
            else { idle('Up to date', 'You have version ' + current.version + '.'); }
            return false;
        });
    };
    var init = function () { if (native && AppInfo) { AppInfo.addListener('backButton', back); } };
    // box: the start window's update part. found() is called when there is an update. Resolves to true when there is something to read
    var start = function (box, found) {
        use(box); splash = { found: found };
        now.addEventListener('click', press);
        return info().then(function () { showVersion(); return whatsNew(); }).then(function (news) {
            if (!news) { return splashCheck(); }
            check(false); return true; // a newer version still replaces the What's new text
        });
    };
    var leave = function () { // the start window closes: an update nobody took waits behind the badge on Settings
        var o = offer; splash = false; use($('.Update')); win.hidden = true;
        if (o && o.whatsNew) { offer = null; } else if (o) { show(o); win.hidden = true; badge(true); }
    };
    return {
        init: init, start: start, leave: leave, check: check, versionText: versionText, native: native, plugin: plugin, REPO: REPO,
        reopen: function () { if (offer && !offer.whatsNew && win.hidden) { show(offer); badge(false); return true; } return false; },
        note: function () { return noteText; }
    };
})();
EdgeUpdater.init();
