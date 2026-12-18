// Andrew Nardi's offseason bullpen plan. Adds (or replaces) his entry in the data block of www/pens/index.html.
//   node tools/pens/plan-nardi.mjs
// Every 2026 number here comes from tools/snapshots/pulled-2026.json (his official season line and tracked pitches)
// or from the same tracked pitches counted directly: strikes 245 of 378, first pitches 68 of 99 (righties 31 of 51,
// lefties 37 of 48), four-seam strikes 127 of 181 and 113 of 181 in the top third or above, sweepers in the zone 37 of 87,
// slider strikes 41 of 59, changeups in the zone 15 of 44, righties' swings at the changeup 13 with 2 misses,
// home runs: May 27 changeup 1-0, May 19 slider 0-0, April 26 sweeper 0-0, April 15 sweeper 0-0 (the three 0-0 ones in the
// middle row of the zone), arm angle 39.2° in March, 40.5° in April, 40.1° in May.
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
  'FF-nd': { key: 'FF-nd', name: 'His four-seam', lib: false, grip: 'His four-seam as he threw it in 2026: 94.6 mph, 17.3" of ride.' },
  'SW-nd': { key: 'SW-nd', name: 'His sweeper', lib: false, grip: 'His sweeper as he threw it in 2026: 82.7 mph, 14.5" to the glove side.' },
  'SL-nd': { key: 'SL-nd', name: 'His slider', lib: false, grip: 'His slider as he threw it in 2026: 85.8 mph, 5.4" to the glove side.' },
  'CH-nd': { key: 'CH-nd', name: 'His changeup', lib: false, grip: 'His changeup as he threw it in 2026: 89.7 mph, 15.7" of run.' },
  'CH-G1nd': { key: 'CH-G1nd', name: 'Gate 1 changeup grip', lib: false, grip: 'Whichever changeup wins Gate 1: his own grip or the split-change.' },
};
if (!data.grips.HBSC) throw new Error('library grip HBSC is missing');

// ---------- pitch rows. He is left-handed: "L" hitters are same-side, "R" hitters are opposite-side.
const GRIP = { FB: 'FF-nd', SW: 'SW-nd', SL: 'SL-nd', CH: 'CH-G1nd' };
const FBCUE = { 'up/away': 'Four-seam at the top of the zone, away.', 'up/in': 'Four-seam up and in.', 'up/mid': 'Four-seam at the top of the zone.',
  'above/in': 'Four-seam above the hands.', 'above/away': 'Four-seam above the zone, away.' };
const CUE = {
  FB: { L: FBCUE, R: FBCUE },
  SW: { L: { 'down/away': 'Sweeper at the knee, away.', 'mid/away': 'Sweeper for a strike, outer third.', 'mid/offaway': 'Chase sweeper, starts on the edge and finishes off the plate.',
             'below/away': 'Chase sweeper under the zone.' },
        R: { 'mid/away': 'Back-door sweeper, clips the outer edge.', 'down/in': 'Back-foot sweeper.' } },
  SL: { L: { 'down/away': 'Slider at the knee, away.', 'mid/away': 'Slider for a strike, outer third.', 'below/away': 'Chase slider under the zone.' },
        R: { 'down/in': 'Back-foot slider for a strike.', 'below/in': 'Back-foot slider under the zone.' } },
  CH: { R: { 'down/away': 'Changeup at the knees, away, in the zone.', 'down/mid': 'Changeup for a strike at the knees.', 'below/away': 'Chase changeup under the zone.' } },
};
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
// spec: "P h v/x" with optional " @count"; opts: cue (full text), pre (text put in front of the stock cue), g, chk, brk
function row(spec, o = {}) {
  const [main, cnt] = spec.split(' @');
  const [p, h, t] = main.split(' ');
  const stock = CUE[p] && CUE[p][h] && CUE[p][h][t];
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
const stint = (label, rows) => { rows[0] = { ...rows[0], brk: label }; return rows; };

// ---------- Pens 1–4: the same on both paths
const LOG = { FB: 'Normal four-seam, the way he threw it in 2026. We\'re measuring, not fixing.', SW: 'Normal sweeper. Logging shape, speed and arm slot.',
  SL: 'Normal slider. Logging shape, speed and arm slot.', CH: 'Normal changeup. Logging shape, speed and arm slot.' };
const logRow = spec => row(spec, { cue: LOG[spec.split(' ')[0]], chk: 'log', g: spec.startsWith('CH') ? 'CH-nd' : undefined });
const pen1 = number(['FB L up/mid', 'FB R up/mid', 'FB L up/mid', 'FB R up/mid', 'FB R up/mid',
  'SW L down/away', 'SW L mid/offaway', 'SW R down/in', 'SW R mid/away', 'SL L down/away', 'SL R down/in', 'SL L mid/away',
  'CH R down/away', 'CH R down/mid', 'CH R below/away'].map(logRow));

const zeroFB = spec => row(spec + ' @0-0', { cue: '0-0 four-seam. Glove target, catcher doesn\'t move.' });
const zeroEdge = (spec, name, where) => row(spec + ' @0-0', { cue: `0-0 ${name}, ${where}. On the edge, not at the belt.` });
const forStrike = (spec, name) => row(spec, { cue: name + ' for a strike, in the zone.', g: spec.startsWith('CH') ? 'CH-nd' : undefined });
const pen2 = number([
  ...['FB R up/away', 'FB R up/away', 'FB R up/in', 'FB R up/in', 'FB L up/away', 'FB L up/away', 'FB L up/in', 'FB L up/in'].map(zeroFB),
  zeroEdge('SW L down/away', 'sweeper', 'knee high and away'), zeroEdge('SW L down/away', 'sweeper', 'knee high and away'),
  zeroEdge('SW R mid/away', 'sweeper', 'back door on the outer edge'),
  zeroEdge('SL L down/away', 'slider', 'knee high and away'), zeroEdge('SL L down/away', 'slider', 'knee high and away'),
  zeroEdge('SL R down/in', 'slider', 'knee high at the back foot'),
  forStrike('CH R down/away', 'Changeup'), forStrike('CH R down/mid', 'Changeup'),
  forStrike('SW L mid/away', 'Sweeper'), forStrike('SL L mid/away', 'Slider'),
]);

const setFB = () => row('FB R up/away', { cue: 'Four-seam first. It sets the speed the changeup has to come off.' });
const chHis = (spec, chk) => row(spec, { g: 'CH-nd', chk, cue: 'His changeup: same arm speed as the four-seam, let the grip slow it down.' });
const chSplit = (spec, chk) => row(spec, { g: 'HBSC', chk, cue: 'Split-change: fingers split just outside the two-seam, ball back in the hand. Throw it like the four-seam.' });
const abBlocks = chk => [
  setFB(), chHis('CH R down/away', chk), chHis('CH R down/mid', chk), chHis('CH R below/away', chk),
  setFB(), chSplit('CH R down/away', chk), chSplit('CH R down/mid', chk), chSplit('CH R below/away', chk),
  setFB(), chHis('CH R down/away', chk), chHis('CH R down/mid', chk), chHis('CH R below/away', chk),
  setFB(), chSplit('CH R down/away', chk), chSplit('CH R down/mid', chk), chSplit('CH R below/away', chk),
];
const pen3 = number([...abBlocks('shape'), row('SW R down/in'), row('SL R down/in'), row('SW L down/away'), row('SL L down/away')]);
const pen4 = number([...abBlocks('both'), row('SW L down/away'), row('SW L mid/offaway'), row('SW R mid/away'), row('SW R down/in'),
  row('SL L down/away'), row('SL L below/away'), row('SL R down/in'), row('FB L up/in'), row('FB R up/in'), row('FB L above/in')]);

// ---------- Pens 5–11: Path A keeps a changeup, Path B gives its job to the back-foot slider and back-door sweeper
const pen5 = both([
  'FB R up/away', 'SW R mid/away', 'FB R up/in', ['CH R down/away', 'SL R down/in'], 'FB L up/away', 'SW L down/away',
  'SL L down/away', 'FB L up/in', 'SW L mid/offaway', 'FB R above/in', 'SL R down/in', 'FB R up/away',
  ['CH R down/mid', 'SW R down/in'], 'SW R down/in', 'FB L up/mid', 'SL L mid/away', 'FB L above/in', 'SW L below/away',
  'FB R up/in', ['CH R below/away', 'SL R below/in'], 'FB R up/away', 'SW L down/away', 'FB L up/away', 'FB R up/mid',
]);

const pair = (a, aCue, b, bCue) => [row(a, { cue: 'Pair, pitch 1: ' + aCue }), row(b, { cue: 'Pair, pitch 2: ' + bCue })];
const times = (n, f) => Array.from({ length: n }, f).flat();
const pen6 = (() => {
  const head = [
    ...times(4, (_, i) => i % 2
      ? pair('FB R up/in', 'four-seam up and in. Remember the line it started on.', 'SW R down/in', 'sweeper starts on the same line and finishes at the back foot.')
      : pair('FB L up/away', 'four-seam at the top of the zone, away. Remember the line it started on.', 'SW L down/away', 'sweeper starts on the same line and finishes at the knee, away.')),
    ...times(3, () => pair('FB L up/away', 'four-seam up and away.', 'SL L down/away', 'slider starts on the same line and finishes at the knee, away.')),
    ...times(3, () => pair('SL L mid/away', 'slider for a strike, outer third.', 'SW L mid/offaway', 'sweeper starts on the slider line and keeps going off the plate.')),
  ];
  const righty = {
    A: times(3, () => pair('FB R up/away', 'four-seam up and away.', 'CH R below/away', 'changeup starts on the four-seam line and dives under it.')),
    B: times(3, () => pair('FB R up/in', 'four-seam up and in.', 'SL R below/in', 'slider starts on the same line and finishes under the zone at the back foot.')),
  };
  const tail = times(2, () => pair('FB R up/away', 'four-seam up and away.', 'SW R mid/away', 'sweeper starts off the plate and comes back to the outer edge.'));
  return { A: number([...head, ...righty.A, ...tail]), B: number([...head, ...righty.B, ...tail]) };
})();

// Count-pen hitters. Behind in the count the answer is the four-seam at the top: 70% strikes and no home runs in 2026.
const HIT = {
  L1: ['FB L up/away @0-0', 'SW L down/away @0-1', 'FB L above/in @0-2', 'SW L mid/offaway @1-2', 'SL L below/away @2-2'],
  L2: ['SL L down/away @0-0', 'FB L up/in @1-0', 'FB L up/away @2-0', 'SW L down/away @2-1', 'FB L up/mid @3-1'],
  L3: ['SW L down/away @0-0', 'FB L up/in @0-1', 'SL L down/away @1-1', 'FB L above/in @1-2', 'SW L below/away @2-2'],
  R1: ['FB R up/away @0-0', 'SW R mid/away @0-1', ['CH R below/away @0-2', 'SL R below/in @0-2'], 'FB R above/in @1-2', 'SL R down/in @2-2'],
  R2: ['FB R up/in @0-0', 'FB R up/away @1-0', 'SL R down/in @2-0', ['CH R down/away @2-1', 'FB R up/in @2-1'], 'FB R up/mid @3-1'],
  R3: ['SW R mid/away @0-0', 'FB R up/in @0-1', ['CH R down/away @1-1', 'SL R down/in @1-1'], 'FB R above/in @1-2', 'SW R down/in @2-2'],
  R4: ['SL R down/in @0-0', 'FB R up/away @0-1', 'SW R mid/away @1-1', ['CH R below/away @1-2', 'FB R above/in @1-2'], 'SL R below/in @2-2'],
};
const pen7 = both([...HIT.R1, ...HIT.L1, ...HIT.R2, ...HIT.L2, ...HIT.R3, ...HIT.L3]);
const pen8 = both([...HIT.R1, ...HIT.R2, ...HIT.L2, ...HIT.R3, ...HIT.L1, ...HIT.R4]);

// One-inning stints: short at-bats, strike one called out.
const ab = (first, ...rest) => (path) => [strikeOne(Array.isArray(first) ? first[path] : first), ...rest.map(x => row(Array.isArray(x) ? x[path] : x))];
const AB = {
  r1: ab('FB R up/away', 'SW R mid/away', 'FB R above/in', ['CH R below/away', 'SL R below/in']),
  r2: ab('FB R up/in', 'SL R down/in', 'FB R up/away'),
  r3: ab('SW R mid/away', 'FB R up/in', ['CH R down/away', 'SL R down/in'], 'FB R above/in'),
  r4: ab('FB R up/away', 'SW R down/in'),
  l1: ab('FB L up/away', 'SW L down/away', 'SW L mid/offaway'),
  l2: ab('SL L down/away', 'FB L up/in', 'SW L below/away'),
  l3: ab('FB L up/in', 'SL L down/away', 'FB L above/in', 'SW L mid/offaway'),
};
const stints = plan => {
  const make = k => number(plan.flatMap(([label, abs]) => stint(label, abs.flatMap(a => AB[a](k)))));
  return { A: make(0), B: make(1) };
};
const two = stints([['Stint 1', ['r1', 'l1', 'r2', 'l2']], ['Sit 10 minutes · Stint 2', ['r3', 'l3', 'r2', 'r4']]]);

const LIVE = {
  A: [
    { ab: 1, h: 'R', first: 'Four-seam, top of the zone', ahead: 'Back-door sweeper, then four-seam above the hands', behind: 'Four-seam at the top of the zone', finish: 'Changeup under the zone' },
    { ab: 2, h: 'L', first: 'Four-seam up and away', ahead: 'Sweeper at the knee, away', behind: 'Four-seam at the top of the zone', finish: 'Sweeper off the plate' },
    { ab: 3, h: 'R', first: 'Four-seam up and in', ahead: 'Changeup down and away', behind: 'Four-seam up and away', finish: 'Back-foot slider' },
    { ab: 4, h: 'L', first: 'Slider at the knee, away', ahead: 'Four-seam above the hands', behind: 'Four-seam up and in', finish: 'Sweeper under the zone' },
    { ab: 5, h: 'R', first: 'Back-door sweeper', ahead: 'Four-seam up and in, then changeup under the zone', behind: 'Four-seam at the top of the zone', finish: 'Four-seam above the hands' },
    { ab: 6, h: 'L', first: 'Sweeper at the knee, away', ahead: 'Four-seam up and in', behind: 'Slider for a strike, outer third', finish: 'Sweeper off the plate' },
    { ab: 7, h: 'R', first: 'Four-seam up and away', ahead: 'Back-foot slider', behind: 'Four-seam up and in', finish: 'Back-foot sweeper' },
    { ab: 8, h: 'L', first: 'Four-seam up and in', ahead: 'Slider at the knee, away', behind: 'Four-seam at the top of the zone', finish: 'Four-seam above the hands' },
  ],
};
LIVE.B = LIVE.A.map(a => ({ ...a,
  ahead: a.ahead.replace('then changeup under the zone', 'then back-foot slider').replace('Changeup down and away', 'Back-foot slider'),
  finish: a.finish.replace('Changeup under the zone', 'Back-foot slider under the zone') }));

const CAP = { all: 'Ball flight · Mocap · High-speed video', video: 'Ball flight · High-speed video', flight: 'Ball flight', mocap: 'Ball flight · Mocap' };
const g = (strike, spot, shape) => ({ strike, spot, shape });

const player = {
  slug: 'nardi',
  name: 'Andrew Nardi',
  hand: 'L',
  org: 'Miami Marlins · MLB',
  from: 'Age 28 · 6\'3" · Arizona',
  goalsLabel: 'Goals from his 2026 season',
  derek: ['Four-seam stays', 'Strike one to righties', 'Breaking ball on the edge', 'Land the sweeper', 'Pick the pitch for righties'],
  where: [
    '2026 with Miami, March 27 to May 27: 25 games in relief, 22.2 innings, 5.16 ERA, 27.3% strikeouts, 11.1% walks, 4 home runs. No games after May 27.',
    'The four-seam is the pitch: 94.6 mph (top 97.3) with 17.3" of ride, 70% strikes, whiffs on 29% of swings and no home runs. 62% were in the top third of the zone or above.',
    'Three of the four home runs came on the first pitch: two sweepers and a slider that stayed at the belt. The sweeper got whiffs on 41% of swings, and 43% were in the zone.',
    'Righties: first-pitch strikes on 31 of 51 (61%), against 37 of 48 lefties (77%). The changeup was 89.7 mph, 4.9 mph slower than the four-seam, with 15 of 44 in the zone. Righties swung at 13 and missed 2.',
  ],
  goals: [
    { k: 'Four-seam stays', v: 'Same pitch. Top third of the zone or above on 60%+ when it\'s called up there (62% of all four-seams in 2026), with 16"+ of ride.' },
    { k: 'Strike one to righties', v: '65%+ first-pitch strikes to righties in the count pens (61% in 2026), and walks under 9% over 40 live at-bats (11.1% in 2026).' },
    { k: 'Breaking ball on the edge', v: 'First-pitch sweepers and sliders at the knee or on the outer edge, not at the belt. Three first-pitch breaking balls at the belt went for home runs in 2026.' },
    { k: 'Land the sweeper', v: '50%+ in the zone when it\'s called for a strike (43% of all sweepers in 2026). Same shape.' },
    { k: 'Pitch for righties', v: 'Gate 1 picks it: a changeup 8+ mph slower than the four-seam (Path A), or the back-foot slider and back-door sweeper do that job (Path B).' },
  ],
  mix: { A: { FB: 48, SW: 24, SL: 16, CH: 12 }, B: { FB: 50, SW: 28, SL: 22 } },
  paths: { A: 'Path A · Changeup stays', B: 'Path B · Slider and sweeper to righties' },
  pathGate: 4,
  pathNote: 'The first four pens are the same on both paths. Gate 1 (end of Week 12) decides whether a changeup stays for righties. Path A keeps the grip that slows it down; Path B parks the changeup, and the back-foot slider and back-door sweeper take that job.',
  prep: [
    { wk: '1–3', phase: 1, items: [
      'Derek\'s assessment sets the throwing ramp, and the mound weeks start when the ramp gets there. Week 11 moves with that date.',
      'Ask the Marlins for their offseason plan for him, so the two don\'t fight.',
      'Walk the grip cards in hand: his changeup and the split-change.' ] },
    { wk: '4–7', phase: 2, items: [
      'Grip feel inside Derek\'s catch play, once Derek clears it: the last 5 throws of Day 5 with the split-change at 60 ft or less, 75%. Feel only.' ] },
    { wk: '8–10', phase: 3, items: [
      'Mocap: arm angle, release height and extension. In 2026 his arm angle held at about 40° from March through May. That\'s the number to match.',
      'Week 10, Day 5: flat-ground high-speed video of the four-seam and both changeup grips.' ] },
  ],
  grips: ['FF-nd', 'SW-nd', 'SL-nd', 'CH-nd', 'HBSC', 'CH-G1nd'],
  gripNotes: {
    'FF-nd': 'No change. Top of the zone and above.',
    'SW-nd': 'No change. Knee high or off the plate to lefties, back door or back foot to righties.',
    'SL-nd': 'No change. The breaking ball he lands. Back foot to righties.',
    'CH-nd': 'Gate 1 candidate: his grip, thrown slower.',
    'HBSC': 'Gate 1 candidate: the split takes the speed off for him.',
    'CH-G1nd': 'Path A, Pens 5–12: whichever changeup wins Gate 1.',
  },
  bands: [
    { p: 'FB', name: 'Four-seam', band: 'IVB 16"+ · top third or above on 60%+ when called up · velo logged every pen.', why: '2026: 94.6 mph (top 97.3), 17.3" of ride, 7.2" of run, 70% strikes. Whiffs on 29% of swings, no home runs.' },
    { p: 'SW', name: 'Sweeper', band: 'Within 2" of 2026 · 50%+ in the zone when called for a strike.', why: '2026: 82.7 mph, +3.7" / 14.5" glove side, 43% in the zone, whiffs on 41% of swings.' },
    { p: 'SL', name: 'Slider', band: 'Within 2" of 2026 · stays at least 2 mph harder than the sweeper with 6"+ less sweep · strikes 65%+.', why: '2026: 85.8 mph, +2.0" / 5.4" glove side, 69% strikes. It sat 3.1 mph harder than the sweeper with 9.1" less sweep.' },
    { p: 'CH', name: 'Changeup (Path A)', band: '8+ mph off the four-seam · IVB 6" or less · HB +13"+ arm side · 40%+ in the zone when called for a strike.', why: '2026: 89.7 mph, 4.9 mph off the four-seam, +5.0" of ride, 15.7" of run. 15 of 44 in the zone.' },
  ],
  gates: {
    4: { name: 'Gate 1 · A changeup for righties?', after: 4,
      rule: 'Every changeup from Pens 3 and 4 by grip. In band: 8+ mph slower than that pen\'s four-seams, IVB 6" or less, 13"+ of run. In Pen 4 it also has to be in the zone on 40%+ of the ones called for a strike.',
      branches: [
        { path: 'A', label: 'Path A · Changeup stays', if: 'Either grip lands in band on 2 of 3 or better.', then: 'The grip that lands in band more often is his changeup from Pen 5.' },
        { path: 'B', label: 'Path B · Slider and sweeper to righties', if: 'Neither grip lands in band on 2 of 3.', then: 'The changeup is parked: maintenance reps only. Righties get the back-foot slider and the back-door sweeper. Brian, Derek and Andrew agree before the switch.' },
      ] },
    6: { name: 'Gate 2 · Strikes', after: 6,
      rule: 'Strike rate on four-seams, and zone rate on sweepers called for a strike, in Pens 5 and 6.',
      branches: [
        { path: '-', label: 'Yes', if: '68%+ strikes on four-seams, and 50%+ of those sweepers in the zone.', then: 'Count pens as written.' },
        { path: '-', label: 'Not yet', if: 'Under either mark.', then: 'Repeat the Pen 2 strike block until it\'s there; the count pens wait.' },
      ] },
  },
  open: [
    'Built from his 2026 season: 25 games and 378 tracked pitches with Miami. Derek\'s plan for him hasn\'t come in yet; the goals swap for his when it does.',
    'His last game in 2026 was May 27. Derek\'s assessment decides how fast the ramp goes. Week 1 is the day Derek starts it, and the weeks shift with that date.',
    'Pitch counts per pen are a proposal and follow Derek\'s mound volume.',
    'He threw 7 sinkers in 2026, all to lefties. It isn\'t scripted here.',
    'Reliever build: Pens 9–11 are one-inning stints.',
  ],
  pens: [
    { num: 1, wk: 11, day: 1, pct: '75%', title: 'Measurement pen', capture: CAP.all, grade: g(60, 40, 60), planned: pen1.length, rows: pen1,
      focus: 'Every pitch, the way he threw it in 2026. The numbers to start from: arm angle, four-seam ride, the gap between the slider and the sweeper, and how much slower the changeup is than the four-seam.',
      note: 'Nothing gets fixed today.' },
    { num: 2, wk: 11, day: 5, pct: '75–80%', title: 'Strike pen', capture: CAP.all, grade: g(62, 40, 60), planned: pen2.length, rows: pen2,
      focus: 'Eight 0-0 four-seams first, righties before lefties, two in a row to each spot. Then six 0-0 breaking balls to the edge. In 2026 his first pitch was a strike to 61% of righties and 77% of lefties.',
      note: 'Graded on strike rate first: 65%+ on the eight 0-0 four-seams. A 0-0 breaking ball at the belt doesn\'t count, even if it\'s a strike.' },
    { num: 3, wk: 12, day: 1, pct: '80%', title: 'Changeup A/B', capture: CAP.video, grade: g(60, 40, 60), planned: pen3.length, rows: pen3,
      focus: 'His changeup against the split-change grip in alternating blocks of three, all to righties. A four-seam opens each block to set the speed. In 2026 the changeup was 89.7 mph, 4.9 mph slower than the four-seam; the target is 8 mph or more.',
      note: 'Grade the changeups on speed and shape only. Location doesn\'t count until Pen 4.' },
    { num: 4, wk: 12, day: 5, pct: '80–85%', title: 'Changeup A/B, second look', capture: CAP.video, grade: g(65, 50, 65), planned: pen4.length, rows: pen4,
      focus: 'Same A/B so Gate 1 has two pens of data. This time the changeups have to be in the zone too. Sweepers, sliders and a few four-seams back in.',
      note: 'Gate 1 gets called before Pen 5.' },
    { num: 5, wk: 13, day: 1, pct: '85%', title: 'Locate the new mix', capture: CAP.flight, grade: g(65, 50, 65), planned: 24, paths: pen5,
      focus: 'The 2027 mix in one pen, close to the path\'s target usage. Four-seams up, breaking balls on the edge.',
      note: 'Gate 2 starts here: strikes on four-seams, and sweepers called for a strike, are charted in Pens 5 and 6.' },
    { num: 6, wk: 13, day: 5, pct: '85%', title: 'Same-plane pairs', capture: CAP.all, grade: g(65, 50, 65), planned: 30, paths: pen6,
      focus: 'Throw in pairs. Pitch 1 sets the line, pitch 2 starts on it and breaks off it.', note: null },
    { num: 7, wk: 14, day: 1, pct: '90%', title: 'Count pen', capture: CAP.flight, grade: g(65, 50, 65), planned: 30, paths: pen7,
      focus: 'Six imaginary hitters, called by count. Two of them start behind: at 2-0 and 3-1 the answer is the four-seam at the top. It was a strike 70% of the time in 2026 and nobody hit it out.',
      note: 'The catcher calls the count out loud before each pitch.' },
    { num: 8, wk: 14, day: 5, pct: '90%', title: 'Count pen, righties first', capture: CAP.flight, grade: g(70, 60, 70), planned: 30, paths: pen8,
      focus: 'Four righties and two lefties. Strike one to righties is the goal: 65% or better on the 0-0 pitches. This is where the pitch for righties earns its spot.', note: null },
    { num: 9, wk: 15, day: 1, pct: '90–95%', title: 'Two one-inning stints', capture: CAP.all, grade: g(70, 60, 70), planned: two.A.length, paths: two,
      focus: 'An inning, a 10-minute sit, then a second inning. The reliever read: does the stuff come back after sitting down?', note: null },
    { num: 10, wk: 15, day: 5, pct: 'Game intent', title: 'Two high-leverage stints', capture: CAP.flight, grade: g(70, 60, 70), planned: two.A.length, paths: two,
      focus: 'One inning at full intent, a 10-minute sit, then a second inning at the same intent. Velo and shape graded against Pen 9.', note: null },
    { num: 11, wk: 16, day: 1, pct: 'Game intent', title: 'Two stints, full mix', capture: CAP.mocap, grade: g(70, 60, 70), planned: two.A.length, paths: two,
      focus: 'Every pitch in, full intent. Last scripted pen before live hitters.', note: null },
    { num: 12, wk: 16, day: 5, pct: 'Live ABs', title: 'Live at-bats', capture: CAP.video, grade: g(70, 60, 70), planned: 30, live: LIVE,
      focus: 'Eight live hitters, four of them righties. This is where fixes start to count.',
      note: 'Walks are the gate: under 9% across 40 live at-bats this spring before anything is credited. Pitch counts cap at about 30.' },
  ],
};

// sanity: every row's grip exists, every pen has the pitch count it says
const allGrips = { ...data.grips, ...GRIPS };
for (const pen of player.pens) {
  for (const rows of [pen.rows, pen.paths && pen.paths.A, pen.paths && pen.paths.B].filter(Boolean)) {
    if (rows.length !== pen.planned) throw new Error(`Pen ${pen.num}: ${rows.length} rows, planned ${pen.planned}`);
    for (const r of rows) if (!allGrips[r.g]) throw new Error(`Pen ${pen.num}: unknown grip ${r.g}`);
    if (pen.paths && rows === pen.paths.B && rows.some(r => r.p === 'CH')) throw new Error(`Pen ${pen.num}: Path B still has a changeup`);
  }
}
for (const k of player.grips) if (!allGrips[k]) throw new Error('unknown grip ' + k);

// Write it back as text, so every other pitcher's data stays byte for byte what it was. The block is one line of
// JSON with ", " and ": " separators; his entry goes last in players and his grips go last in grips.
const py = v => v === null ? 'null' : Array.isArray(v) ? '[' + v.map(py).join(', ') + ']'
  : typeof v === 'object' ? '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + py(x)).join(', ') + '}'
  : JSON.stringify(v).replace(/</g, '\\u003c');
let text = html.match(RE)[2];
const SPLIT = '], "grips": {';
if (text.split(SPLIT).length !== 2 || !text.endsWith('}}')) throw new Error('data block is not shaped as expected');
let [players, grips] = text.split(SPLIT);
const mine = players.indexOf(', {"slug": "nardi"');
if (mine >= 0) {                                             // re-run: only safe while he is the last player
  if (players.indexOf('{"slug": ', mine + 12) >= 0) throw new Error('another player was added after him; replace his entry by hand');
  players = players.slice(0, mine);
}
grips = grips.slice(0, -2);
for (const k of Object.keys(GRIPS)) grips = grips.replace(new RegExp(', "' + k + '": \\{[^{}]*\\}'), '');   // re-run: drop his old grip cards
text = players + ', ' + py(player) + SPLIT + grips + Object.entries(GRIPS).map(([k, v]) => ', ' + JSON.stringify(k) + ': ' + py(v)).join('') + '}}';
const check = JSON.parse(text);
if (JSON.stringify(check.players[check.players.length - 1]) !== JSON.stringify(player)) throw new Error('his entry did not round-trip');
fs.writeFileSync(FILE, html.replace(RE, (_, a, __, c) => a + text + c));
for (const pen of player.pens) {
  const show = rows => { const c = {}; rows.forEach(r => c[r.p] = (c[r.p] || 0) + 1); return rows.length + ' ' + Object.entries(c).map(([k, v]) => k + ' ' + Math.round(v / rows.length * 100)).join(' · '); };
  console.log(`Pen ${pen.num} ${pen.title}: ` + (pen.rows ? show(pen.rows) : pen.paths ? 'A ' + show(pen.paths.A) + ' | B ' + show(pen.paths.B) : 'live'));
}
