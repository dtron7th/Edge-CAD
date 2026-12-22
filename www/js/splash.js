/* The start window: a small window over the home screen, like the ones Photoshop and Blender open with.
   It checks for updates (the Update button is updater.js), takes the Pro key that turns Xuan AI on (ai.js), and opens Xuan CAD.
   With a confirmed key and nothing new it opens Xuan CAD by itself after a moment; touching it stops that. */
(function () {
    'use strict';
    var A = window.EdgeCAD, AI = A.ai || {}, UP = window.EdgeUpdater, h = A.ui.h, page = document.documentElement;
    var box = document.querySelector('.Splash'), part = box.querySelector('.Splash_Key'), go = box.querySelector('.Splash_Open');
    var Cap = window.Capacitor, Native = UP.native && Cap.registerPlugin ? Cap.registerPlugin('StartWindow') : null;
    var timer = 0, touched = false, open = true;
    if (Native) Native.ready().catch(function () { /* a build without the see-through window */ });

    function keyPart() {
        var s = AI.live ? AI.state() : 'soon', add = function (list) { part.innerHTML = ''; list.forEach(function (x) { part.appendChild(x); }); };
        if (part.dataset.state === s && s !== 'none') return;
        part.dataset.state = s;
        if (s === 'soon') add([h('span', { text: 'Xuan AI is coming soon' })]);
        else if (s === 'pro') add([h('i', { class: 'Splash_Ok' }), h('span', { text: 'Pro key confirmed', title: 'Xuan AI is on. Key ending in ' + AI.keyEnd() }), h('button', { class: 'Button', text: 'Change', onclick: form })]);
        else form();
    }
    function form() {
        part.dataset.state = 'none'; part.innerHTML = '';
        var f = AI.keyForm('Key_Form', keyPart), i = f.querySelector('.Key_Input');
        i.placeholder = 'Pro key'; i.title = 'Turns on Xuan AI. Drawing works without it.';
        if (AI.state() === 'ended') f.querySelector('.AI_Say').textContent = 'The Pro plan for your saved key has ended. Drawing still works.';
        part.appendChild(f);
    }
    function hold() { touched = true; clearTimeout(timer); }
    function close() {
        if (!open) return;
        open = false; clearTimeout(timer); AI.changed = null;
        UP.leave();
        page.classList.remove('Splashing', 'Floating'); box.remove();
        if (Native) Native.done().catch(function () { /* nothing to change */ });
        if (A.canvas) A.resize();
    }
    // typing here must not reach the command line behind
    document.addEventListener('keydown', function (e) { if (open && !box.contains(e.target)) e.stopPropagation(); }, true);
    box.addEventListener('keydown', function (e) { e.stopPropagation(); });
    box.addEventListener('pointerdown', hold); box.addEventListener('focusin', hold);
    go.addEventListener('click', close);

    keyPart(); AI.changed = function () { if (part.dataset.state !== 'none' || AI.state() === 'pro') keyPart(); };
    var plan = Promise.race([Promise.resolve(AI.ready), new Promise(function (r) { setTimeout(r, 8000); })]);
    Promise.all([UP.start(box.querySelector('.Update_Part'), hold), plan]).then(function (r) {
        if (open && !touched && !r[0] && AI.live && AI.state() === 'pro') timer = setTimeout(close, 1500);
    });
})();
