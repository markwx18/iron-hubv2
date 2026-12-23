/* go-live.mjs against fake commands and a fake keyboard: nothing here deploys, sets a secret, opens a page or
   reaches a network.
     node scripts/ops/test_go_live.js */
import { EventEmitter } from 'node:events';
import { boardId, goLive, hiddenQuestion, realIo } from './go-live.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, got) => { if (cond) pass++; else { fail++; console.log('FAIL ' + name + (got === undefined ? '' : ' :: ' + got)); } };

const APP = '111111111111111111', GUILD = '222222222222222222';
const BOT = 'BOTSECRET.' + 'x'.repeat(50);
const HOOK1 = 'https://discord.com/api/webhooks/50/HEALTHSECRET', HOOK2 = 'https://discord.com/api/webhooks/60/ACTIVITYSECRET';
const KEY = 'ab'.repeat(16), TOKEN = 'ATTATOKENSECRET' + 'y'.repeat(40), BOARD = 'https://trello.com/b/AbCd1234/iron-hub-ops';
const SECRETS = [BOT, HOOK1, HOOK2, KEY, TOKEN];
const FULL = [APP, GUILD, BOT, 'y', HOOK1, HOOK2, KEY, TOKEN, BOARD, '', '', ''];

async function run(answers, opts = {}) {
  const q = answers.slice(), calls = [], logs = [], opened = [], clips = [], asked = [];
  const next = (kind) => async (question) => { asked.push({ kind, question }); return q.length ? q.shift() : ''; };
  const code = await goLive({
    root: '/repo', env: { PATH: 'p' }, log: (s) => logs.push(s), ask: next('shown'), hidden: next('hidden'),
    exec: (command, o) => { calls.push({ command, ...o }); return opts.fails && opts.fails.test(command) ? 1 : /^gh /.test(command) && !opts.gh ? 1 : 0; },
    open: (u) => opened.push(u), clip: (t) => clips.push(t),
  });
  return { code, calls, logs: logs.join('\n'), opened, clips, asked, ran: calls.map((c) => c.command) };
}

const full = await run(FULL);
ok('full run: succeeds, in the go-live order', full.code === 0 && full.ran.join(' | ') === [
  'npm install', 'npx wrangler deploy', 'node register-commands.js', 'npx wrangler secret put WEBHOOK_HEALTH',
  'npx wrangler secret put WEBHOOK_ACTIVITY', 'node scripts/ops/trello-setup.js', 'gh auth status'].join(' | '), full.ran.join(' | '));
ok('no secret is on a command line', full.ran.every((c) => SECRETS.every((s) => c.indexOf(s) < 0)));
ok('no secret is logged or in a question', SECRETS.every((s) => (full.logs + full.asked.map((a) => a.question).join()).indexOf(s) < 0));
ok('every secret is asked hidden', full.asked.filter((a) => /token:|token \(|URL|API key/i.test(a.question)).map((a) => a.kind).join() === 'hidden,hidden,hidden,hidden,hidden',
  full.asked.map((a) => a.kind + ':' + a.question).join());
const reg = full.calls.find((c) => /register/.test(c.command));
ok('the bot token goes by environment', reg.env.DISCORD_BOT_TOKEN === BOT && reg.env.DISCORD_APP_ID === APP && reg.env.DISCORD_GUILD_ID === GUILD && reg.env.PATH === 'p');
const puts = full.calls.filter((c) => /secret put/.test(c.command));
ok('each webhook goes by input to its own name', puts[0].input === HOOK1 && puts[1].input === HOOK2);
const tr = full.calls.find((c) => /trello-setup/.test(c.command));
ok('the Trello values go by environment, the board as its id', tr.env.TRELLO_KEY === KEY && tr.env.TRELLO_TOKEN === TOKEN && tr.env.TRELLO_BOARD_ID === 'AbCd1234');
ok('without gh: each value is offered on the clipboard, then cleared', full.clips.join() === [KEY, TOKEN, 'AbCd1234', ''].join() && full.opened.length === 2);

const gh = await run(FULL, { gh: true });
const sets = gh.calls.filter((c) => /^gh secret set/.test(c.command));
ok('with gh: set by input, clipboard untouched', gh.code === 0 && gh.clips.length === 0 && sets.length === 3 && sets.map((c) => c.input).join() === [KEY, TOKEN, 'AbCd1234'].join());

const skip = await run([]);
ok('all skipped: only the install and deploy', skip.code === 0 && skip.ran.join() === 'npm install,npx wrangler deploy' && skip.opened.length === 0 && skip.clips.length === 0, skip.ran.join());
const bad = await run(['', 'https://example.com/hook', 'nope', 'http://discord.com/api/webhooks/1/a', '', '']);
ok('a wrong webhook address is never saved', !bad.ran.some((c) => /secret put/.test(c)), bad.ran.join());
for (const [name, re, stopsBefore] of [
  ['deploy', /wrangler deploy/, /register|secret put|trello/], ['commands', /register-commands/, /secret put|trello/],
  ['webhook', /WEBHOOK_HEALTH/, /WEBHOOK_ACTIVITY|trello/], ['Trello setup', /trello-setup/, /^gh /]]) {
  const r = await run(FULL, { fails: re });
  ok('a failed ' + name + ' stops there', r.code === 1 && !r.ran.some((c) => stopsBefore.test(c)) && r.clips.length === 0, r.ran.join());
}
const no = await run([APP, GUILD, BOT, 'n', HOOK1]);
ok('no answer from /ironhub stops before the webhooks', no.code === 1 && !no.ran.some((c) => /secret put/.test(c)), no.ran.join());

ok('board id: from an address or bare, nothing else', boardId(BOARD) === 'AbCd1234' && boardId('AbCd1234') === 'AbCd1234' && boardId('my board') === '' && boardId('https://trello.com/c/x') === '');

/* The keyboard: what is typed or pasted comes back whole and is never written to the screen. */
async function typed(chunks) {
  const input = new EventEmitter(), raw = [];
  Object.assign(input, { setRawMode: (v) => raw.push(v), setEncoding() {}, resume() {}, pause() {} });
  let shown = '';
  const p = hiddenQuestion('Q: ', input, { write: (s) => { shown += s; } });
  chunks.forEach((c) => input.emit('data', c));
  return { value: await p, shown, raw: raw.join() };
}
const paste = await typed([HOOK1 + '\r']);
ok('keyboard: a paste comes back whole', paste.value === HOOK1, paste.value);
ok('keyboard: nothing typed is shown, and raw mode is put back', paste.shown === 'Q: (received)\n' && paste.raw === 'true,false', paste.shown + paste.raw);
const edited = await typed(['abx', '\u007f', '\u001b[A', '\u001b[200~cd\u001b[201~', '\r']);
ok('keyboard: backspace works and escape sequences are dropped', edited.value === 'abcd', JSON.stringify(edited.value));
ok('keyboard: Enter alone is a skip', (await typed(['\r'])).value === '');

/* The real shell: the input reaches the command, and its exit code comes back. */
const real = realIo(), here = process.cwd();
ok('shell: input reaches the command', real.exec('node -e "let s=\'\';process.stdin.on(\'data\',d=>s+=d).on(\'end\',()=>process.exit(s===\'abc&def\'?0:3))"', { cwd: here, input: 'abc&def' }) === 0);
ok('shell: a failing or missing command is not a success', real.exec('node -e "process.exit(2)"', { cwd: here, quiet: true }) === 2 && real.exec('nosuchcommand-xyz', { cwd: here, quiet: true }) !== 0);

console.log('RESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
