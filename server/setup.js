// Sets up (or updates) the Edge AI server. Run it with "Set Up Edge AI.bat". It is safe to run again.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), readline = require('readline/promises');
const HERE = __dirname, FUNCS = path.join(HERE, 'functions'), CONFIG = path.join(HERE, '..', 'www', 'js', 'ai-config.js'), RC = path.join(HERE, '.firebaserc');
const REGION = 'us-central1';

const quote = (a) => /^[\w@:.,\/=-]+$/.test(a) ? a : '"' + a + '"';
function run(cmd, args, { cwd = HERE, read = false, ok = false } = {}) {
    const r = spawnSync([cmd, ...args].map(quote).join(' '), { cwd, shell: true, stdio: ['inherit', read ? 'pipe' : 'inherit', read ? 'pipe' : 'inherit'], encoding: 'utf8', maxBuffer: 5e7 });
    if (r.status !== 0 && !ok) { if (read) console.log((r.stdout || '') + (r.stderr || '')); throw new Error('That step did not finish. Fix what it says above, then run this again.'); }
    return r;
}
const fb = (args, o) => run('npx', ['--yes', 'firebase-tools@16', ...args], o);
function json(args) { const r = fb([...args, '--json'], { read: true, ok: true }); try { const d = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); return d.status === 'success' ? d.result : null; } catch (e) { return null; } }
const step = (n, t) => console.log('\n[' + n + '/7] ' + t);

(async () => {
    const rl = () => readline.createInterface({ input: process.stdin, output: process.stdout });
    const ask = async (q) => { const r = rl(), a = (await r.question(q)).trim(); r.close(); return a; };
    if (+process.versions.node.split('.')[0] < 20) throw new Error('Node.js ' + process.versions.node + ' is too old. Install the LTS version from https://nodejs.org.');
    console.log('This puts the Edge AI server on Firebase and connects Edge CAD to it.\nYou need a Google account with a payment card (Firebase Blaze plan), and a Claude API key from https://platform.claude.com.');

    step(1, 'Sign in to Google'); fb(['login']);

    step(2, 'Firebase project');
    // always its own project: this server sets database rules and sign-in, which would overwrite those of another app
    let id = ''; try { id = JSON.parse(fs.readFileSync(RC, 'utf8')).projects.default || ''; } catch (e) { /* first time */ }
    if (id) console.log('Using ' + id);
    else {
        id = 'edge-cad-' + Math.random().toString(36).slice(2, 7);
        console.log('Making a new project just for Edge CAD: ' + id);
        fb(['projects:create', id, '--display-name', 'Edge CAD']);
        fs.writeFileSync(RC, JSON.stringify({ projects: { default: id } }, null, 2) + '\n');
        console.log('\nNow turn on the Blaze plan for it (servers need it; Google only charges past the free amounts):\n  https://console.firebase.google.com/project/' + id + '/usage/details');
        await ask('Press Enter when the plan says Blaze... ');
    }
    const P = ['--project', id];

    step(3, 'Database');
    const dbs = json(['firestore:databases:list', ...P]);
    if (Array.isArray(dbs) && dbs.length) console.log('Already there.'); else fb(['firestore:databases:create', '(default)', '--location', 'nam5', ...P]);

    step(4, 'Claude API key');
    const has = fb(['functions:secrets:get', 'ANTHROPIC_API_KEY', ...P], { read: true, ok: true }).status === 0;
    if (!has || /^y/i.test(await ask('A key is already saved. Change it? (y/N) '))) {
        console.log('Paste your Claude API key (it starts with sk-ant-). It goes straight to Google Secret Manager, not into any file.');
        fb(['functions:secrets:set', 'ANTHROPIC_API_KEY', ...P]);
    }

    step(5, 'Sending the server to Firebase (this takes a few minutes)');
    run('npm', ['install', '--no-audit', '--no-fund'], { cwd: FUNCS });
    fb(['deploy', '--only', 'auth,firestore:rules,functions', '--force', ...P]);

    step(6, 'Connecting Edge CAD');
    let apps = json(['apps:list', 'WEB', ...P]) || [];
    if (!apps.length) { fb(['apps:create', 'WEB', 'Edge CAD', ...P]); apps = json(['apps:list', 'WEB', ...P]) || []; }
    const sdk = apps.length && json(['apps:sdkconfig', 'WEB', apps[0].appId, ...P]);
    const key = sdk && ((sdk.sdkConfig && sdk.sdkConfig.apiKey) || (/"?apiKey"?\s*:\s*"([^"]+)"/.exec(JSON.stringify(sdk).replace(/\\"/g, '"')) || [])[1]);
    if (!key) throw new Error('The server is up, but the Firebase web key could not be read. Run this again.');
    const server = 'https://' + REGION + '-' + id + '.cloudfunctions.net/edgeai';

    step(7, 'Checking the server');
    let good = false;
    for (let i = 0; i < 6 && !good; i++) {
        try { const r = await fetch(server + '/usage'), d = await r.json(); good = r.status === 401 && d.error.code === 'signin'; } catch (e) { /* still starting */ }
        if (!good) await new Promise((r) => setTimeout(r, 5000));
    }
    if (!good) throw new Error('The server did not answer at ' + server + ', so Edge CAD was left as it was. Wait a few minutes and run this again.');
    const old = fs.readFileSync(CONFIG, 'utf8');
    fs.writeFileSync(CONFIG, old.replace(/window\.EDGE_AI = .*/, () => 'window.EDGE_AI = ' + JSON.stringify({ server, firebaseKey: key }) + ';'));
    console.log('\nDone. Edge AI is on.\n1. Set a monthly spending limit in the Claude Console: https://platform.claude.com\n2. Open www/index.html with Live Server to try it, then commit and push so tablets get it.');
})().catch((e) => { console.error('\n' + e.message); process.exitCode = 1; });
