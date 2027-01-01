/* Drawings that another app hands over (OpenDrawingPlugin.java): Open Earth's "Export to Xuan CAD" opens its blueprints here.
   The drawing opens as a new tab that is not saved yet, and the start window makes way for it. */
(function () {
    'use strict';
    var A = window.EdgeCAD, cap = window.Capacitor, plugin = cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.OpenDrawing;
    A.handoff = function (name, text) {
        var before = A.doc;
        A.files.openText(name, text);
        if (A.doc === before) return;
        var go = document.querySelector('.Splash_Open');
        if (go) go.click();
        requestAnimationFrame(function () { A.zoomExtents(); }); // the drawing area has its size now
    };
    if (!plugin) return;
    var take = function () {
        plugin.take().then(function (r) { if (r && r.text) A.handoff(r.name, r.text); }).catch(function (e) { A.toast((e && e.message) || 'That drawing could not be opened', 'warn'); });
    };
    plugin.addListener('drawing', take);
    take();
})();
