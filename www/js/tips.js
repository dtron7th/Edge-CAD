/* Xuan CAD name tags: the name of a tool next to it while the mouse (or a pen) rests on it, with the letters that start it.
   Android shows no tooltips for the title of a button, so the app draws them itself. Fingers get none: they would only be in the way. */
(function (A) {
    'use strict';
    var T = A.tips = {}, tag = null, on = null, kept = '', timer = 0, gone = 0, WAIT = 350;
    var zoom = function () { return A.ui.zoom || 1; };
    function words(el) { // { name, key }
        var t = (el.getAttribute('title') || el.getAttribute('aria-label') || '').trim(), m = /^(.*\S)\s*\(([A-Z0-9+\- ]{1,24})\)$/.exec(t), cmd = el.getAttribute('data-cmd'), key = '';
        if (m) { t = m[1]; key = m[2]; }
        if (cmd && A.commands[cmd] && (!m || m[2] === cmd)) { // the shortest thing you can type for it: O is quicker than OFFSET
            key = Object.keys(A.aliases).filter(function (k) { return A.aliases[k] === cmd; }).concat(cmd).sort(function (a, b) { return a.length - b.length; })[0];
        }
        return { name: t, key: key };
    }
    function show(el) {
        if (!el.isConnected) return; var w = words(el); if (!w.name) return;
        kept = el.getAttribute('title') || ''; if (kept) el.removeAttribute('title'); // or a computer shows its own as well
        if (!tag) { tag = document.createElement('div'); tag.className = 'Name_Tag'; tag.setAttribute('role', 'tooltip'); (document.querySelector('.Popup_Layer') || document.body.lastElementChild).parentNode.appendChild(tag); }
        tag.textContent = ''; var n = document.createElement('span'); n.textContent = w.name; tag.appendChild(n);
        if (w.key) { var k = document.createElement('kbd'); k.textContent = w.key; tag.appendChild(k); }
        tag.style.left = tag.style.top = '0px'; tag.classList.add('Show');
        var z = zoom(), r = el.getBoundingClientRect(), b = tag.getBoundingClientRect(), side = el.closest('.Activity_Bar, .Nav_Bar'), x, y;
        if (side) { x = r.left < innerWidth / 2 ? r.right + 8 : r.left - b.width - 8; y = r.top + (r.height - b.height) / 2; }
        else { x = r.left + (r.width - b.width) / 2; y = r.bottom + 7; if (y + b.height > innerHeight - 4) y = r.top - b.height - 7; }
        tag.style.left = Math.max(4, Math.min(innerWidth - b.width - 4, x)) / z + 'px'; tag.style.top = Math.max(4, y) / z + 'px';
    }
    function hide() {
        clearTimeout(timer); if (!on) return;
        if (kept && !on.getAttribute('title')) on.setAttribute('title', kept);
        if (tag && tag.classList.contains('Show')) { tag.classList.remove('Show'); gone = Date.now(); } on = null; kept = '';
    }
    T.hide = hide;
    document.addEventListener('pointerover', function (e) {
        if (e.pointerType === 'touch') return; var el = e.target.closest && e.target.closest('[title], button[aria-label], [data-cmd]');
        if (on && on.contains(e.target)) return; hide(); if (!el || e.buttons || el.closest('canvas')) return;
        on = el; timer = setTimeout(function () { if (on === el) show(el); }, Date.now() - gone < 400 ? 60 : WAIT); // once one is out, the next ones come at once
    });
    document.addEventListener('pointerout', function (e) { if (on && !(e.relatedTarget && on.contains(e.relatedTarget))) hide(); });
    ['pointerdown', 'wheel', 'keydown', 'scroll'].forEach(function (k) { document.addEventListener(k, hide, { capture: true, passive: true }); });
    window.addEventListener('blur', hide);
    if (window.MutationObserver) new MutationObserver(function () { if (on && !on.isConnected) hide(); }).observe(document.body, { childList: true, subtree: true });
})(window.EdgeCAD);
