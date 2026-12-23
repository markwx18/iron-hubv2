/* The go-live steps that need a token, in one run (docs/V7_OPS_SPEC.md section 7). Run it in a terminal from the repo
   folder, after the channels and the Trello board exist:

     node scripts/ops/go-live.mjs

   You paste each value once. Secrets are not shown, not written to a file and not put on a command line: they go to
   the commands through their input or environment. Press Enter at a question to skip that part, so it can be run again. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SECRETS_PAGE = 'https://github.com/markwx18/iron-hubv2/settings/secrets/actions';
const WEBHOOK = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;
const ID = /^\d{15,25}$/;

export const boardId = (s) => {
  const m = /trello\.com\/b\/([A-Za-z0-9]+)/.exec(s);
  return m ? m[1] : /^[A-Za-z0-9]{8,32}$/.test(s) ? s : '';
};

/* io: ask(q), hidden(q), exec(command, {cwd, env, input}) -> exit code, open(url), clip(text), log(line), root, env */
export async function goLive(io) {
  const { ask, hidden, exec, log, root } = io;
  const discord = path.join(root, 'discord');
  const stop = (why) => { log('\nStopped: ' + why + ' Fix that and run this again.'); return 1; };

  // Asks until the answer passes, three times. '' means skip.
  const want = async (get, q, ok) => {
    for (let i = 0; i < 3; i++) {
      const v = (await get(q)).trim();
      if (!v || ok(v)) return v;
      log('  That does not look right.');
    }
    return '';
  };

  log('\n1. The Worker');
  if (exec('npm install', { cwd: discord })) return stop('npm install failed.');
  if (exec('npx wrangler deploy', { cwd: discord })) return stop('the deploy failed.');

  log('\n2. Slash commands (Enter to skip)');
  const app = await want(ask, '  Application ID: ', (v) => ID.test(v));
  if (app) {
    const guild = await want(ask, '  Server ID: ', (v) => ID.test(v));
    const bot = guild && await want(hidden, '  Bot token (hidden): ', (v) => v.length > 40 && !/\s/.test(v));
    if (!bot) log('  Skipped.');
    else {
      const env = { ...io.env, DISCORD_APP_ID: app, DISCORD_GUILD_ID: guild, DISCORD_BOT_TOKEN: bot };
      if (exec('node register-commands.js', { cwd: discord, env })) return stop('the commands were not registered.');
      const answered = await ask('  In Discord, run /ironhub standards. Did it answer? (y/n): ');
      if (!/^y/i.test(answered.trim())) return stop('the command did not answer.');
    }
  }

  log('\n3. The two new webhooks (Enter to skip)');
  for (const [name, channel] of [['WEBHOOK_HEALTH', '#system-health'], ['WEBHOOK_ACTIVITY', '#agent-activity']]) {
    const url = await want(hidden, '  Webhook URL for ' + channel + ' (hidden): ', (v) => WEBHOOK.test(v));
    if (!url) { log('  Skipped.'); continue; }
    if (exec('npx wrangler secret put ' + name, { cwd: discord, input: url })) return stop(name + ' was not saved.');
  }

  log('\n4. Trello (Enter to skip)');
  const key = await want(hidden, '  API key (hidden): ', (v) => /^[0-9a-fA-F]{32}$/.test(v));
  if (!key) { log('  Skipped.\n\nDone.'); return 0; }
  log('  Opening Trello. Allow it, then copy the token it shows.');
  io.open('https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&name=IronHubOps&key=' + key);
  const token = await want(hidden, '  Token (hidden): ', (v) => v.length >= 32 && !/\s/.test(v));
  const board = token && boardId(await want(ask, "  The board's address: ", (v) => !!boardId(v)));
  if (!board) { log('  Skipped.\n\nDone.'); return 0; }
  const values = { TRELLO_KEY: key, TRELLO_TOKEN: token, TRELLO_BOARD_ID: board };
  if (exec('node scripts/ops/trello-setup.js', { cwd: root, env: { ...io.env, ...values } })) return stop('Trello refused the setup.');

  log('\n5. GitHub Actions secrets');
  if (exec('gh auth status', { cwd: root, quiet: true }) === 0) {
    for (const [name, value] of Object.entries(values))
      if (exec('gh secret set ' + name, { cwd: root, input: value })) return stop(name + ' was not saved on GitHub.');
  } else {
    log('  Opening the secrets page. For each one: New repository secret, type the name, paste, Add secret.');
    io.open(SECRETS_PAGE);
    for (const [name, value] of Object.entries(values)) {
      io.clip(value);
      await ask('  ' + name + ' is on your clipboard. Press Enter once it is added: ');
    }
    io.clip('');
  }
  log('\nDone. Watch #system-health for a day.');
  return 0;
}

export function hiddenQuestion(q, input = process.stdin, output = process.stdout) {
  return new Promise((resolve) => {
    let value = '';
    const onData = (chunk) => {
      // Arrow keys and a terminal's paste markers are escape sequences, not part of the value.
      for (const c of chunk.replace(/\u001b\[[0-9;]*[~A-Za-z]/g, '')) {
        if (c === '\r' || c === '\n') {
          input.off('data', onData);
          input.setRawMode(false);
          input.pause();
          output.write(value ? '(received)\n' : '\n');
          return resolve(value);
        }
        if (c === '\u0003') { input.setRawMode(false); output.write('\n'); process.exit(1); }
        if (c === '\b' || c === '\u007f') value = value.slice(0, -1);
        else if (c >= ' ') value += c;
      }
    };
    output.write(q);
    input.setRawMode(true);
    input.setEncoding('utf8');
    input.on('data', onData);
    input.resume();
  });
}

export const realIo = () => ({
  root: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'),
  env: process.env,
  log: (s) => console.log(s),
  hidden: hiddenQuestion,
  ask: async (q) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try { return await rl.question(q); } finally { rl.close(); }
  },
  // Every command is a fixed string: nothing typed is ever part of it.
  exec: (command, o) => spawnSync(command, {
    shell: true, cwd: o.cwd, env: o.env || process.env, input: o.input,
    stdio: o.quiet ? 'ignore' : o.input === undefined ? 'inherit' : ['pipe', 'inherit', 'inherit'],
  }).status,
  // Not through a shell: the address holds "&".
  open: (url) => { spawnSync('rundll32', ['url.dll,FileProtocolHandler', url]); },
  clip: (text) => { spawnSync('clip', { input: text }); },
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.stdin.isTTY) { console.error('Run this in a terminal window.'); process.exit(1); }
  goLive(realIo()).then((code) => process.exit(code), (e) => { console.error('Stopped: ' + (e && e.name || 'error')); process.exit(1); });
}
