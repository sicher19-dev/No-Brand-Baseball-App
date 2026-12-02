// Turn the raw pitch files into per-pitch numbers. Writes calc.json and prints a review table.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const lines = JSON.parse(fs.readFileSync(path.join(HERE, 'lines.json'), 'utf8'));
function csv(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const h = rows.shift().map(x => x.replace(/^﻿/, ''));
  return rows.filter(r => r.length > 5).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
const num = v => v === '' || v == null ? NaN : +v;
const mean = a => { a = a.filter(Number.isFinite); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN; };
const f1 = v => Number.isFinite(v) ? v.toFixed(1) : '—';
const pct = (a, b) => b ? Math.round(a / b * 100) : null;
const WHIFF = new Set(['swinging_strike', 'swinging_strike_blocked', 'foul_tip']);
const SWING = new Set(['swinging_strike', 'swinging_strike_blocked', 'foul_tip', 'foul', 'hit_into_play', 'foul_bunt', 'missed_bunt', 'bunt_foul_tip']);
const out = {};
for (const id of Object.keys(lines)) {
  let rows = [];
  for (const tag of ['mlb', 'milb']) {
    const f = path.join(HERE, 'raw', `${id}.${tag}.csv`);
    if (fs.existsSync(f)) rows.push(...csv(fs.readFileSync(f, 'utf8')).map(r => ({ ...r, src: tag })));
  }
  rows = rows.filter(r => r.pitch_type && r.pitch_type !== 'PO' && r.game_type === 'R' && !(['jax', 'joyce'].includes(id) && r.src !== 'mlb'));
  const hand = rows[0]?.p_throws || '';
  const bySrc = {}; rows.forEach(r => bySrc[r.src] = (bySrc[r.src] || 0) + 1);
  const dates = rows.map(r => r.game_date).sort();
  const tot = rows.length, totL = rows.filter(r => r.stand === 'L').length, totR = tot - totL;
  const types = {};
  rows.forEach(r => (types[r.pitch_type] ||= []).push(r));
  const pitches = Object.entries(types).map(([code, a]) => {
    const sw = a.filter(r => SWING.has(r.description)), wh = a.filter(r => WHIFF.has(r.description));
    const bip = a.filter(r => r.description === 'hit_into_play' && Number.isFinite(num(r.launch_speed)));
    const velo = a.map(r => num(r.release_speed)).filter(Number.isFinite);
    return { code, name: a[0].pitch_name, n: a.length, use: pct(a.length, tot), vl: pct(a.filter(r => r.stand === 'L').length, totL), vr: pct(a.filter(r => r.stand === 'R').length, totR),
      velo: f1(mean(velo)), top: f1(Math.max(...velo)), spin: Math.round(mean(a.map(r => num(r.release_spin_rate)))),
      ivb: f1(mean(a.map(r => num(r.pfx_z) * 12))), hb: f1(mean(a.map(r => num(r.pfx_x) * 12 * (hand === 'R' ? -1 : 1)))),
      ext: f1(mean(a.map(r => num(r.release_extension)))), relz: f1(mean(a.map(r => num(r.release_pos_z)))),
      swings: sw.length, whiffs: wh.length, whiff: pct(wh.length, sw.length), bip: bip.length, ev: f1(mean(bip.map(r => num(r.launch_speed)))), hard: pct(bip.filter(r => num(r.launch_speed) >= 95).length, bip.length) };
  }).sort((a, b) => b.n - a.n);
  // his own names for two pitches the public feed labels differently
  pitches.forEach(p => { if (id === 'joyce' && p.code === 'SI') { p.code = 'FS'; p.name = 'Split-change'; } if (id === 'dana' && p.code === 'CH') p.name = 'Split-change'; });
  out[id] = { hand, tracked: tot, bySrc, from: dates[0], to: dates[dates.length - 1], games: new Set(rows.map(r => r.game_pk)).size, lines: lines[id], pitches };
  console.log(`\n=== ${id} (${hand}HP) tracked ${tot} pitches ${JSON.stringify(bySrc)} · ${out[id].games} games · ${dates[0]} to ${dates[dates.length - 1]}`);
  lines[id].forEach(l => console.log(`   ${l.level} ${l.team}: G ${l.g} GS ${l.gs} IP ${l.ip} ERA ${l.era} K ${l.so} (${(l.so / l.bf * 100).toFixed(1)}%) BB ${l.bb} (${(l.bb / l.bf * 100).toFixed(1)}%) HR ${l.hr} BF ${l.bf}`));
  console.log('   code name            n   use vL vR  velo   top  spin   ride    run  ext  whiff(sw)   EV   hard(bip)');
  pitches.forEach(p => console.log(`   ${p.code.padEnd(4)} ${String(p.name).padEnd(14)} ${String(p.n).padStart(4)} ${String(p.use).padStart(4)}% ${String(p.vl).padStart(2)} ${String(p.vr).padStart(2)}  ${p.velo.padStart(5)} ${p.top.padStart(5)} ${String(p.spin).padStart(5)}  ${p.ivb.padStart(5)}  ${p.hb.padStart(5)}  ${p.ext}  ${String(p.whiff).padStart(3)}% (${p.whiffs}/${p.swings})  ${p.ev.padStart(5)}  ${String(p.hard).padStart(3)}% (${p.bip})`));
}
fs.writeFileSync(path.join(HERE, 'calc.json'), JSON.stringify(out, null, 1));
