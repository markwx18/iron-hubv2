#!/usr/bin/env node
/* Iron Hub — sync gist recovery tool.
 *
 * A gist keeps every revision forever, so an overwrite by a stale device is recoverable:
 * find the last revision written before the bad push and re-publish its payload.
 *
 * Usage (needs a GitHub token with the `gist` scope — the same one in Settings > Sync):
 *
 *   GH_TOKEN=ghp_xxx GIST_ID=abc123 node scripts/gist_restore.js list
 *   GH_TOKEN=ghp_xxx GIST_ID=abc123 node scripts/gist_restore.js show <sha>
 *   GH_TOKEN=ghp_xxx GIST_ID=abc123 node scripts/gist_restore.js restore <sha>
 *
 * `list` walks the revision history and prints, for each one, what the payload actually
 * CONTAINS (newest session, session count, newest weigh-in) rather than just its timestamp —
 * a stale push carries a fresh timestamp over old content, so the stamp alone cannot tell you
 * which revision is the good one.
 *
 * `restore` re-stamps `exportedAt` to now before pushing. That is load-bearing: every device
 * already advanced its `changedAt` watermark when it swallowed the bad snapshot, and
 * autoPullOnLoad()/bgSyncTick() only apply a pull when `exportedAt > changedAt`. Re-publishing
 * the old payload with its ORIGINAL stamp would sit on the gist and be ignored by every device.
 * It also writes the current (bad) gist content to disk first, so restore is itself undoable.
 */
const GIST_FILE = 'ironhub_data.json';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const GIST  = process.env.GIST_ID;

const MAIN = require.main === module;   // required by the suite for restorePayload(): nothing below runs then
if(MAIN && (!TOKEN || !GIST)){
  console.error('Set GH_TOKEN and GIST_ID. Both are in the app under Settings > Sync\n' +
                '(the gist id is also the last path segment of the gist URL on github.com).');
  process.exit(1);
}
const H = {Authorization:'Bearer '+TOKEN, Accept:'application/vnd.github+json'};

/* What `restore` publishes: the chosen revision, made new. Pure (it changes `good` and returns a count), so the
 * suite runs it against the fake gist in scripts/sync_lab.js. `cur` is the gist's content right now.
 *
 * 1. exportedAt is now, so every device's pull gate opens (see the header).
 * 2. Every history row is stamped now (V7, v7zc). The app writes a delete down (data.tombs) and a delete covers a
 *    row written at or before it. A revision from before a delete still holds the deleted row with its old stamp,
 *    so the first device to pull the restore took the row out again and uploaded that: the restore undid itself.
 *    A restore is a write of every row it holds, made now, so no earlier delete covers them. A delete made after
 *    the restore still does.
 * 3. The deletes the current copy holds stay written down beside the revision's own: none is dropped.
 * HISTORY is the app's SYNC_HISTORY, less tombs. The suite checks the two lists are the same. */
const HISTORY = ['weights','nutrition','readiness','logs','prHistory','pain','practice','sessionMeta','predictions','forecasts',
  'forecastRatings','liftNotes','dayReasons','holds','schedTemp','replyMarks','swapTrials','watches','planRecord','letters','spend','targetHist'];
const TOMB_KEEP = 500, SKEW_MAX = 10 * 60000;
function restorePayload(good, cur, now){
  good.exportedAt = now;
  good.data.meta = good.data.meta || {};
  // changedAt must stay strictly below exportedAt: a payload always stamps exportedAt after the
  // changedAt it carries, and applyPulled() relies on that ordering.
  good.data.meta.changedAt = now - 1000;
  good.data.meta.pushedAt  = now - 1000;
  const tombs = Array.isArray(good.data.tombs) ? good.data.tombs.slice() : [], have = {};
  tombs.forEach(r => { if(r && r.id) have[r.id] = 1; });
  ((cur && cur.data && Array.isArray(cur.data.tombs)) ? cur.data.tombs : []).forEach(r => {
    if(r && typeof r.id === 'string' && +r.at > 0 && !have[r.id]){ tombs.push(r); have[r.id] = 1; }
  });
  let newest = 0;
  tombs.forEach(r => { if(r && +r.at > newest) newest = +r.at; });
  if(tombs.length){
    tombs.sort((a, b) => ((+(a && a.at) || 0) - (+(b && b.at) || 0)) || String((a && a.id) || '').localeCompare(String((b && b.id) || '')));
    good.data.tombs = tombs.slice(-TOMB_KEEP);
  }
  // A delete stamped a little later than this computer's clock (two clocks that disagree) is still an earlier delete.
  const stamp = (newest >= now && newest - now <= SKEW_MAX) ? newest + 1 : now;
  let rows = 0;
  HISTORY.forEach(coll => {
    if(!Array.isArray(good.data[coll])) return;
    good.data[coll].forEach(r => { if(r && typeof r === 'object'){ r.t = stamp; rows++; } });
  });
  return {rows: rows, stamp: stamp, tombs: tombs.length, late: newest > stamp};
}

async function api(path){
  const r = await fetch('https://api.github.com'+path, {headers:H});
  if(!r.ok) throw new Error('GitHub '+r.status+' on '+path+(r.status===401?' — token invalid or missing the gist scope':''));
  return r.json();
}
// A large file comes back truncated with content omitted; raw_url always has the whole thing.
async function payloadAt(sha){
  const g = await api('/gists/'+GIST+(sha ? '/'+sha : ''));
  const f = g.files && g.files[GIST_FILE];
  if(!f) return null;
  const content = f.truncated ? await (await fetch(f.raw_url,{headers:H})).text() : f.content;
  try{ return JSON.parse(content); }catch(e){ return null; }
}
const dstr = t => t ? new Date(t).toISOString().slice(0,16).replace('T',' ') : '—';

/* The revision endpoint 422s on an abbreviated sha, but `list` prints abbreviated ones because
   full 40-char shas make the table unreadable. Resolve a prefix against the history first so
   what list prints is what show/restore accept. */
async function resolveSha(prefix){
  if(/^[0-9a-f]{40}$/.test(prefix)) return prefix;
  const g = await api('/gists/'+GIST);
  const hits = (g.history||[]).map(h=>h.version).filter(v => v.startsWith(prefix));
  if(!hits.length) throw new Error('No revision starts with '+prefix);
  if(hits.length > 1) throw new Error('Ambiguous prefix '+prefix+' — matches '+hits.length+' revisions');
  return hits[0];
}

function describe(p){
  const d = (p && p.data) || {};
  const logs = Array.isArray(d.logs) ? d.logs : [];
  const wts  = Array.isArray(d.weights) ? d.weights : [];
  const last = a => a.length ? a.map(r=>r && (r.date||r.d||'')).filter(Boolean).sort().pop() : '';
  return {
    exportedAt: p && p.exportedAt,
    sessions: logs.length,
    lastSession: last(logs) || '—',
    weighins: wts.length,
    lastWeighin: last(wts) || '—',
    nutrition: Array.isArray(d.nutrition) ? d.nutrition.length : 0
  };
}

async function main(){
  const [cmd, sha] = process.argv.slice(2);

  if(cmd === 'list'){
    const g = await api('/gists/'+GIST);
    const hist = g.history || [];
    console.log('Revisions of '+GIST_FILE+' (newest first). Pick the newest row whose CONTENT');
    console.log('looks right — not the newest timestamp.\n');
    console.log('  #  committed         sha       exportedAt        sess  last session  weighins  last weighin');
    for(let i=0; i<hist.length; i++){
      const h = hist[i];
      let info;
      try{ info = describe(await payloadAt(h.version)); }
      catch(e){ console.log(String(i).padStart(3)+'  '+h.committed_at.slice(0,16).replace('T',' ')+'  '+h.version.slice(0,7)+'  (unreadable: '+e.message+')'); continue; }
      if(!info){ console.log(String(i).padStart(3)+'  '+h.committed_at.slice(0,16).replace('T',' ')+'  '+h.version.slice(0,7)+'  (no '+GIST_FILE+' in this revision)'); continue; }
      console.log(
        String(i).padStart(3)+'  '+
        h.committed_at.slice(0,16).replace('T',' ')+'  '+
        h.version.slice(0,7)+'  '+
        dstr(info.exportedAt).padEnd(16)+'  '+
        String(info.sessions).padStart(4)+'  '+
        info.lastSession.padEnd(12)+'  '+
        String(info.weighins).padStart(8)+'  '+
        info.lastWeighin
      );
    }
    return;
  }

  if(cmd === 'show'){
    if(!sha){ console.error('show needs a sha (from `list`)'); process.exit(1); }
    const p = await payloadAt(await resolveSha(sha));
    if(!p){ console.error('No readable '+GIST_FILE+' at '+sha); process.exit(1); }
    const i = describe(p);
    console.log(JSON.stringify(i, null, 2));
    const logs = (p.data && p.data.logs) || [];
    console.log('\nLast 12 sessions in this revision:');
    logs.slice(-12).forEach(l => {
      const ents = l.entries || [];
      const sets = ents.reduce((n,e)=> n + ((e && e.sets) ? e.sets.length : 0), 0);
      console.log('  '+(l.date||'?')+'  '+(l.day||'')+'  '+ents.length+' exercises, '+sets+' sets');
    });
    const wts = (p.data && p.data.weights) || [];
    console.log('\nLast 6 weigh-ins:');
    wts.slice(-6).forEach(w => console.log('  '+(w.date||'?')+'  '+(w.lbs!=null?w.lbs+' lb':'?')));
    return;
  }

  if(cmd === 'restore'){
    if(!sha){ console.error('restore needs a sha (from `list`)'); process.exit(1); }
    const full = await resolveSha(sha);
    const good = await payloadAt(full);
    if(!good || !good.data || !good.data.logs){
      console.error('Revision '+full+' has no usable Iron Hub payload — aborting.'); process.exit(1);
    }
    // Snapshot what is on the gist right now before touching it, so this is reversible.
    const fs = require('fs');
    const cur = await payloadAt(null);
    const bak = 'gist_before_restore_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
    fs.writeFileSync(bak, JSON.stringify(cur, null, 2));
    console.log('Current gist content saved to '+bak);

    const before = describe(good);
    // Re-stamp so every device's pull gate (exportedAt > changedAt) actually opens, and so a delete written down
    // before now cannot take a restored row out again. See restorePayload().
    const did = restorePayload(good, cur, Date.now());

    const r = await fetch('https://api.github.com/gists/'+GIST, {
      method:'PATCH',
      headers:Object.assign({'Content-Type':'application/json'}, H),
      body:JSON.stringify({files:{[GIST_FILE]:{content:JSON.stringify(good)}}})
    });
    if(!r.ok){ console.error('Restore push failed ('+r.status+')'); process.exit(1); }
    console.log('\nRestored revision '+sha.slice(0,7)+' to the gist, re-stamped as new.');
    console.log('  sessions: '+before.sessions+'  (through '+before.lastSession+')');
    console.log('  weigh-ins: '+before.weighins+' (through '+before.lastWeighin+')');
    console.log('  '+did.rows+' history rows stamped as written now; '+did.tombs+' deletes kept written down.');
    if(did.late) console.log('  NOTE: a delete in the gist is dated well after this computer\'s clock. A row it covers can still be removed; check the clock on the device that made it.');
    console.log('\nOpen Iron Hub on each device — the boot pull will take this copy.');
    return;
  }

  console.error('Commands: list | show <sha> | restore <sha>');
  process.exit(1);
}

module.exports = { restorePayload, HISTORY };
if(MAIN) main().catch(e => { console.error('Error: '+e.message); process.exit(1); });
