/* Xuan CAD: hold the middle mouse button (the wheel) on anything that scrolls and drag to scroll it:
   the ribbon, panels, menus, tabs, settings, chats, and any scroll area added later.
   The drawing and the Chemistry graph don't scroll, so there the middle button still pans.
   Loaded after ui.js, so open menus still close first when you press somewhere else. */
(function () {
    'use strict';
    var A = window.EdgeCAD, drag = null;
    var scrolls = function (o) { return o === 'auto' || o === 'scroll'; };

    // the nearest areas around el that can really move sideways (x) and up/down (y); they can be two different ones
    function find(el) {
        var hit = { x: null, y: null };
        for (; el && el.nodeType === 1 && !(hit.x && hit.y); el = el.parentElement) {
            var wide = !hit.x && el.scrollWidth > el.clientWidth + 1, tall = !hit.y && el.scrollHeight > el.clientHeight + 1;
            if (!wide && !tall) continue;
            var cs = getComputedStyle(el);
            if (wide && scrolls(cs.overflowX)) hit.x = el;
            if (tall && scrolls(cs.overflowY)) hit.y = el;
        }
        return hit.x || hit.y ? hit : null;
    }
    function stop(e) { e.preventDefault(); e.stopImmediatePropagation(); }
    function end() {
        if (!drag) return;
        drag = null;
        document.documentElement.classList.remove('Mid_Scroll');
    }

    document.addEventListener('pointerdown', function (e) {
        if (e.button !== 1 || e.pointerType === 'touch') return;
        end();
        var hit = find(e.target);
        if (!hit) return;
        stop(e); // the button or card under the mouse must not react
        if (A.ui && !e.target.closest('.Menu, .Color_Picker, .Modal_Back, .Search_Results')) A.ui.closePopups(); // a menu must not stay behind when its button scrolls away
        drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x: hit.x, y: hit.y, left: hit.x ? hit.x.scrollLeft : 0, top: hit.y ? hit.y.scrollTop : 0 };
        try { (hit.x || hit.y).setPointerCapture(e.pointerId); } catch (err) { /* the pointer is already gone */ }
        document.documentElement.classList.add('Mid_Scroll');
    }, true);

    document.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        if (!(e.buttons & 4)) { end(); return; } // let go outside the window
        stop(e);
        var k = A.ui && A.ui.zoom || 1; // UI Scale: the content stays under the mouse
        // kept as our own numbers, so slow drags don't lose part pixels; held at the ends, so turning back moves at once
        if (drag.x) {
            drag.left = Math.max(0, Math.min(drag.x.scrollWidth - drag.x.clientWidth, drag.left - (e.clientX - drag.px) / k));
            drag.x.scrollLeft = drag.left;
        }
        if (drag.y) {
            drag.top = Math.max(0, Math.min(drag.y.scrollHeight - drag.y.clientHeight, drag.top - (e.clientY - drag.py) / k));
            drag.y.scrollTop = drag.top;
        }
        drag.px = e.clientX; drag.py = e.clientY;
    }, true);

    ['pointerup', 'pointercancel'].forEach(function (n) {
        document.addEventListener(n, function (e) { if (drag && e.pointerId === drag.id) { stop(e); end(); } }, true);
    });
    window.addEventListener('blur', end);
})();
