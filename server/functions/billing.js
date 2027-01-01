// The monthly subscriptions (products.js): Xuan CAD Pro and Open Earth Pro, sold on sozin-x.com through Stripe. Card details only ever go to Stripe.
// Stripe is asked for the truth every time something changes, so late, repeated or out-of-order messages do no harm.
const crypto = require('crypto');
// product.price is the price's lookup key in Stripe. setup.js makes the prices: $30 a month each
const VERSION = '2025-03-31.basil';
const GOOD = ['active', 'trialing'];

function signed(raw, header, secret, now) { // is this message really from Stripe?
    const parts = String(header || '').split(',').map((p) => p.split('='));
    const t = (parts.find((p) => p[0] === 't') || [])[1];
    if (!secret || !t || Math.abs(now / 1000 - t) > 300) return false;
    const want = crypto.createHmac('sha256', secret).update(t + '.').update(raw).digest();
    return parts.some((p) => { if (p[0] !== 'v1') return false; const got = Buffer.from(p[1] || '', 'hex'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
}

function createBilling({ db, fetch, stripeKey, hookSecret, now, Fail, log, product }) {
    const ref = (uid) => db.collection(product.plans).doc(uid);
    const live = () => /_live_/.test(stripeKey()); // plans bought with test cards stop counting once a live key is in use
    let price = null;

    async function stripe(method, path, body, idem) {
        const form = new URLSearchParams();
        const put = (k, v) => { if (v == null) return; if (typeof v === 'object') Object.keys(v).forEach((x) => put(k ? k + '[' + x + ']' : x, v[x])); else form.append(k, String(v)); };
        put('', body || {});
        const q = form.toString(), get = method === 'GET';
        const r = await fetch('https://api.stripe.com/v1' + path + (get && q ? '?' + q : ''), {
            method, body: get || method === 'DELETE' ? undefined : q,
            headers: { authorization: 'Bearer ' + stripeKey(), 'stripe-version': VERSION, 'content-type': 'application/x-www-form-urlencoded', ...(idem ? { 'idempotency-key': idem } : {}) }
        });
        const d = await r.json();
        if (!r.ok) { const e = new Error((d.error && d.error.message) || 'Stripe ' + r.status); e.stripe = d.error && d.error.code; e.param = d.error && d.error.param; throw e; }
        return d;
    }
    const down = (e) => { if (e instanceof Fail) throw e; log.error('Stripe', e.message); throw new Fail(503, 'payments', 'Payments are not available right now. Try again in a few minutes.'); };

    async function read(uid) { const p = (await ref(uid).get()).data(); return p && p.live === live() ? p : null; }
    const isPro = (p) => !!p && GOOD.includes(p.status) && (p.until || 0) + 2 * 86400e3 > now(); // two days' grace while a renewal goes through
    const shown = (p) => ({ pro: isPro(p), status: p ? p.status || 'none' : 'none', until: (p && p.until) || 0, ending: !!(p && p.ending) });

    async function update(uid) { // copy this person's newest state from Stripe
        const p = await read(uid);
        if (!p || !p.customer) return p;
        const subs = (await stripe('GET', '/subscriptions', { customer: p.customer, status: 'all', limit: 20 })).data;
        const s = subs.find((x) => GOOD.includes(x.status)) || subs.find((x) => ['past_due', 'unpaid', 'incomplete', 'paused'].includes(x.status)) || subs[0];
        const item = s && s.items.data[0];
        const n = { ...p, status: s ? s.status : 'none', subscription: s ? s.id : '', until: s ? 1000 * ((item && item.current_period_end) || s.current_period_end || 0) : 0, ending: !!(s && (s.cancel_at_period_end || s.cancel_at)) };
        await ref(uid).set(n);
        return n;
    }

    async function subscribe(user, site, gone) {
        // test cards are for trying it out on your own computer: on the public site they would give Pro away
        if (!live() && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(site)) throw new Fail(503, 'soon', product.name + ' opens soon.');
        try {
            let p = gone ? null : await read(user.uid);
            if (p) p = await update(user.uid);
            if (isPro(p)) throw new Fail(409, 'already', 'You already have ' + product.name + '.');
            if (p && ['past_due', 'unpaid'].includes(p.status)) return portal(user, site); // fix the card on the plan they have, not a second plan
            if (!p) {
                const c = await stripe('POST', '/customers', { email: user.email || undefined, name: user.name || undefined, metadata: { uid: user.uid, product: product.id } }, 'customer-' + (product.id === 'cad' ? '' : product.id + '-') + user.uid + (gone || ''));
                p = { customer: c.id, live: live(), status: 'none', subscription: '', until: 0, ending: false };
                await ref(user.uid).set(p);
            }
            const back = site + product.page;
            const open = (await stripe('GET', '/checkout/sessions', { customer: p.customer, status: 'open', limit: 10 })).data.find((s) => String(s.success_url).startsWith(back));
            if (open) return open.url; // the same checkout in two tabs, never two subscriptions
            if (!price) {
                const found = (await stripe('GET', '/prices', { lookup_keys: { 0: product.price }, active: true, limit: 1 })).data[0];
                if (!found) throw new Error('no active price with lookup key ' + product.price);
                price = found.id;
            }
            return (await stripe('POST', '/checkout/sessions', {
                mode: 'subscription', customer: p.customer, client_reference_id: user.uid,
                line_items: { 0: { price, quantity: 1 } }, allow_promotion_codes: true, payment_method_collection: 'if_required',
                subscription_data: { metadata: { uid: user.uid, product: product.id } },
                success_url: back + '?pro=done', cancel_url: back + '?pro=back'
            })).url;
        } catch (e) {
            price = null;
            if (!gone && e.stripe === 'resource_missing' && e.param === 'customer') { const p = await read(user.uid); return subscribe(user, site, '-' + ((p && p.customer) || 'new')); } // removed in the Stripe dashboard: start again
            return down(e);
        }
    }
    async function portal(user, site) { // change the card, see receipts, cancel
        const p = await read(user.uid);
        if (!p || !p.customer) throw new Fail(404, 'none', 'There is no subscription on this account.');
        try {
            // a page made by the setup script is not Stripe's "default" one, so name it
            const pages = (await stripe('GET', '/billing_portal/configurations', { active: true, limit: 100 })).data, page = pages.find((c) => c.is_default) || pages[0];
            return (await stripe('POST', '/billing_portal/sessions', { customer: p.customer, configuration: page && page.id, return_url: site + product.page + '?pro=back' })).url;
        } catch (e) { return down(e); }
    }
    async function sync(uid) { try { return await update(uid); } catch (e) { return down(e); } }

    async function hook(raw, header) {
        if (!signed(raw, header, hookSecret(), now())) throw new Fail(400, 'signature', 'Not from Stripe.');
        const ev = JSON.parse(raw), o = ev.data.object;
        if (!/^(checkout\.session\.completed|customer\.subscription\.)/.test(ev.type) || ev.livemode !== live()) return;
        const uid = (o.metadata && o.metadata.uid) || o.client_reference_id; // every product gets to see the message; only the one whose customer it is acts
        if (uid) { const p = await read(uid); if (p && p.customer === o.customer) await update(uid); }
    }
    async function close(uid) { // the account is being deleted: stop charging first
        const p = await read(uid);
        if (!p || !p.customer) return;
        try {
            const subs = (await stripe('GET', '/subscriptions', { customer: p.customer, status: 'all', limit: 20 })).data;
            for (const s of subs) if (!['canceled', 'incomplete_expired'].includes(s.status)) await stripe('DELETE', '/subscriptions/' + s.id);
            for (const s of (await stripe('GET', '/checkout/sessions', { customer: p.customer, status: 'open', limit: 10 })).data) await stripe('POST', '/checkout/sessions/' + s.id + '/expire');
        } catch (e) { log.error('cancel failed', uid, e.message); throw new Fail(503, 'payments', 'Your subscription could not be cancelled just now, so the account was not deleted. Try again in a few minutes.'); }
        await ref(uid).delete();
    }
    return { read, isPro, shown, subscribe, portal, sync, hook, close };
}
module.exports = { createBilling, signed };
