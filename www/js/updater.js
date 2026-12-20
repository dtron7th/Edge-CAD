/* Edge CAD updates, like Open Earth, Barn IDE and the Snippet Tool.
   GitHub builds every push. Every start, Edge CAD checks for a newer version and shows the update window
   (Later / Update now):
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
    var Play = native && Cap.registerPlugin ? Cap.registerPlugin('AppUpdate') : null;
    var AppInfo = native && Cap.registerPlugin ? Cap.registerPlugin('App') : null;
    var current = { version: 'web', build: 0 };
    var offer = null, noteText = '';
    var $ = function (s) { return document.querySelector(s); };
    var win = $('.Update'), title = $('.Update_Title'), text = $('.Update_Text'), bar = $('.Update_Bar'), notes = $('.Update_Notes'), now = $('.Update_Now'), later = $('.Update_Later');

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
        title.textContent = o.title;
        text.textContent = o.text;
        notes.hidden = !o.notes;
        if (o.notes) { notes.querySelector('div').textContent = o.notes; }
        bar.hidden = true; now.disabled = false; later.disabled = false;
        later.textContent = o.laterText || 'Later';
        later.hidden = !!o.noLater;
        now.textContent = o.action || 'Update now';
        win.hidden = false;
    };
    var open = function (o) { offer = o; o.title = o.title || 'Update available'; show(o); badge(false); };
    var close = function () {
        win.hidden = true;
        if (offer && !offer.whatsNew) { badge(true); }
    };
    var say = function (t) { text.textContent = t; };
    var progress = function (pct) { bar.hidden = false; bar.firstElementChild.style.width = Math.max(0, Math.min(100, pct)) + '%'; };

    /* ---------- one update file ----------
       The APK is downloaded by the app itself (ApkUpdate plugin) into Downloads as ONE file, EdgeCAD-update.apk.
       Each update deletes the last one first, so there are no more "(1)", "(2)", "(3)" copies. */
    var ApkUpdate = native && Cap.registerPlugin ? Cap.registerPlugin('ApkUpdate') : null;
    var UPDATE_FILE = 'EdgeCAD-update.apk';
    var fromBrowser = function (o) { // older way, only if the app's own download can't start
        say('Downloading Edge CAD ' + o.version + ' from GitHub. When it finishes, tap the download to install it \u2014 your drawings stay.');
        later.disabled = false; later.textContent = 'Close';
        location.href = o.url;
    };
    var oneFile = function (o) {
        if (o.browser) { fromBrowser(o); return; }
        if (o.ready) { // already downloaded: open Downloads, where the one file sits
            ApkUpdate.openDownloads().catch(function () {});
            say('Tap ' + UPDATE_FILE + ' in Downloads to install Edge CAD ' + o.version + ' \u2014 your drawings stay.');
            now.disabled = false; later.disabled = false; later.textContent = 'Close';
            return;
        }
        if (A.saveSession) { A.saveSession(); }
        if (!ApkUpdate) { fromBrowser(o); return; }
        ApkUpdate.download({ url: o.url, fileName: UPDATE_FILE, title: 'Edge CAD ' + o.version }).then(function () {
            say('Downloading Edge CAD ' + o.version + '\u2026'); progress(0);
            later.disabled = false; later.textContent = 'Hide';
            var t = setInterval(function () {
                ApkUpdate.status().then(function (s) {
                    if (s.total > 0) { progress(100 * s.bytes / s.total); }
                    if (s.state === 'done') {
                        clearInterval(t); progress(100); o.ready = true;
                        say('Edge CAD ' + o.version + ' is downloaded as ' + UPDATE_FILE + ' (it replaces the last update file). Tap Install, then tap that file \u2014 your drawings stay.');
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
    win.addEventListener('pointerdown', function (e) { if (e.target === win && !now.disabled) { close(); } });
    now.addEventListener('click', function () {
        var o = offer;
        if (!o) { return; }
        if (o.whatsNew) { offer = null; win.hidden = true; return; }
        now.disabled = later.disabled = true;
        var failed = function (e) { say('The update could not start: ' + (e && e.message || e) + '. Try again later.'); later.disabled = false; };
        if (o.source === 'play') {
            if (o.info.immediateUpdateAllowed) {
                A.saveSession();
                win.hidden = true; // Google Play shows its own install screen, then restarts Edge CAD
                Play.performImmediateUpdate().then(function (r) { if (r && r.code !== 0) { open(o); } }).catch(function () { open(o); });
            } else if (o.info.flexibleUpdateAllowed) {
                say('Downloading the update\u2026'); progress(0);
                Play.addListener('onFlexibleUpdateStateChange', function (st) {
                    if (st.totalBytesToDownload) { progress(100 * st.bytesDownloaded / st.totalBytesToDownload); }
                    if (st.installStatus === 11) { A.saveSession(); say('Installing\u2026 Edge CAD will restart. Your open drawings come back.'); Play.completeFlexibleUpdate(); }
                    if (st.installStatus === 5 || st.installStatus === 6) { say('The update did not finish. Try again later.'); later.disabled = false; }
                });
                Play.startFlexibleUpdate().catch(failed);
            } else { Play.openAppStore(); win.hidden = true; }
        } else if (o.source === 'github') {
            oneFile(o);
        }
    });

    /* ---------- release notes ---------- */
    var release = function (path) {
        return fetch('https://api.github.com/repos/' + REPO + '/releases/' + path, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
            .then(function (r) { if (r.status === 404) { return null; } if (!r.ok) { throw new Error('GitHub ' + r.status); } return r.json(); });
    };
    var cleanNotes = function (body) { return (body || '').replace(/\r/g, '').trim().slice(0, 1500); };

    /* ---------- checks ---------- */
    var fromGitHub = function (byHand) {
        return release('latest').then(function (rel) {
            if (!rel) { if (byHand) { note('No Edge CAD release on GitHub yet.'); } return false; }
            // the release name has the form "Edge CAD <version> (<versionCode>)"
            var code = +((/\((\d+)\)/.exec(rel.name || '') || [])[1] || 0);
            var apk = (rel.assets || []).filter(function (a) { return /\.apk$/i.test(a.name); })[0];
            if (!apk || code <= current.build) { if (byHand) { note('Edge CAD is up to date (' + current.version + ').'); } return false; }
            var version = (/(\d+\.\d+\.\d+)/.exec(rel.name || '') || [])[1] || rel.tag_name;
            note('Edge CAD ' + version + ' is ready.');
            open({ source: 'github', version: version, url: apk.browser_download_url, notes: cleanNotes(rel.body),
                text: 'Edge CAD ' + version + ' is ready with new features. You have ' + current.version + '. Update now?' });
            return true;
        });
    };
    var check = function (byHand) {
        if (byHand) { note('Checking for updates\u2026'); }
        if (!native) { if (byHand) { note('This is the web copy: reload the page for the newest version. The tablet app updates itself.'); } return Promise.resolve(false); }
        return info().then(function () {
            showVersion();
            if (!Play) { return fromGitHub(byHand); }
            return Play.getAppUpdateInfo().then(function (i) {
                if (i.currentVersionName) { current.version = i.currentVersionName; }
                if (i.updateAvailability === 2) {
                    var v = i.availableVersionName || ('build ' + i.availableVersionCode);
                    note('A new version is ready.');
                    var o = { source: 'play', info: i, text: 'Edge CAD ' + v + ' is ready with new features. You have ' + current.version + '. Update now?' };
                    open(o);
                    // the notes live on the GitHub release of that build
                    release('tags/v' + v).then(function (rel) { if (rel && offer === o && !win.hidden) { o.notes = cleanNotes(rel.body); show(o); } }).catch(function () {});
                    return true;
                }
                if (byHand) { note('Edge CAD is up to date (' + current.version + ').'); }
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
            show({ title: 'What\u2019s new in Edge CAD ' + current.version, text: 'Edge CAD was updated. Here is what changed:', notes: body || 'Improvements and fixes.', action: 'Got it', noLater: true });
            return true;
        }).catch(function () { return false; });
    };

    // Android back button: close whatever is open first, otherwise send Edge CAD to the background
    var back = function () {
        if (!win.hidden) { close(); return; }
        var pop = document.querySelector('#popups');
        if (pop && pop.children.length) { A.ui.closePopups(); return; }
        if (A.req || A.cmd) { A.cancel(); return; }
        if (A.tab === 'settings') { A.ui.settingsOpen = false; A.tab = 'doc'; A.ui.showCenter(); return; }
        if (A.doc && A.doc.sel.length) { A.clearSel(); return; }
        if (A.settings.side && window.innerWidth < 1100) { A.ui.setSide(null); return; }
        A.saveSession();
        AppInfo.minimizeApp();
    };

    var init = function () {
        info().then(function () {
            showVersion();
            return whatsNew();
        }).then(function (shown) {
            // every start, like the Snippet Tool (after any What's new window is closed)
            setTimeout(function () { if (win.hidden) { check(false); } else { var t = setInterval(function () { if (win.hidden) { clearInterval(t); check(false); } }, 1500); } }, shown ? 500 : 3000);
        });
        if (native && AppInfo) { AppInfo.addListener('backButton', back); }
    };
    return {
        init: init, check: check, versionText: versionText, native: native, REPO: REPO,
        reopen: function () { if (offer && !offer.whatsNew && win.hidden) { show(offer); badge(false); return true; } return false; },
        note: function () { return noteText; }
    };
})();
EdgeUpdater.init();
