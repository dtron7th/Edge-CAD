// Sets up the Xuan AI server. Run it with "Set Up Xuan AI.bat". It is safe to run again.
// "Update Xuan AI Server.bat" runs it with the word update: it only sends the newest server code and checks it, with no questions.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), readline = require('readline/promises');
const HERE = __dirname, FUNCS = path.join(HERE, 'functions'), CONFIG = path.join(HERE, '..', 'www', 'js', 'ai-config.js'), RC = path.join(HERE, '.firebaserc');
const SITE = path.join(HERE, '..', '..', 'DaryleCoin', 'xuan-cad-config.js'); // the website, if its folder is beside this one
const REGION = 'us-central1', PRODUCTS = Object.values(require('./functions/products'));

const quote = (a) => /^[\w@:.,\/=-]+$/.test(a) ? a : '"' + a + '"';
function run(cmd, args, { cwd = HERE, read = false, ok = false, input } = {}) {
    const r = spawnSync([cmd, ...args].map(quote).join(' '), { cwd, shell: true, input, stdio: [input == null ? 'inherit' : 'pipe', read ? 'pipe' : 'inherit', read ? 'pipe' : 'inherit'], encoding: 'utf8', maxBuffer: 5e7 });
    if (r.status !== 0 && !ok) { if (read) console.log((r.stdout || '') + (r.stderr || '')); throw new Error('That step did not finish. Fix what it says above, then run this again.'); }
    return r;
}
const fb = (args, o) => run('npx', ['--yes', 'firebase-tools@16', ...args], o);
function json(args) { const r = fb([...args, '--json'], { read: true, ok: true }); try { const d = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); return d.status === 'success' ? d.result : null; } catch (e) { return null; } }
async function stripe(sk, method, route, body) {
    const form = new URLSearchParams(), put = (k, v) => { if (typeof v === 'object') Object.keys(v).forEach((x) => put(k ? k + '[' + x + ']' : x, v[x])); else form.append(k, String(v)); };
    put('', body || {});
    const get = method === 'GET', r = await fetch('https://api.stripe.com/v1' + route + (get ? '?' + form : ''), { method, body: get ? undefined : form.toString(), headers: { authorization: 'Bearer ' + sk, 'stripe-version': '2025-03-31.basil', 'content-type': 'application/x-www-form-urlencoded' } });
    const d = await r.json();
    if (!r.ok) throw new Error('Stripe said: ' + (d.error ? d.error.message : r.status));
    return d;
}
// the price of everything in functions/products.js; the ones that are already there stay as they are
async function prices(sk) {
    const made = {};
    for (const [p, monthly] of PRODUCTS.flatMap((x) => [[x, true], [x.max, true], [x.pack, false]]).filter(([x]) => x)) {
        const old = (await stripe(sk, 'GET', '/prices', { lookup_keys: [p.price], active: true })).data[0];
        made[p.price] = old || await stripe(sk, 'POST', '/prices', { currency: 'usd', unit_amount: p.cents, ...(monthly ? { recurring: { interval: 'month' } } : {}), lookup_key: p.price, product_data: { name: p.name } });
        console.log(old ? 'The ' + p.name + ' price is already there ($' + (old.unit_amount / 100).toFixed(2) + ').' : 'Made ' + p.name + ': $' + (p.cents / 100).toFixed(2) + (monthly ? ' a month.' : ', paid once.'));
    }
    // an app with a bigger plan gets its own page for managing the plan, where people can switch between the two
    const pages = (await stripe(sk, 'GET', '/billing_portal/configurations', { active: true, limit: 100 })).data;
    for (const p of PRODUCTS.filter((x) => x.max)) {
        const both = [made[p.price], made[p.max.price]].map((x) => ({ product: x.product, prices: [x.id] })), page = pages.find((c) => c.metadata && c.metadata.app === p.id);
        await stripe(sk, 'POST', '/billing_portal/configurations' + (page ? '/' + page.id : ''), {
            business_profile: { privacy_policy_url: 'https://sozin-x.com/xuan-cad-privacy.html', terms_of_service_url: 'https://sozin-x.com/xuan-cad-terms.html' }, metadata: { app: p.id },
            features: { invoice_history: { enabled: true }, payment_method_update: { enabled: true }, subscription_cancel: { enabled: true, mode: 'at_period_end' },
                subscription_update: { enabled: true, default_allowed_updates: ['price'], proration_behavior: 'always_invoice', products: both } }
        });
        console.log((page ? 'Updated' : 'Made') + ' the page where people change their ' + p.app + ' plan.');
    }
}
// the prices, the messages Stripe sends to the server, and the page where people manage their plan
async function setUpStripe(sk, hook, hookSecret, saveHookSecret) {
    const EVENTS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed'];
    await prices(sk);
    // Stripe shows a webhook's secret only once, when it is made. The mode is kept beside it so a test one is never used live.
    const mode = /_live_/.test(sk) ? 'live' : 'test', mark = path.join(HERE, '.stripe-mode');
    const mine = (await stripe(sk, 'GET', '/webhook_endpoints', { limit: 100 })).data.filter((w) => w.url === hook);
    const last = fs.existsSync(mark) ? fs.readFileSync(mark, 'utf8').trim() : '';
    if (mine.length === 1 && mine[0].status === 'enabled' && last === mode && hookSecret()) console.log('Stripe is already connected to the server.');
    else {
        for (const w of mine) await stripe(sk, 'DELETE', '/webhook_endpoints/' + w.id);
        const w = await stripe(sk, 'POST', '/webhook_endpoints', { url: hook, enabled_events: EVENTS, api_version: '2025-03-31.basil' });
        saveHookSecret(w.secret); fs.writeFileSync(mark, mode + '\n');
        console.log('Connected Stripe to the server (' + mode + ' mode).');
    }
    if (!(await stripe(sk, 'GET', '/billing_portal/configurations', { active: true, limit: 100 })).data.some((c) => !(c.metadata && c.metadata.app))) { // for the apps without a page of their own
        await stripe(sk, 'POST', '/billing_portal/configurations', {
            business_profile: { privacy_policy_url: 'https://sozin-x.com/xuan-cad-privacy.html', terms_of_service_url: 'https://sozin-x.com/xuan-cad-terms.html' },
            features: { invoice_history: { enabled: true }, payment_method_update: { enabled: true }, subscription_cancel: { enabled: true, mode: 'at_period_end' } }
        });
        console.log('Made the page where people change their card or cancel.');
    }
}
const send = (P) => {
    run('npm', ['install', '--no-audit', '--no-fund'], { cwd: FUNCS });
    fb(['deploy', '--only', 'auth,firestore:rules,functions', '--force', ...P]);
};
async function answers(server) { // is it up, and does it know Pro keys?
    for (let i = 0; i < 6; i++) {
        try { const r = await fetch(server + '/usage', { headers: { authorization: 'Key x' } }), d = await r.json(); if (r.status === 401 && d.error.code === 'key') return true; } catch (e) { /* still starting */ }
        await new Promise((r) => setTimeout(r, 5000));
    }
    return false;
}
async function claudeKey(P) { // '' when there is none; otherwise the saved key, tried out for free on Claude's list of models
    const r = fb(['functions:secrets:access', 'ANTHROPIC_API_KEY', ...P], { read: true, ok: true }), key = (/sk-ant-[\w-]+/.exec(r.status === 0 ? r.stdout : '') || [''])[0];
    if (!key) return { saved: false };
    try { const t = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } }); return { saved: true, refused: t.status === 401 || t.status === 403 }; } catch (e) { return { saved: true, refused: false }; }
}
const savedSecret = (name, P) => { const r = fb(['functions:secrets:access', name, ...P], { read: true, ok: true }); const m = /\b(?:sk|rk|whsec)_\w+/.exec(r.status === 0 ? r.stdout : ''); return m ? m[0] : ''; };
const step = (n, t) => console.log('\n[' + n + '/8] ' + t);

(async () => {
    const rl = () => readline.createInterface({ input: process.stdin, output: process.stdout });
    const ask = async (q) => { const r = rl(), a = (await r.question(q)).trim(); r.close(); return a; };
    if (+process.versions.node.split('.')[0] < 20) throw new Error('Node.js ' + process.versions.node + ' is too old. Install the LTS version from https://nodejs.org.');
    if (process.argv[2] === 'update') {
        let id = ''; try { id = JSON.parse(fs.readFileSync(RC, 'utf8')).projects.default || ''; } catch (e) { /* not set up */ }
        if (!id) throw new Error('Run "Set Up Xuan AI.bat" first.');
        const P = ['--project', id], server = 'https://' + REGION + '-' + id + '.cloudfunctions.net/xuanai';
        console.log('[1/4] Checking your Claude key');
        const k = await claudeKey(P);
        if (!k.saved || k.refused) throw new Error((k.saved ? 'Claude refused the saved key.' : 'No Claude key is saved, or you need to sign in to Google again.') + ' Run "Set Up Xuan AI.bat" and paste your key at step 4.');
        console.log('It works.\n\n[2/4] Checking the Pro prices in Stripe');
        const sk = savedSecret('STRIPE_SECRET_KEY', P);
        if (!sk) throw new Error('No Stripe key is saved. Run "Set Up Xuan AI.bat".');
        await prices(sk);
        console.log('Stripe is in ' + (/_live_/.test(sk) ? 'LIVE' : 'TEST') + ' mode.\n\n[3/4] Sending the newest server to Firebase (this takes a few minutes)');
        send(P);
        console.log('\n[4/4] Checking the server');
        if (!await answers(server)) throw new Error('The server did not answer at ' + server + '. Wait a few minutes and run this again.');
        console.log('\nDone. The server is up to date and checks Pro keys.');
        return;
    }
    console.log('This puts the Xuan AI server on Firebase and connects Xuan CAD to it.\nYou need a Google account with a payment card (Firebase Blaze plan), a Claude API key from https://platform.claude.com,\nand a Stripe account from https://stripe.com for the $30 a month subscriptions.');

    step(1, 'Sign in to Google'); fb(['login']);

    step(2, 'Firebase project');
    // always its own project: this server sets database rules and sign-in, which would overwrite those of another app
    let id = ''; try { id = JSON.parse(fs.readFileSync(RC, 'utf8')).projects.default || ''; } catch (e) { /* first time */ }
    if (id) console.log('Using ' + id);
    else {
        id = 'xuan-cad-' + Math.random().toString(36).slice(2, 7);
        console.log('Making a new project just for Xuan CAD: ' + id);
        fb(['projects:create', id, '--display-name', 'Xuan CAD']);
        fs.writeFileSync(RC, JSON.stringify({ projects: { default: id } }, null, 2) + '\n');
        console.log('\nNow turn on the Blaze plan for it (servers need it; Google only charges past the free amounts):\n  https://console.firebase.google.com/project/' + id + '/usage/details');
        await ask('Press Enter when the plan says Blaze... ');
    }
    const P = ['--project', id];

    step(3, 'Database');
    const dbs = json(['firestore:databases:list', ...P]);
    if (Array.isArray(dbs) && dbs.length) console.log('Already there.'); else fb(['firestore:databases:create', '(default)', '--location', 'nam5', ...P]);

    step(4, 'Claude API key');
    let ck = await claudeKey(P);
    if (ck.refused) console.log('Claude refused the saved key, so paste a new one.');
    if (!ck.saved || ck.refused || /^y/i.test(await ask('A key is already saved. Change it? (y/N) '))) {
        console.log('Paste your Claude API key (it starts with sk-ant-). It goes straight to Google Secret Manager, not into any file.');
        fb(['functions:secrets:set', 'ANTHROPIC_API_KEY', ...P]);
        ck = await claudeKey(P);
        if (!ck.saved || ck.refused) throw new Error('That Claude key did not work. Copy the whole key and run this again.');
    }

    step(5, 'Xuan CAD Pro payments (Stripe)');
    const server = 'https://' + REGION + '-' + id + '.cloudfunctions.net/xuanai';
    const secret = (name) => savedSecret(name, P);
    let sk = secret('STRIPE_SECRET_KEY');
    if (sk) console.log('A ' + (/_live_/.test(sk) ? 'LIVE' : 'TEST') + ' Stripe key is saved.');
    if (!sk || /^y/i.test(await ask('Change the Stripe key? (y/N) '))) {
        console.log('Paste your Stripe secret key from https://dashboard.stripe.com/apikeys.\nStart with the TEST key (sk_test_...): you can buy Pro with a pretend card. Run this again with the LIVE key (sk_live_...) when it works.');
        fb(['functions:secrets:set', 'STRIPE_SECRET_KEY', ...P]);
        sk = secret('STRIPE_SECRET_KEY');
    }
    if (!sk) throw new Error('That does not look like a Stripe secret key (it starts with sk_test_ or sk_live_). Run this again.');
    await setUpStripe(sk, server + '/stripe', () => secret('STRIPE_WEBHOOK_SECRET'), (v) => {
        fb(['functions:secrets:set', 'STRIPE_WEBHOOK_SECRET', '--data-file', '-', '--force', ...P], { input: v });
    });

    step(6, 'Sending the server to Firebase (this takes a few minutes)');
    send(P);

    step(7, 'Connecting Xuan CAD');
    let apps = json(['apps:list', 'WEB', ...P]) || [];
    if (!apps.length) { fb(['apps:create', 'WEB', 'Xuan CAD', ...P]); apps = json(['apps:list', 'WEB', ...P]) || []; }
    const sdk = apps.length && json(['apps:sdkconfig', 'WEB', apps[0].appId, ...P]);
    const key = sdk && ((sdk.sdkConfig && sdk.sdkConfig.apiKey) || (/"?apiKey"?\s*:\s*"([^"]+)"/.exec(JSON.stringify(sdk).replace(/\\"/g, '"')) || [])[1]);
    if (!key) throw new Error('The server is up, but the Firebase web key could not be read. Run this again.');

    step(8, 'Checking the server');
    if (!await answers(server)) throw new Error('The server did not answer at ' + server + ', so Xuan CAD was left as it was. Wait a few minutes and run this again.');
    const old = fs.readFileSync(CONFIG, 'utf8');
    fs.writeFileSync(CONFIG, old.replace(/window\.EDGE_AI = .*/, () => 'window.EDGE_AI = ' + JSON.stringify({ server, firebaseKey: key }) + ';'));
    if (fs.existsSync(path.dirname(SITE))) {
        fs.writeFileSync(SITE, '// Where Xuan CAD Pro is sold and checked. Written by "Set Up Xuan AI.bat" in Edge-CAD. Both values are public; never put a secret key here.\nwindow.EDGE_CAD_PRO = ' + JSON.stringify({ server, firebaseKey: key, test: !/_live_/.test(sk) }) + ';\n');
        console.log('The website is connected too.');
    } else console.log('The website folder was not found beside this one. Put this in DaryleCoin/xuan-cad-config.js:\nwindow.EDGE_CAD_PRO = ' + JSON.stringify({ server, firebaseKey: key, test: !/_live_/.test(sk) }) + ';');
    console.log('\nDone. Xuan AI is on.\n1. Set a monthly spending limit in the Claude Console: https://platform.claude.com\n2. Open www/index.html with Live Server to try it, then commit and push so tablets get it.\n3. Open xuan-cad.html to try buying Pro' + (/_live_/.test(sk) ? '.' : ' with the test card 4242 4242 4242 4242, any future date and any code. Real cards work only after you run this again with the live key.'));
})().catch((e) => { console.error('\n' + e.message); process.exitCode = 1; });
