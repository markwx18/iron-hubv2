/* Creates the ops board's seven lists, once (docs/V7_OPS_SPEC.md, "Your checklist"). Safe to run again: it only makes
   the lists that are missing. Run it on your own PC with TRELLO_KEY, TRELLO_TOKEN and TRELLO_BOARD_ID set. It prints
   list names and HTTP status numbers, never a key, a token or an address. */
import { pathToFileURL } from 'node:url';
import { LISTS, OpsError, trelloClient } from './trello-sync.js';

export async function runSetup({ env, fetch: fetchFn, log }) {
  if (!env.TRELLO_KEY || !env.TRELLO_TOKEN || !env.TRELLO_BOARD_ID) {
    log('ops setup: set TRELLO_KEY, TRELLO_TOKEN and TRELLO_BOARD_ID first (docs/V7_OPS_SPEC.md)');
    return 1;
  }
  const trello = trelloClient(env, fetchFn);
  try {
    // The address holds the board's short code; making a list needs its full id.
    const board = await trello('reading the board', 'GET', '/boards/' + encodeURIComponent(env.TRELLO_BOARD_ID) + '?fields=id');
    const have = await trello('reading the lists', 'GET', '/boards/' + board.id + '/lists?fields=name');
    const names = have.map((l) => l.name);
    const made = [];
    for (const name of LISTS) {
      if (names.indexOf(name) >= 0) continue;
      await trello('creating a list', 'POST', '/lists', { name, idBoard: board.id, pos: 'bottom' });
      made.push(name);
    }
    log('ops setup: ' + (made.length ? 'created ' + made.join(', ') : 'all seven lists were already there'));
    return 0;
  } catch (e) {
    log('ops setup: failed (' + (e instanceof OpsError ? e.step + (e.status ? ', HTTP ' + e.status : '') : 'unexpected') + ')');
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSetup({ env: process.env, fetch, log: (s) => console.log(s) }).then((code) => process.exit(code), () => process.exit(1));
}
