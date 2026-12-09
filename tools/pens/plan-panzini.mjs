// Shane Panzini's offseason bullpen plan. Adds (or replaces) his entry in the data block of www/pens/index.html.
//   node tools/pens/plan-panzini.mjs
// Every 2026 number here comes from tools/snapshots/pulled-2026.json (his official season lines and tracked Triple-A pitches)
// or from the same tracked pitches counted directly: strikes 291 of 503, first pitches 66 of 121, cutter strikes 33 of 48,
// curves in the zone 48 of 128, changeups in the zone 3 of 28, arm angle 60.0° through May 3 and 54.8° from May 9.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = path.join(ROOT, 'www', 'pens', 'index.html');
const html = fs.readFileSync(FILE, 'utf8');
const RE = /(<script id="data" type="application\/json">)([\s\S]*?)(<\/script>)/;
const data = JSON.parse(html.match(RE)[2]);

// ---------- grips
const GRIPS = {
  'FF-pz': { key: 'FF-pz', name: 'His four-seam', lib: false, grip: 'His four-seam as he threw it in 2026: 17.5" of ride.' },
  'CT-pz': { key: 'CT-pz', name: 'His cutter', lib: false, grip: 'His cutter as he threw it in 2026: 87.1 mph, 3.4" to the glove side.' },
  'CB-pz': { key: 'CB-pz', name: 'His curveball', lib: false, grip: 'His curveball as he threw it in 2026: 76.2 mph, his biggest breaking pitch.' },
  'SL-pz': { key: 'SL-pz', name: 'His slider', lib: false, grip: 'His slider as he threw it in 2026: 84.8 mph, 6.8" to the glove side.' },
  'CH-pz': { key: 'CH-pz', name: 'His changeup', lib: false, grip: 'His changeup as he threw it in 2026: 86.6 mph, 9.0" of run.' },
  'CH-G1pz': { key: 'CH-G1pz', name: 'Gate 1 changeup grip', lib: false, grip: 'Whichever changeup wins Gate 1: his own grip or the split-change.' },
};
for (const [k, g] of Object.entries(GRIPS)) data.grips[k] = g;
if (!data.grips.HBSC) throw new Error('library grip HBSC is missing');

// ---------- pitch rows
const GRIP = { FB: 'FF-pz', CT: 'CT-pz', CB: 'CB-pz', SL: 'SL-pz', CH: 'CH-G1pz' };
const CUE = {
  FB: { 'up/away': 'Four-seam at the top of the zone, away.', 'up/in': 'Four-seam up and in.', 'up/mid': 'Four-seam at the top of the zone.',
        'above/in': 'Four-seam above the hands.', 'above/away': 'Four-seam above the zone.' },
  CT: { 'mid/away': 'Cutter for a strike, outer third.', 'down/away': 'Cutter at the knee, away.', 'mid/in': 'Cutter in on the hands, in the zone.',
        'up/in': 'Cutter up and in.', 'up/away': 'Cutter at the top of the zone, away.' },
  CB: { 'down/mid': 'Curve for a called strike at the knees.', 'below/mid': 'Chase curve, finishes under the knees.',
        'down/in': 'Back-foot curve for a strike.', 'below/in': 'Back-foot curve under the zone.', 'down/away': 'Curve at the knee, away.' },
  CH: { 'down/away': 'Changeup at the knees, away, in the zone.', 'down/mid': 'Changeup for a strike at the knees.', 'below/away': 'Chase changeup under the zone.' },
  SL: { 'down/away': 'Slider at the knee, away.', 'below/away': 'Chase slider under the zone.', 'mid/offaway': 'Chase slider off the plate.' },
};
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
// spec: "P h v/x" with optional " @count"; opts: cue (full text), pre (text put in front of the stock cue), g, chk, brk
function row(spec, o = {}) {
  const [main, cnt] = spec.split(' @');
  const [p, h, t] = main.split(' ');
  const stock = CUE[p][t];
  if (!stock && !o.cue) throw new Error('no cue for ' + spec);
  const cue = o.cue || (cnt ? cnt + ': ' + lower(stock) : o.pre ? o.pre + lower(stock) : stock);
  const r = { p, g: o.g || GRIP[p], h, t: t.split('/'), cue, chk: o.chk || 'both' };
  if (cnt) r.cnt = cnt;
  if (o.brk) r.brk = o.brk;
  return r;
}
const number = rows => rows.map((r, i) => ({ ...r, n: i + 1 }));
// A list of specs; an item written as [A, B] is the Path A pitch and its Path B replacement.
const both = list => ({
  A: number(list.map(x => Array.isArray(x) ? x[0] : x).map(x => typeof x === 'string' ? row(x) : x)),
  B: number(list.map(x => Array.isArray(x) ? x[1] : x).map(x => typeof x === 'string' ? row(x) : x)),
});
const strikeOne = spec => row(spec, { pre: 'Strike one: ' });
const inning = (label, rows) => { rows[0] = { ...rows[0], brk: label }; return rows; };

// ---------- Pens 1–4: the same on both paths
const LOG = { FB: 'Normal four-seam, the way he threw it in 2026. We\'re measuring, not fixing.', CT: 'Normal cutter. Logging shape, speed and arm slot.',
  CB: 'Normal curve. Logging shape, speed and arm slot.', SL: 'Normal slider. Logging shape, speed and arm slot.', CH: 'Normal changeup. Logging shape, speed and arm slot.' };
const logRow = spec => row(spec, { cue: LOG[spec.split(' ')[0]], chk: 'log', g: spec.startsWith('CH') ? 'CH-pz' : undefined });
const pen1 = number(['FB R up/mid', 'FB L up/mid', 'FB R up/mid', 'FB L up/mid', 'FB R up/mid', 'FB L up/mid',
  'CT R mid/away', 'CT L mid/in', 'CT R down/away', 'CB R down/mid', 'CB L down/mid', 'CB L below/mid',
  'SL R down/away', 'SL R below/away', 'CH L down/away', 'CH L below/away'].map(logRow));

const zero = spec => row(spec + ' @0-0', { cue: '0-0 ' + (spec.startsWith('FB') ? 'four-seam' : 'cutter') + '. Glove target, catcher doesn\'t move.' });
const forStrike = (spec, name) => row(spec, { cue: name + ' for a strike, in the zone.', g: spec.startsWith('CH') ? 'CH-pz' : undefined });
const pen2 = number([
  ...['FB R up/away', 'FB R up/away', 'FB L up/in', 'FB L up/in', 'FB R up/in', 'FB R up/in', 'FB L up/away', 'FB L up/away',
      'CT R mid/away', 'CT R mid/away', 'CT L mid/in', 'CT L mid/in'].map(zero),
  forStrike('CB R down/mid', 'Curve'), forStrike('CB L down/mid', 'Curve'), forStrike('CB R down/mid', 'Curve'), forStrike('CB L down/mid', 'Curve'),
  forStrike('CH L down/away', 'Changeup'), forStrike('CH L down/mid', 'Changeup'),
  forStrike('SL R down/away', 'Slider'), forStrike('SL R down/away', 'Slider'),
]);

const setFB = () => row('FB L up/away', { cue: 'Four-seam first. It sets the speed the changeup has to come off.' });
const chHis = (spec, chk) => row(spec, { g: 'CH-pz', chk, cue: 'His changeup: same arm speed as the four-seam, let the grip slow it down.' });
const chSplit = (spec, chk) => row(spec, { g: 'HBSC', chk, cue: 'Split-change: fingers split just outside the two-seam, ball back in the hand. Throw it like the four-seam.' });
const abBlocks = chk => [
  setFB(), chHis('CH L down/away', chk), chHis('CH L down/mid', chk), chHis('CH R down/mid', chk),
  setFB(), chSplit('CH L down/away', chk), chSplit('CH L down/mid', chk), chSplit('CH R down/mid', chk),
  setFB(), chHis('CH L down/away', chk), chHis('CH L down/mid', chk), chHis('CH R down/mid', chk),
  setFB(), chSplit('CH L down/away', chk), chSplit('CH L down/mid', chk), chSplit('CH R down/mid', chk),
];
const pen3 = number([...abBlocks('shape'), row('CT R mid/away'), row('CT L mid/in'), row('CB R down/mid'), row('CB L down/in')]);
const pen4 = number([...abBlocks('both'), row('CT R mid/away'), row('CT L mid/in'), row('CT L up/in'),
  row('CB R down/mid'), row('CB L down/mid'), row('CB L down/in'), row('SL R down/away'), row('SL R below/away')]);

// ---------- Pens 5–11: Path A keeps a changeup, Path B gives its job to the cutter and curve
const pen5 = both([
  'FB R up/away', 'CT R mid/away', 'CB R down/mid', 'FB L up/in', 'CT L mid/in',
  ['CH L down/away', 'CB L down/in'], 'CB L down/mid', 'FB R up/in', 'SL R down/away', 'FB L up/away',
  'CT R down/away', 'CB R below/mid', 'FB R above/in', ['CH L down/mid', 'CT L up/in'], 'CT L mid/in',
  'FB L up/in', 'CB L down/in', 'FB R up/away', 'SL R below/away', 'CT R mid/away',
  ['CH L below/away', 'CB L below/in'], 'FB L above/in', 'CB R down/mid', 'FB R up/in', 'FB L up/away',
]);

const pair = (a, aCue, b, bCue) => [row(a, { cue: 'Pair, pitch 1: ' + aCue }), row(b, { cue: 'Pair, pitch 2: ' + bCue })];
const times = (n, f) => Array.from({ length: n }, f).flat();
const pen6 = (() => {
  const head = [
    ...times(4, (_, i) => pair(i % 2 ? 'FB L up/mid' : 'FB R up/mid', 'four-seam at the top of the zone. Remember the line it started on.',
      i % 2 ? 'CB L down/mid' : 'CB R down/mid', 'curve starts on the same line and lands in the zone at the knees.')),
    ...times(3, () => pair('FB L up/in', 'four-seam up and in.', 'CT L mid/in', 'cutter starts on the same line and stays in on the hands, in the zone.')),
    ...times(3, () => pair('FB R up/away', 'four-seam up and away.', 'CT R down/away', 'cutter starts on the same line and finishes at the knee, away.')),
  ];
  const lefty = {
    A: times(3, () => pair('FB L up/away', 'four-seam up and away.', 'CH L below/away', 'changeup starts on the four-seam line and dives under it.')),
    B: times(3, () => pair('FB L up/in', 'four-seam up and in.', 'CB L below/in', 'curve starts on the same line and finishes at the back foot.')),
  };
  const tail = times(2, () => pair('CT R mid/away', 'cutter for a strike, outer third.', 'SL R below/away', 'slider starts on the cutter line and finishes under the zone.'));
  return { A: number([...head, ...lefty.A, ...tail]), B: number([...head, ...lefty.B, ...tail]) };
})();

// Count-pen hitters. Behind in the count the answer is the cutter, not a four-seam in the middle.
const HIT = {
  R1: ['FB R up/away @0-0', 'CB R down/mid @0-1', 'FB R above/in @0-2', 'SL R below/away @1-2', 'CB R below/mid @2-2'],
  R2: ['CB R down/mid @0-0', 'CT R mid/away @1-0', 'CT R down/away @2-0', 'FB R up/in @2-1', 'CT R mid/away @3-1'],
  R3: ['CT R mid/away @0-0', 'FB R up/in @0-1', 'CB R down/mid @1-1', 'FB R above/in @1-2', 'SL R below/away @2-2'],
  L1: ['CT L mid/in @0-0', 'FB L up/away @0-1', 'CB L down/in @0-2', ['CH L below/away @1-2', 'CB L below/in @1-2'], 'FB L above/in @2-2'],
  L2: ['FB L up/in @0-0', 'CT L mid/in @1-0', 'FB L up/away @2-0', ['CH L down/away @2-1', 'CB L down/mid @2-1'], 'CT L mid/in @3-1'],
  L3: ['CB L down/mid @0-0', 'CT L up/in @0-1', ['CH L down/away @1-1', 'CT L mid/in @1-1'], 'FB L above/in @1-2', 'CB L below/in @2-2'],
  L4: ['FB L up/away @0-0', 'CB L down/in @0-1', 'CT L mid/in @1-1', ['CH L below/away @1-2', 'FB L above/in @1-2'], 'CB L below/in @2-2'],
};
const pen7 = both([...HIT.R1, ...HIT.L1, ...HIT.R2, ...HIT.L2, ...HIT.R3, ...HIT.L3]);
const pen8 = both([...HIT.L1, ...HIT.L2, ...HIT.R2, ...HIT.L3, ...HIT.R1, ...HIT.L4]);

// Simulated innings: short at-bats, strike one called out.
const ab = (first, ...rest) => (path) => [strikeOne(Array.isArray(first) ? first[path] : first), ...rest.map(x => row(Array.isArray(x) ? x[path] : x))];
const AB = {
  r1: ab('FB R up/away', 'CB R down/mid', 'FB R above/in', 'SL R below/away'),
  r2: ab('CT R mid/away', 'FB R up/in', 'CB R below/mid'),
  r3: ab('CB R down/mid', 'CT R down/away', 'FB R up/away', 'CT R mid/away'),
  r4: ab('FB R up/in', 'CT R mid/away', 'CB R down/mid'),
  l1: ab('CT L mid/in', 'FB L up/away', ['CH L down/away', 'CB L down/in'], 'FB L above/in'),
  l2: ab('FB L up/in', 'CB L down/mid', ['CH L below/away', 'CB L below/in']),
  l3: ab('CB L down/mid', 'CT L up/in', 'FB L up/away'),
  l4: ab('FB L up/away', 'CT L mid/in', ['CH L down/mid', 'CT L up/in'], 'CB L below/in'),
};
const innings = plan => {
  const make = k => number(plan.flatMap(([label, abs]) => inning(label, abs.flatMap(a => AB[a](k)))));
  return { A: make(0), B: make(1) };
};
const SIT = n => `Sit 6 minutes · Inning ${n}`;
const pen9 = innings([['Inning 1', ['r1', 'l1', 'r2', 'l3']], [SIT(2), ['l2', 'r3', 'l4']]]);
const three = innings([['Inning 1', ['r1', 'l1', 'r2', 'l3']], [SIT(2), ['l2', 'r3', 'l4', 'r4']], [SIT(3), ['r4', 'l1', 'r2', 'l2']]]);

const LIVE = {
  A: [
    { ab: 1, h: 'R', first: 'Four-seam, top of the zone', ahead: 'Curve at the knees, then four-seam above the hands', behind: 'Cutter to the outer third', finish: 'Slider under the zone' },
    { ab: 2, h: 'L', first: 'Cutter in on the hands', ahead: 'Four-seam up and away, then changeup under the zone', behind: 'Cutter in, in the zone', finish: 'Back-foot curve' },
    { ab: 3, h: 'R', first: 'Cutter, outer third', ahead: 'Four-seam up and in', behind: 'Cutter at the knee, away', finish: 'Curve under the zone' },
    { ab: 4, h: 'L', first: 'Four-seam up and in', ahead: 'Changeup down and away', behind: 'Cutter in, in the zone', finish: 'Four-seam above the hands' },
    { ab: 5, h: 'R', first: 'Curve for a called strike', ahead: 'Four-seam above the hands', behind: 'Cutter to the outer third', finish: 'Slider under the zone' },
    { ab: 6, h: 'L', first: 'Curve for a called strike', ahead: 'Cutter up and in, then changeup under the zone', behind: 'Four-seam at the top of the zone', finish: 'Changeup under the zone' },
    { ab: 7, h: 'R', first: 'Four-seam up and in', ahead: 'Curve at the knees', behind: 'Cutter to the outer third', finish: 'Four-seam above the zone' },
    { ab: 8, h: 'L', first: 'Cutter in on the hands', ahead: 'Curve to the back foot', behind: 'Cutter in, in the zone', finish: 'Four-seam above the hands' },
  ],
};
LIVE.B = LIVE.A.map(a => ({ ...a,
  ahead: a.ahead.replace('then changeup under the zone', 'then back-foot curve').replace('Changeup down and away', 'Curve at the knees'),
  finish: a.finish.replace('Changeup under the zone', 'Back-foot curve') }));

const CAP = { all: 'Ball flight · Mocap · High-speed video', video: 'Ball flight · High-speed video', flight: 'Ball flight', mocap: 'Ball flight · Mocap' };
const g = (strike, spot, shape) => ({ strike, spot, shape });

const player = {
  slug: 'panzini',
  name: 'Shane Panzini',
  hand: 'R',
  org: 'Kansas City Royals · Double-A Northwest Arkansas',
  from: 'Age 25 · 6\'3" · Red Bank Catholic HS (NJ)',
  goalsLabel: 'Goals from his 2026 snapshot',
  derek: ['Strikes first', 'Cutter to both sides', 'Four-seam at the top', 'Land the curve', 'Pick the pitch for lefties'],
  where: [
    '2026 at Triple-A Omaha, March 28 to May 20: 13 games (3 starts), 24.2 innings, 10.22 ERA, 17.2% strikeouts, 14.8% walks, 10 home runs. No games after that until August 19, then 7 games at Double-A: 8.2 innings, 9.35 ERA, 28.3% strikeouts, 26.1% walks, no home runs.',
    'Strikes decide everything. 58% of his tracked pitches were strikes, and 55% of his first pitches. The cutter was the one he landed (69% strikes), but it was only 10% of his pitches and 2% of what lefties saw.',
    'Four-seam: 92.1 mph (top 95.9) with 17.5" of ride. It got hit: hard contact on 57% of balls in play and 6 home runs, three of them on 3-1 counts.',
    'The curve is his biggest breaking pitch (−11.2" / 9.6" glove side) and lefties saw it on 34% of pitches, but only 38% were in the zone. The changeup was 86.6 mph, 5.5 mph slower than the four-seam, and 3 of 28 were in the zone.',
  ],
  goals: [
    { k: 'Strikes first', v: '62%+ strikes on 0-0 pitches in the count pens (55% in 2026), and walks under 10% over 40 live at-bats (14.8% at Triple-A, 26.1% at Double-A).' },
    { k: 'Cutter to both sides', v: '20%+ of his pitches (10% in 2026), and in on lefties\' hands too (2% of what lefties saw). It\'s the pitch when he\'s behind in the count.' },
    { k: 'Four-seam at the top', v: 'Top third of the zone or above on 60%+ when it\'s called up there. Fewer of them: 42% of the mix (54% in 2026).' },
    { k: 'Land the curve', v: '45%+ in the zone when it\'s called for a strike (38% of all curves in 2026). Same shape.' },
    { k: 'Pitch for lefties', v: 'Gate 1 picks it: a changeup 8+ mph slower than the four-seam (Path A), or the cutter and curve do that job (Path B).' },
  ],
  mix: { A: { FB: 42, CT: 20, CB: 22, CH: 10, SL: 6 }, B: { FB: 42, CT: 24, CB: 26, SL: 8 } },
  paths: { A: 'Path A · Changeup stays', B: 'Path B · Cutter and curve to lefties' },
  pathGate: 4,
  pathNote: 'The first four pens are the same on both paths. Gate 1 (end of Week 12) decides whether a changeup stays for lefties. Path A keeps the grip that slows it down; Path B parks the changeup, and the cutter and curve take that job.',
  prep: [
    { wk: '1–3', phase: 1, items: [
      'Derek\'s assessment sets the throwing ramp, and the mound weeks start when the ramp gets there. Week 11 moves with that date.',
      'Ask the Royals for their offseason plan for him, so the two don\'t fight.',
      'Walk the grip cards in hand: his changeup and the split-change.' ] },
    { wk: '4–7', phase: 2, items: [
      'Grip feel inside Derek\'s catch play, once Derek clears it: the last 5 throws of Day 5 with the split-change at 60 ft or less, 75%. Feel only.' ] },
    { wk: '8–10', phase: 3, items: [
      'Mocap: arm angle, release height and extension. In 2026 he threw from about 60° through May 3 and about 55° in his last three Triple-A games. Mocap shows which slot is his.',
      'Week 10, Day 5: flat-ground high-speed video of the four-seam, the cutter and both changeup grips.' ] },
  ],
  grips: ['FF-pz', 'CT-pz', 'CB-pz', 'SL-pz', 'CH-pz', 'HBSC', 'CH-G1pz'],
  gripNotes: {
    'FF-pz': 'No change. Top of the zone and above.',
    'CT-pz': 'No change. More of it, to both sides. The pitch when he\'s behind.',
    'CB-pz': 'No change. One for a strike at the knees, one to chase under them.',
    'SL-pz': 'No change. Righties only, with two strikes.',
    'CH-pz': 'Gate 1 candidate: his grip, thrown slower.',
    'HBSC': 'Gate 1 candidate: the split takes the speed off for him.',
    'CH-G1pz': 'Path A, Pens 5–12: whichever changeup wins Gate 1.',
  },
  bands: [
    { p: 'FB', name: 'Four-seam', band: 'IVB 17"+ · top third or above on 60%+ when called up · velo logged every pen.', why: '2026: 92.1 mph (top 95.9), 17.5" of ride, 4.3" of run. Hard contact on 57% of balls in play, 6 home runs.' },
    { p: 'CT', name: 'Cutter', band: '86–88 mph · IVB 5" to 9" · HB −2" to −5" glove side · strikes 65%+.', why: '2026: 87.1 mph, +7.2" of ride, 3.4" glove side, 69% strikes. 48 pitches, 44 of them to righties.' },
    { p: 'CB', name: 'Curveball', band: 'Within 2" of 2026 · 45%+ in the zone when called for a strike.', why: '2026: 76.2 mph, −11.2" / 9.6" glove side, 38% in the zone, whiffs on 24% of swings.' },
    { p: 'SL', name: 'Slider', band: 'Within 2" of 2026 · stays at least 2 mph and 4" under the cutter.', why: '2026: 84.8 mph, +2.1" / 6.8" glove side, 29 pitches. It sat 2.3 mph and 5.1" under the cutter.' },
    { p: 'CH', name: 'Changeup (Path A)', band: '8+ mph off the four-seam · IVB 4" or less · HB +8"+ arm side · 40%+ in the zone when called for a strike.', why: '2026: 86.6 mph, 5.5 mph off the four-seam, +4.2" of ride, 9.0" of run. 3 of 28 in the zone.' },
  ],
  gates: {
    4: { name: 'Gate 1 · A changeup for lefties?', after: 4,
      rule: 'Every changeup from Pens 3 and 4 by grip. In band: 8+ mph slower than that pen\'s four-seams, IVB 4" or less, 8"+ of run. In Pen 4 it also has to be in the zone on 40%+ of the ones called for a strike.',
      branches: [
        { path: 'A', label: 'Path A · Changeup stays', if: 'Either grip lands in band on 2 of 3 or better.', then: 'The grip that lands in band more often is his changeup from Pen 5.' },
        { path: 'B', label: 'Path B · Cutter and curve to lefties', if: 'Neither grip lands in band on 2 of 3.', then: 'The changeup is parked: maintenance reps only. Lefties get the cutter in and the curve at the back foot. Brian, Derek and Shane agree before the switch.' },
      ] },
    6: { name: 'Gate 2 · Strikes', after: 6,
      rule: 'Strike rate on four-seams and cutters, and zone rate on curves called for a strike, in Pens 5 and 6.',
      branches: [
        { path: '-', label: 'Yes', if: '65%+ strikes on four-seams and cutters, and 45%+ of those curves in the zone.', then: 'Count pens as written.' },
        { path: '-', label: 'Not yet', if: 'Under either mark.', then: 'Repeat the Pen 2 strike block until it\'s there; the count pens wait.' },
      ] },
  },
  open: [
    'Built from his 2026 season and his snapshot. Every fix counts only once it shows up in games.',
    'He signed in December. Week 1 is the day Derek starts his throwing ramp; the weeks shift with that date, and pitch counts per pen follow Derek\'s mound volume.',
    'He didn\'t pitch in a game between May 20 and August 19. Derek\'s assessment decides how fast the ramp goes.',
    'Only his Triple-A games were tracked. For Double-A there is the season line and nothing pitch by pitch.',
    'He started 4 of his 20 games, so the build here is a starter\'s. If Kansas City keeps him in relief, Pens 9–11 switch to one-inning stints.',
  ],
  pens: [
    { num: 1, wk: 11, day: 1, pct: '75%', title: 'Measurement pen', capture: CAP.all, grade: g(60, 40, 60), planned: pen1.length, rows: pen1,
      focus: 'Every pitch, the way he threw it in 2026. The numbers to start from: arm angle, four-seam ride, the gap between the cutter and the slider, and how much slower the changeup is than the four-seam.',
      note: 'Nothing gets fixed today. Pen 2 opens with twelve 0-0 pitches; the other pitches in Pen 2 come only once 62% of those land.' },
    { num: 2, wk: 11, day: 5, pct: '75–80%', title: 'Strike pen', capture: CAP.all, grade: g(62, 40, 60), planned: pen2.length, rows: pen2,
      focus: 'Twelve 0-0 pitches first: eight four-seams to four spots at the top of the zone, two in a row each, then four cutters. Then every other pitch for a strike. In 2026 his first pitch was a strike 55% of the time.',
      note: 'Graded on strike rate first: 62%+ on the twelve 0-0 pitches.' },
    { num: 3, wk: 12, day: 1, pct: '80%', title: 'Changeup A/B', capture: CAP.video, grade: g(60, 40, 60), planned: pen3.length, rows: pen3,
      focus: 'His changeup against the split-change grip in alternating blocks of three. A four-seam opens each block to set the speed. In 2026 the changeup was 86.6 mph, 5.5 mph slower than the four-seam; the target is 8 mph or more.',
      note: 'Grade the changeups on speed and shape only. Location doesn\'t count until Pen 4.' },
    { num: 4, wk: 12, day: 5, pct: '80–85%', title: 'Changeup A/B, second look', capture: CAP.video, grade: g(65, 50, 65), planned: pen4.length, rows: pen4,
      focus: 'Same A/B so Gate 1 has two pens of data. This time the changeups have to be in the zone too. Cutters, curves and sliders back in.',
      note: 'Gate 1 gets called before Pen 5.' },
    { num: 5, wk: 13, day: 1, pct: '85%', title: 'Locate the new mix', capture: CAP.flight, grade: g(65, 50, 65), planned: 25, paths: pen5,
      focus: 'The 2027 mix in one pen, close to the path\'s target usage. Fewer four-seams and all of them up; more cutters, to both sides.',
      note: 'Gate 2 starts here: strikes on four-seams and cutters, and curves called for a strike, are charted in Pens 5 and 6.' },
    { num: 6, wk: 13, day: 5, pct: '85%', title: 'Same-plane pairs', capture: CAP.all, grade: g(65, 50, 65), planned: 30, paths: pen6,
      focus: 'Throw in pairs. Pitch 1 sets the line, pitch 2 starts on it and breaks off it.', note: null },
    { num: 7, wk: 14, day: 1, pct: '90%', title: 'Count pen', capture: CAP.flight, grade: g(65, 50, 65), planned: 30, paths: pen7,
      focus: 'Six imaginary hitters, called by count. Two of them start behind: at 2-0 and 3-1 the answer is the cutter, not a four-seam in the middle. Three of his six home runs on four-seams came on 3-1.',
      note: 'The catcher calls the count out loud before each pitch.' },
    { num: 8, wk: 14, day: 5, pct: '90%', title: 'Count pen, lefties first', capture: CAP.flight, grade: g(70, 60, 70), planned: 30, paths: pen8,
      focus: 'Four lefties and two righties. Lefties hit 5 home runs in 48 trips at Triple-A. They get the cutter in on the hands, the four-seam up, and the curve at the back foot.', note: null },
    { num: 9, wk: 15, day: 1, pct: '90–95%', title: 'Two simulated innings', capture: CAP.all, grade: g(70, 60, 70), planned: pen9.A.length, paths: pen9,
      focus: 'Two innings with a real sit between. The strikes have to hold after sitting down.', note: null },
    { num: 10, wk: 15, day: 5, pct: 'Game intent', title: 'Three simulated innings', capture: CAP.flight, grade: g(70, 60, 70), planned: three.A.length, paths: three,
      focus: 'Starter build: three innings. Grade inning 3 against inning 1 on strikes, four-seam height and arm angle.', note: null },
    { num: 11, wk: 16, day: 1, pct: 'Game intent', title: 'Three innings, full mix', capture: CAP.mocap, grade: g(70, 60, 70), planned: three.A.length, paths: three,
      focus: 'Three innings at full intent. Last scripted pen before live hitters.', note: null },
    { num: 12, wk: 16, day: 5, pct: 'Live ABs', title: 'Live at-bats', capture: CAP.video, grade: g(70, 60, 70), planned: 30, live: LIVE,
      focus: 'Eight live hitters, four of them lefties. This is where fixes start to count.',
      note: 'Walks are the gate: under 10% across 40 live at-bats this spring before anything is credited. Pitch counts cap at about 30.' },
  ],
};

// sanity: every row's grip exists, every pen has the pitch count it says
for (const pen of player.pens) {
  for (const rows of [pen.rows, pen.paths && pen.paths.A, pen.paths && pen.paths.B].filter(Boolean)) {
    if (rows.length !== pen.planned) throw new Error(`Pen ${pen.num}: ${rows.length} rows, planned ${pen.planned}`);
    for (const r of rows) if (!data.grips[r.g]) throw new Error(`Pen ${pen.num}: unknown grip ${r.g}`);
    if (pen.paths && rows === pen.paths.B && rows.some(r => r.p === 'CH')) throw new Error(`Pen ${pen.num}: Path B still has a changeup`);
  }
}
for (const k of player.grips) if (!data.grips[k]) throw new Error('unknown grip ' + k);

// Write it back as text, so every other pitcher's data stays byte for byte what it was. The block is one line of
// JSON with ", " and ": " separators; his entry goes last in players and his grips go last in grips.
const py = v => v === null ? 'null' : Array.isArray(v) ? '[' + v.map(py).join(', ') + ']'
  : typeof v === 'object' ? '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + py(x)).join(', ') + '}'
  : JSON.stringify(v).replace(/</g, '\u003c');
let text = html.match(RE)[2];
const SPLIT = '], "grips": {';
if (text.split(SPLIT).length !== 2 || !text.endsWith('}}')) throw new Error('data block is not shaped as expected');
let [players, grips] = text.split(SPLIT);
const mine = players.indexOf(', {"slug": "panzini"');
if (mine >= 0) players = players.slice(0, mine);            // re-run: he is always the last player
grips = grips.slice(0, -2);
for (const k of Object.keys(GRIPS)) grips = grips.replace(new RegExp(', "' + k + '": \{[^{}]*\}'), '');   // re-run: drop his old grip cards
text = players + ', ' + py(player) + SPLIT + grips + Object.entries(GRIPS).map(([k, v]) => ', ' + JSON.stringify(k) + ': ' + py(v)).join('') + '}}';
const check = JSON.parse(text);
if (JSON.stringify(check.players[check.players.length - 1]) !== JSON.stringify(player)) throw new Error('his entry did not round-trip');
fs.writeFileSync(FILE, html.replace(RE, (_, a, __, c) => a + text + c));
for (const pen of player.pens) {
  const show = rows => { const c = {}; rows.forEach(r => c[r.p] = (c[r.p] || 0) + 1); return rows.length + ' ' + Object.entries(c).map(([k, v]) => k + ' ' + Math.round(v / rows.length * 100)).join(' · '); };
  console.log(`Pen ${pen.num} ${pen.title}: ` + (pen.rows ? show(pen.rows) : pen.paths ? 'A ' + show(pen.paths.A) + ' | B ' + show(pen.paths.B) : 'live'));
}
