/* Xuan CAD viewer: a picture or a message from the Xuan AI chat over the whole screen, and copying either one so it can be pasted
   in another app. Android does not let a web page put pictures on the clipboard, so there the app does it (ClipImagePlugin.java). */
(function (A) {
    'use strict';
    var UI = A.ui, h = UI.h, V = A.viewer = {}, back = null, was = null;
    var icon = function (n) { var s = h('span', { html: window.ICONS[n] || '' }); return s.firstChild || s; };
    var native = function () { var C = window.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.ClipImage; };

    var tell = function (msg, kind) { // the app's own message is behind the full view, so say it there too
        A.toast(msg, kind); var s = back && back.querySelector('.Viewer_Say'); if (!s) return; s.textContent = msg; s.classList.toggle('Bad', kind === 'warn'); clearTimeout(tell.t); tell.t = setTimeout(function () { s.textContent = ''; }, 3200);
    };

    // ================= copying =================
    function png(src) { // browsers only take PNG
        return new Promise(function (ok, no) {
            var im = new Image(); im.onerror = function () { no(new Error('picture')); };
            im.onload = function () { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); c.toBlob(function (b) { if (b) ok(b); else no(new Error('picture')); }, 'image/png'); }; im.src = src;
        });
    }
    V.copyPicture = async function (src) {
        try {
            var P = native(); if (P) await P.write({ data: src });
            else if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(src) })]);
            else throw new Error('blocked');
            tell('Picture copied. Paste it anywhere'); return true;
        } catch (e) { tell(native() ? 'The picture could not be copied' : 'Copying pictures is blocked here', 'warn'); return false; }
    };
    V.copyText = async function (text) {
        try { await navigator.clipboard.writeText(text); }
        catch (e) { // no permission for the new way: the old one still works after a tap
            var t = h('textarea', { style: 'position:fixed;left:0;top:0;opacity:0' }), on = document.activeElement, ok = false; t.value = text; (back || document.body).appendChild(t); t.select();
            try { ok = document.execCommand('copy'); } catch (err) { ok = false; } t.remove(); if (on && on.focus) on.focus();
            if (!ok) { tell('Copying is blocked here', 'warn'); return false; }
        }
        tell('Text copied. Paste it anywhere'); return true;
    };

    // ================= the full screen view =================
    function open(title, copy, inside, cls) {
        V.close(); was = document.activeElement;
        back = h('div', { class: 'Viewer ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' }, [
            h('div', { class: 'Viewer_Head' }, [h('h2', { text: title }), h('span', { class: 'Viewer_Say', role: 'status' }), h('button', { class: 'Button Primary', onclick: copy }, [icon('clipcopy'), h('span', { text: 'Copy' })]), h('button', { class: 'Icon_Button', title: 'Close', 'aria-label': 'Close', onclick: V.close }, [icon('close')])]), inside]);
        back.addEventListener('keydown', function (e) { // keys pressed here must not reach the command line
            e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !String(window.getSelection())) { e.preventDefault(); copy(); }
        });
        document.body.appendChild(back); back.focus();
    }
    V.close = function () { if (!back) return false; back.remove(); back = null; if (was && was.isConnected && was.tagName !== 'TEXTAREA') was.focus(); was = null; return true; };
    V.picture = function (src) {
        var im = h('img', { src: src, alt: 'Your picture', draggable: 'false', title: 'Tap to zoom' }), box = h('div', { class: 'Viewer_Pic' }, [im]);
        box.addEventListener('click', function (e) {
            if (e.target !== im) { V.close(); return; } // next to the picture
            var r = im.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, on = box.classList.toggle('Big'); im.style.width = on ? im.offsetWidth * 2.5 + 'px' : '';
            if (on) { box.scrollLeft = im.offsetWidth * x - box.clientWidth / 2; box.scrollTop = im.offsetHeight * y - box.clientHeight / 2; } // stay on the place that was tapped
        });
        open('Picture', function () { V.copyPicture(src); }, box, 'Viewer_Dark');
    };
    V.text = function (title, text, html) { // html: the answer as the chat shows it
        open(title, function () { V.copyText(text); }, h('div', { class: 'Viewer_Text' }, [html ? h('div', { class: 'AI_Md', html: html }) : h('div', { class: 'Viewer_Plain', text: text })]), '');
    };
    // before every other window's Escape and Back
    window.addEventListener('keydown', function (e) { if (back && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); V.close(); } }, true);
    var next = UI.closeWindow; UI.closeWindow = function () { return V.close() || next.apply(this, arguments); };
})(window.EdgeCAD);
