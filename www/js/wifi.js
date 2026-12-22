/* Wi-Fi light in the status bar: green dot + "Wi-Fi" when the tablet is on Wi-Fi, red dot + "No Wi-Fi" when it is not.
   Mobile data is not Wi-Fi, so it shows red; tapping the light says which connection is in use.
   Android only tells the app about its connection with the ACCESS_NETWORK_STATE permission (AndroidManifest.xml). */
(function () {
    'use strict';
    var A = window.EdgeCAD, net = navigator.connection, b = document.querySelector('#wifiLight');
    function state() {
        var type = net && net.type; // browsers on a computer do not say which kind: then online counts as Wi-Fi
        if (!navigator.onLine || type === 'none') return { on: false, more: 'No Wi-Fi: this tablet is offline' };
        if (type === 'cellular') return { on: false, more: 'No Wi-Fi: using mobile data' };
        if (type === 'ethernet') return { on: false, more: 'No Wi-Fi: using a network cable' };
        if (type === 'bluetooth') return { on: false, more: 'No Wi-Fi: using Bluetooth internet' };
        return { on: true, more: 'Connected to Wi-Fi' };
    }
    function update() {
        var s = state();
        b.classList.toggle('Off', !s.on);
        b.title = s.more;
        b.lastElementChild.textContent = s.on ? 'Wi-Fi' : 'No Wi-Fi';
    }
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    if (net && net.addEventListener) net.addEventListener('change', update);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) update(); });
    b.addEventListener('click', function () { update(); A.toast(state().more, state().on ? '' : 'warn'); });
    update();
})();
