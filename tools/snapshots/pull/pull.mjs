// Pull 2026 season lines per level and pitch-level tracked data; save raw files next to this script.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = path.join(HERE, 'raw'); fs.mkdirSync(RAW, { recursive: true });
const IDS = { skenes: 694973, chandler: 696149, gore: 669022, jax: 643377, taylor: 691799, joyce: 690829, dana: 702674, kudrna: 695667, 'white-brandon': 681449, 'white-josh': 687985, panzini: 695556, nardi: 677053 };
const SPORTS = { 1: 'MLB', 11: 'AAA', 12: 'AA', 13: 'A+', 14: 'A', 16: 'Rk' };
const UA = { headers: { 'User-Agent': 'Mozilla/5.0 (stats-reader)' } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const only = process.argv.slice(2);
const lines = fs.existsSync(path.join(HERE, 'lines.json')) ? JSON.parse(fs.readFileSync(path.join(HERE, 'lines.json'), 'utf8')) : {};
for (const [id, pid] of Object.entries(IDS)) {
  if (only.length && !only.includes(id)) continue;
  lines[id] = [];
  for (const [sid, lvl] of Object.entries(SPORTS)) {
    const r = await fetch(`https://statsapi.mlb.com/api/v1/people/${pid}/stats?stats=season&group=pitching&season=2026&sportId=${sid}&gameType=R`, UA);
    const st = await r.json();
    for (const g of st.stats || []) for (const sp of g.splits || []) {
      const x = sp.stat;
      lines[id].push({ level: lvl, team: sp.team?.name || '(all teams)', g: x.gamesPlayed, gs: x.gamesStarted, ip: x.inningsPitched, era: x.era, so: x.strikeOuts, bb: x.baseOnBalls, hr: x.homeRuns, bf: x.battersFaced, sv: x.saves, wl: x.wins + '-' + x.losses });
    }
  }
  console.log(id + ': ' + lines[id].map(l => `${l.level} ${l.team} G${l.g} GS${l.gs} IP${l.ip} ERA${l.era} K${l.so} BB${l.bb} HR${l.hr} BF${l.bf}`).join(' | '));
  const q = `all=true&type=details&player_type=pitcher&hfSea=2026%7C&hfGT=R%7C&pitchers_lookup%5B%5D=${pid}&game_date_gt=2026-03-01&game_date_lt=2026-11-30&min_pitches=0&min_results=0&min_pas=0`;
  for (const [tag, url] of [['mlb', 'https://baseballsavant.mlb.com/statcast_search/csv?' + q], ['milb', 'https://baseballsavant.mlb.com/statcast-search-minors/csv?' + q + '&minors=true']]) {
    try {
      const r = await fetch(url, UA); const t = await r.text();
      fs.writeFileSync(path.join(RAW, `${id}.${tag}.csv`), t);
      console.log(`   ${tag}: HTTP ${r.status}, ${Math.max(0, t.trim().split('\n').length - 1)} rows, ${t.length} bytes`);
    } catch (e) { console.log(`   ${tag}: FAILED ${e.message}`); }
    await sleep(1500);
  }
}
fs.writeFileSync(path.join(HERE, 'lines.json'), JSON.stringify(lines, null, 1));
