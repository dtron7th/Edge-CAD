/* Messages: chat windows at the bottom right, for two people or a group, and voice calls.
   The server keeps the chats (collab-server/); the sound of a call goes straight between the tablets (WebRTC). */
(function () {
    'use strict';
    var A = window.EdgeCAD, UI = A.ui, AC = A.account, C = A.collab, h = UI.h, icon = AC.icon;
    var T = A.chat = {}, chats = [], open = [], known = false; // open: windows, the newest first
    var dock = h('div', { class: 'Chat_Dock' });
    document.querySelector('#app').appendChild(dock);
    var by = function (id) { return chats.filter(function (c) { return c.id === id; })[0]; };
    var others = function (c) { return c.people.filter(function (p) { return p.id !== AC.me.id; }); };
    var name = function (c) { return c.name && c.people.length > 2 ? c.name : others(c).map(function (p) { return p.name; }).join(', ') || c.name || 'Conversation'; };
    var oops = function (e) { A.toast(e.message, 'warn'); };
    var btn = function (ic, title, fn, cls) { return h('button', { class: 'Icon_Button ' + (cls || ''), title: title, 'aria-label': title, onclick: fn }, [icon(ic)]); };

    // ---------- the list under the Messages button ----------
    T.inbox = function (list) {
        var old = {}; chats.forEach(function (c) { old[c.id] = c; });
        chats = list;
        var n = 0;
        list.forEach(function (c) {
            var w = open.filter(function (x) { return x.id === c.id; })[0], was = old[c.id], from = c.last && c.people.filter(function (p) { return p.id === c.last.from; })[0];
            n += c.unread;
            if (known && !w && c.unread && c.last && !c.last.note && (!was || !was.last || was.last.id < c.last.id)) C.tell(from || others(c)[0] || AC.me, from ? from.name : name(c), c.last.body, function () { show(c.id); });
            var ringing = c.call.length && c.call.indexOf(AC.me.id) < 0 && !(was && was.call.length);
            if (known && ringing) { var who = c.people.filter(function (p) { return p.id === c.call[0]; })[0]; if (who) C.tell(who, who.name, 'started a voice call. Tap to open', function () { show(c.id); }); }
        });
        known = true;
        C.badge('#msgBtn', n);
        open.slice().forEach(function (w) { if (by(w.id)) w.update(); else w.close(); });
        callInbox();
    };
    T.list = function (anchor) {
        C.popover(anchor, 'Messages', chats.map(function (c) {
            var p = others(c)[0] || AC.me, words = !c.last ? 'No messages yet' : (c.last.note ? (c.people.filter(function (x) { return x.id === c.last.from; })[0] || { name: 'Someone' }).name + ' ' : c.last.from === AC.me.id ? 'You: ' : '') + c.last.body;
            return h('button', { class: 'Inbox_Row' + (c.unread ? ' New' : ''), onclick: function () { UI.closePopups(); show(c.id); } }, [AC.avatar(p), h('span', {}, [h('b', { text: name(c) }), h('em', { text: words })]), h('small', { text: c.unread ? String(c.unread) : c.last ? C.ago(c.last.at) : '' })]);
        }), AC.me ? 'No messages yet. Tap someone in the Collaboration tab to write to them.' : 'Log in to see your messages.');
    };
    document.querySelector('#msgBtn').addEventListener('click', function () { T.list(this); });
    T.reset = function () { chats = []; known = false; open.slice().forEach(function (w) { w.close(); }); hang(true); C.badge('#msgBtn', 0); };
    // the one-on-one chat with someone
    T.open = function (id) { AC.ask('/chat/open', { id: id }).then(function (r) { show(r.chat); }).catch(oops); };

    // ---------- a chat window ----------
    function show(id) {
        var w = open.filter(function (x) { return x.id === id; })[0];
        if (!w) { w = makeWindow(id); open.unshift(w); dock.prepend(w.el); fit(); }
        w.input.focus();
        return w;
    }
    function fit() { // as many windows as there is room for, the newest ones
        var k = UI.zoom || 1, room = Math.max(1, Math.floor((innerWidth / k - 20) / 330));
        while (open.length > room) open[open.length - 1].close();
    }
    window.addEventListener('resize', function () { setTimeout(fit, 300); });

    function makeWindow(id) {
        var w = { id: id }, last = 0, day = '', from = null, loading = false, again = false;
        var title = h('button', { class: 'Chat_Name' }), tools = h('div', { class: 'Chat_Tools' }), faces = h('div', { class: 'Chat_Faces' }), call = h('div', { class: 'Chat_Call', hidden: true });
        var log = h('div', { class: 'Chat_Log', role: 'log' }), input = w.input = h('textarea', { rows: 1, maxlength: 2000, placeholder: 'Message', 'aria-label': 'Message' }), send = btn('send', 'Send', go, 'Chat_Send');
        w.el = h('section', { class: 'Chat', 'aria-label': 'Chat' }, [h('header', {}, [title, tools]), call, faces, log, h('footer', {}, [input, send])]);
        w.el.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') w.close(); }); // typing here must not reach the command line
        w.close = function () { var i = open.indexOf(w); if (i >= 0) open.splice(i, 1); w.el.remove(); };
        input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
        input.addEventListener('input', function () { input.style.height = 'auto'; input.style.height = Math.min(96, input.scrollHeight) + 'px'; });
        title.addEventListener('click', function () {
            var c = by(id); if (!c || c.people.length < 3) return;
            UI.promptDialog('Group name', c.name || name(c), 'Save').then(function (v) { if (v) AC.ask('/chat/name', { chat: id, name: v }).catch(oops); });
        });
        function go() {
            var text = input.value.trim(); if (!text) return;
            send.disabled = true;
            AC.ask('/chat/send', { chat: id, text: text }).then(function () { if (input.value.trim() === text) { input.value = ''; input.style.height = 'auto'; } load(); }).catch(oops).then(function () { send.disabled = false; input.focus(); });
        }
        function load() {
            if (loading) { again = true; return; }
            loading = true;
            AC.ask('/chat/messages', { chat: id, after: last }).then(function (r) {
                var low = log.scrollHeight - log.scrollTop - log.clientHeight < 60 || !last;
                r.messages.forEach(add);
                if (low) log.scrollTop = log.scrollHeight;
                if (last && w.el.isConnected && !document.hidden) AC.ask('/chat/seen', { chat: id, id: last }).catch(function () { /* next time */ });
            }).catch(function (e) { if (e.status !== 410) oops(e); }).then(function () { loading = false; if (again) { again = false; load(); } });
        }
        function add(m) {
            if (m.id <= last) return;
            last = m.id;
            var at = new Date(m.at), d = at.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }), mine = AC.me && m.from === AC.me.id;
            if (d !== day) { day = d; from = null; log.appendChild(h('div', { class: 'Chat_Day', text: d })); }
            if (m.note) { from = null; log.appendChild(h('div', { class: 'Chat_Note', text: (mine ? 'You ' : m.name + ' ') + (mine ? m.body.replace(/^was /, 'were ') : m.body) })); return; }
            var p = { id: m.from, name: m.name, pic: m.pic }, first = from !== m.from; from = m.from;
            var face = mine ? null : first ? personFace(p) : h('span', { class: 'Face_Gap' });
            log.appendChild(h('div', { class: 'Chat_Line' + (mine ? ' Mine' : '') + (first ? ' First' : '') }, [face, h('div', { class: 'Chat_Text' }, [first && !mine && by(id) && by(id).people.length > 2 ? h('b', { text: m.name }) : null, h('p', { text: m.body, title: at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })])]));
        }
        // in a group, a tap (finger) or right click (mouse) on a picture opens that person's menu
        function personFace(p) {
            var el = AC.avatar(p), menu = function () {
                var c = by(id); if (!c || c.people.length < 3 || p.id === AC.me.id) return;
                el.dataset.menu = 'person';
                var list = [{ label: 'Start private chat', icon: 'message', fn: function () { T.open(p.id); } }];
                if (c.owner === AC.me.id && c.people.some(function (x) { return x.id === p.id; })) list.push({ label: 'Boot', icon: 'boot', fn: function () { AC.ask('/chat/boot', { chat: id, id: p.id }).catch(oops); } });
                UI.menu(el, list);
            };
            el.addEventListener('contextmenu', function (e) { e.preventDefault(); menu(); });
            el.addEventListener('click', function (e) { if (e.pointerType !== 'mouse') menu(); });
            return el;
        }
        w.update = function () {
            var c = by(id); if (!c) return;
            var group = c.people.length > 2, gone = c.people.length < 2, talking = K && K.chat === id;
            title.textContent = name(c); title.title = group ? 'Change the group name' : name(c); title.classList.toggle('Group', group);
            tools.innerHTML = '';
            tools.append(btn('leave', group ? 'Leave the group' : 'End the conversation', leave));
            if (!gone) tools.append(btn('phone', talking ? 'Hang up' : 'Voice call', function () { if (talking) hang(); else join(id); }, talking ? 'On' : ''),
                btn('plus', 'Add people', function () { var skip = {}; by(id).people.forEach(function (p) { skip[p.id] = true; }); C.pick('Add to the chat', 'Add', skip, function (list) { return AC.ask('/chat/add', { chat: id, ids: list.map(function (p) { return p.id; }) }); }); }));
            tools.append(btn('close', 'Close the window', w.close));
            faces.hidden = !group; faces.innerHTML = '';
            if (group) c.people.forEach(function (p) { faces.appendChild(personFace(p)); });
            input.disabled = send.disabled = gone; input.placeholder = gone ? 'This conversation has ended' : 'Message';
            call.hidden = !c.call.length && !talking; call.innerHTML = '';
            if (!call.hidden) {
                var on = c.people.filter(function (p) { return c.call.indexOf(p.id) >= 0; }).map(function (p) { return p.id === AC.me.id ? 'You' : p.name; });
                call.append(h('span', { class: 'Call_Dot' }), h('span', { class: 'Call_Who', text: talking && K.note || (on.length ? on.join(', ') : 'Connecting\u2026') }));
                if (talking) call.append(btn(K.muted ? 'micoff' : 'mic', K.muted ? 'Turn the microphone on' : 'Mute', mute, K.muted ? 'On' : ''), btn('hangup', 'Hang up', function () { hang(); }));
                else call.append(h('button', { class: 'Button Primary', text: 'Join', onclick: function () { join(id); } }));
            }
            if (c.last && c.last.id > last) load();
        };
        function leave() {
            var c = by(id), group = c && c.people.length > 2, out = function () { if (K && K.chat === id) hang(); return AC.ask('/chat/leave', { chat: id }).then(w.close).catch(oops); };
            if (!c || c.people.length < 2) { out(); return; }
            UI.choiceDialog(group ? 'Leave this group?' : 'End this conversation?', group ? 'You stop getting its messages.' : 'It disappears from your messages, and ' + name(c) + ' can\u2019t write in it anymore.', [{ label: 'Cancel', value: false }, { label: group ? 'Leave' : 'End', value: true, primary: true }]).then(function (yes) { if (yes) out(); });
        }
        w.load = load;
        w.update(); load();
        return w;
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) open.forEach(function (w) { w.load(); }); });

    // ================= voice calls =================
    // Everyone in the call has a direct connection to everyone else. Whoever joins calls the people who are already in.
    var ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
    var K = null, joining = false; // the call: { chat, mic, muted, peers: { person: { dev, pc, audio, wait } }, note, timer }
    T.inCall = function () { return !!K; };
    var refresh = function () { open.forEach(function (w) { w.update(); }); };
    function join(id) {
        if (joining) return;
        joining = true;
        if (K) hang();
        if (!navigator.mediaDevices || !window.RTCPeerConnection) { joining = false; A.toast('Voice calls do not work on this device', 'warn'); return; }
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (mic) {
            var k = K = { chat: id, mic: mic, muted: false, peers: {}, note: 'Connecting\u2026' };
            return AC.ask('/call/join', { chat: id, dev: AC.dev }).then(function (r) {
                if (K !== k) return;
                k.note = ''; k.since = Date.now();
                k.timer = setInterval(function () { AC.ask('/call/ping', { chat: id, dev: AC.dev }).then(function (x) { if (K === k && !x.on) hang(true); }).catch(function () { /* try again in a moment */ }); }, 10000);
                r.peers.forEach(function (p) {
                    var x = peer(p.id, p.dev);
                    x.pc.createOffer().then(function (o) { return x.pc.setLocalDescription(o); }).then(function () { tell(p.id, { sdp: x.pc.localDescription }); }).catch(function () { lost(p.id); });
                });
                show(id); refresh();
            }).catch(function (e) { if (K === k) hang(true); oops(e); });
        }, function (e) {
            A.toast(e && e.name === 'NotAllowedError' ? 'Allow the microphone for Xuan CAD in the tablet\u2019s settings to talk' : 'No microphone was found', 'warn');
        }).then(function () { joining = false; });
    }
    function tell(to, data) { if (K) AC.ask('/call/signal', { chat: K.chat, dev: AC.dev, to: to, data: data }).catch(function () { /* they left */ }); }
    function peer(id, dev) {
        drop(id);
        var pc = new RTCPeerConnection({ iceServers: ICE }), x = K.peers[id] = { dev: dev, pc: pc, wait: [], audio: new Audio() };
        x.audio.autoplay = true;
        K.mic.getTracks().forEach(function (t) { pc.addTrack(t, K.mic); });
        pc.ontrack = function (e) { x.audio.srcObject = e.streams[0]; x.audio.play().catch(function () { /* starts with the next touch */ }); };
        pc.onicecandidate = function (e) { if (e.candidate && K && K.peers[id] === x) tell(id, { ice: e.candidate }); };
        pc.onconnectionstatechange = function () { if (K && K.peers[id] === x && pc.connectionState === 'failed') lost(id); };
        return x;
    }
    function lost(id) {
        var c = K && by(K.chat), p = c && c.people.filter(function (y) { return y.id === id; })[0];
        drop(id); if (p) A.toast('The sound can\u2019t get through to ' + p.name + ' on this network', 'warn');
    }
    function drop(id) { var x = K && K.peers[id]; if (!x) return; delete K.peers[id]; x.pc.onicecandidate = x.pc.onconnectionstatechange = null; x.pc.close(); x.audio.srcObject = null; }
    T.signal = function (m) {
        if (!K || m.chat !== K.chat || !m.data) return;
        var x = K.peers[m.from], d = m.data;
        if (d.sdp && d.sdp.type === 'offer') {
            x = peer(m.from, m.dev);
            x.pc.setRemoteDescription(d.sdp).then(function () { return x.pc.createAnswer(); }).then(function (a) { return x.pc.setLocalDescription(a); }).then(function () { tell(m.from, { sdp: x.pc.localDescription }); late(x); }).catch(function () { lost(m.from); });
        } else if (!x || x.dev !== m.dev) return;
        else if (d.sdp) x.pc.setRemoteDescription(d.sdp).then(function () { late(x); }).catch(function () { lost(m.from); });
        else if (d.ice) { if (x.pc.remoteDescription) x.pc.addIceCandidate(d.ice).catch(function () { /* not usable here */ }); else x.wait.push(d.ice); }
    };
    function late(x) { x.wait.splice(0).forEach(function (i) { x.pc.addIceCandidate(i).catch(function () { /* not usable here */ }); }); }
    function mute() { K.muted = !K.muted; K.mic.getAudioTracks().forEach(function (t) { t.enabled = !K.muted; }); refresh(); }
    function hang(quiet) {
        var k = K; if (!k) return;
        clearInterval(k.timer); Object.keys(k.peers).forEach(drop); k.mic.getTracks().forEach(function (t) { t.stop(); });
        K = null; refresh();
        if (!quiet) AC.ask('/call/leave', { chat: k.chat, dev: AC.dev }).catch(function () { /* the server notices by itself */ });
    }
    function callInbox() { // someone hung up, or this chat is gone
        if (!K || !K.since) return;
        var c = by(K.chat);
        if (!c || c.people.length < 2) { hang(!c); return; }
        Object.keys(K.peers).forEach(function (id) { if (c.call.indexOf(id) < 0) drop(id); });
    }
    window.addEventListener('pagehide', function () { if (K) hang(); });
    T.debug = function () { return K && Object.keys(K.peers).map(function (i) { return K.peers[i].pc.connectionState; }); };
})();
