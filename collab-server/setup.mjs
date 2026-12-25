// Puts the collaboration server on Neon, next to the Sozin-X accounts, and tests it. Safe to run again.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = 'square-butterfly-14766982';   // the Sozin-X project on Neon, the same as in Sozin-X-Login (not a secret)
const SLUG = 'xuancollab';
const here = dirname(fileURLToPath(import.meta.url));
const stop = (message) => { console.log('\nSTOPPED: ' + message); process.exit(1); };
// one command line, so it works the same on Windows; nothing in it comes from outside this file
const neon = (args, show) => spawnSync(`npx --yes neon@9 ${args}`, { cwd: here, shell: true, encoding: 'utf8', stdio: show ? 'inherit' : ['inherit', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
const json = (result) => { try { return JSON.parse(result.stdout.slice(result.stdout.search(/[[{]/))); } catch { return null; } };

if (Number(process.versions.node.split('.')[0]) < 20) { stop('Node.js 20 or newer is needed. Get the LTS version from https://nodejs.org'); }
const keyed = !!process.env.NEON_API_KEY;       // on GitHub (.github/workflows/collab-server.yml) a key signs in instead of the browser
console.log(keyed ? '1 of 3  Signing in to Neon with the key...' : '1 of 3  Signing in to Neon (your browser may open)...');
if (!keyed && neon('me', true).status !== 0 && neon('login', true).status !== 0) { stop('Neon sign-in did not finish. Run this again.'); }

console.log('2 of 3  Putting the server on Neon (about a minute)...');
if (neon(`functions deploy ${SLUG} --project-id ${PROJECT} --src dist/index.mjs --no-bundle`, true).status !== 0) { stop('Neon did not accept the server' + (keyed ? ' or the key (NEON_API_KEY)' : '') + '. Send Claude the message above.'); }

console.log('3 of 3  Testing it...');
const info = neon(`functions get ${SLUG} --project-id ${PROJECT} --output json`);
const find = (value) => {
    if (!value || typeof value !== 'object') { return null; }
    if (typeof value.invocation_url === 'string') { return value.invocation_url; }
    for (const inner of Object.values(value)) { const url = find(inner); if (url) { return url; } }
    return null;
};
const address = (find(json(info)) || '').replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/.test(address)) { stop('Could not find the server address. Send Claude this:\n' + info.stdout + info.stderr); }
let healthy = false, last = '';
for (let i = 0; i < 10 && !healthy; i++) {
    try {
        const answer = await fetch(address + '/health');
        last = answer.status + ' ' + (await answer.text()).slice(0, 200);
        healthy = answer.ok && last.includes('"news":true');
    } catch (error) { last = error.message; }
    if (!healthy) { await new Promise((done) => setTimeout(done, 3000)); }
}
if (!healthy) { stop('The server is up but not answering correctly. If the accounts were never set up, run "Set Up Accounts.bat" in Sozin-X-Login first. Otherwise send Claude this: ' + last); }

// the app and the website page both need the address. They already have it unless Neon gave a different one
const push = [];
const tell = (file, repo) => {
    if (!existsSync(file)) { console.log('Not found: ' + file); return; }
    const old = readFileSync(file, 'utf8'), now = old.replace(/server: "[^"]*"/, () => `server: ${JSON.stringify(address)}`);
    if (now !== old) { writeFileSync(file, now); push.push(repo); }
};
tell(join(here, '..', 'www', 'js', 'collab-config.js'), 'Edge-CAD');
tell(join(here, '..', '..', 'DaryleCoin', 'xuan-cad-login-config.js'), 'DaryleCoin');
console.log('\nDONE. Collaboration works.');
console.log(push.length ? 'Next: push ' + push.join(' and ') + ' to GitHub, because the server address changed.' : 'Nothing else to do.');
