// Builds one interactive 2026 snapshot page per pitcher from his one-page snapshot PDF.
//   node tools/snapshots/build-interactive.mjs <folder with the snapshot PDFs> [--dump]
// Needs Poppler's pdftotext on PATH. Every number and sentence on a page comes out of that pitcher's PDF;
// nothing is typed in by hand. Output: docs/<pitcher id>/snapshot-2026.html (self-contained).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PDF_DIR = process.argv[2];
const DUMP = process.argv.includes('--dump');
if (!PDF_DIR) { console.error('usage: node tools/snapshots/build-interactive.mjs <pdf folder> [--dump]'); process.exit(1); }

// PDF file -> roster id
const PITCHERS = {
  'brian-curley': 'curley', 'caleb-bolden': 'bolden', 'cole-henry': 'henry', 'frank-mozzicato': 'mozzicato',
  'garrett-edwards': 'edwards', 'hunter-barco': 'barco', 'joey-volchko': 'volchko', 'josh-ekness': 'ekness',
  'jt-quinn': 'quinn', 'matt-scott': 'scott', 'patrick-monteverde': 'monteverde', 'tom-cosgrove': 'cosgrove'
};

const ent = s => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// House rule: no vendor or data-source names on a player page.
const scrub = s => s
  .replace(/Full TrackMan \+ Edgertronic/g, 'Full pitch-tracking + high-speed video')
  .replace(/TrackMan \+ Edgertronic/g, 'pitch-tracking + high-speed video')
  .replace(/pen\/Edgertronic video/g, 'pen or high-speed video')
  .replace(/on the\s+Edgertronic/g, 'on high-speed video')
  .replace(/TrackMan game CSVs/g, 'pitch-tracking game files')
  .replace(/bullpen TrackMan sessions/g, 'tracked bullpen sessions')
  .replace(/College season stats from Georgia Athletics\./g, 'Official college season stats.')
  .replace(/ \(FanGraphs\)/g, '')
  .replace(/TrackMan/g, 'pitch-tracking').replace(/Edgertronic/g, 'high-speed video');

function pdftotext(args) { return execFileSync('pdftotext', ['-enc', 'UTF-8', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }); }

function readBlocks(pdf) {
  const h = pdftotext(['-bbox-layout', pdf, '-']);
  const blocks = [];
  for (const b of h.matchAll(/<block xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/block>/g)) {
    const lines = [...b[5].matchAll(/<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/line>/g)].map(l => ({
      x: +l[1], y: +l[2], x2: +l[3], y2: +l[4],
      words: [...l[5].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map(w => ({ x: +w[1], y: +w[2], x2: +w[3], y2: +w[4], t: ent(w[5]) }))
    }));
    lines.forEach(l => { l.t = l.words.map(w => w.t).join(' '); });
    // Join wrapped lines; a line that ends in "letter-" wrapped at a real hyphen (first-year, HR-risk).
    let text = '';
    lines.forEach((l, i) => { text += (i === 0 ? '' : (/[A-Za-z]-$/.test(text) ? '' : ' ')) + l.t; });
    blocks.push({ x: +b[1], y: +b[2], x2: +b[3], y2: +b[4], lines, text });
  }
  return blocks;
}

function parse(file) {
  const pdf = path.join(PDF_DIR, file + '.pdf');
  const B = readBlocks(pdf);
  const lay = pdftotext(['-layout', pdf, '-']).split(/\r?\n/).filter(x => x.trim()).map(x => x.replace(/\s+/g, ' ').trim());
  const find = re => B.find(b => re.test(b.text));
  const D = { file };

  // ---- header ----
  const bio = find(/^[RL]HP ·/);
  const parts = bio.text.split(' · ');
  D.hand = parts[0];
  const k = parts.findIndex(p => /^\d' ?\d+" \d+$/.test(p));
  D.eyebrow = parts.slice(0, k + 1).join(' · ');
  D.org = parts[k + 1];
  D.role = parts.slice(k + 2).join(' · ');
  const nameBlock = B.find(b => b.y < bio.y + 2 && /^[A-Z][A-Z .'-]+$/.test(b.text) && b.text.length > 4 && !/SNAPSHOT|^NB$|N O B R A N D|NO BRAND|A N A LY/.test(b.text));
  D.name = nameBlock.text.split(' ').map(w => w.length <= 2 ? w : w[0] + w.slice(1).toLowerCase()).join(' ');
  const firstHead = B.filter(b => /^2026 (BY LEVEL|PROFILE)/.test(b.text)).sort((a, b) => a.y - b.y)[0];
  D.summary = B.filter(b => b.y > bio.y2 - 1 && b.y2 < firstHead.y + 1 && b !== bio && b.x < 60 && !/N O B R A N D|A N A LY T I C S|NO BRAND/.test(b.text))
    .sort((a, b) => a.y - b.y).map(b => b.text).join(' ');

  // ---- season tables (layout text) ----
  D.levels = [];
  for (let i = 0; i < lay.length; i++) {
    const m = lay[i].match(/^(MLB|AAA|AA|A\+|A|Rk|CPX) (\d+\/\d+) ([\d.]+) ([\d.]+) (—|[\d.]+) ([\d.]+) ([\d.]+) (\d+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) (\d+ \/ \d+) (\d+ \/ \d+)(?: (.*))?$/);
    if (!m) continue;
    const t = lay[i + 1].match(/^(.*?) (\d+ BF · \d+ HR) (\d+ BF · \d+ HR)$/);
    D.levels.push({ level: m[1], team: t[1], g: m[2], ip: m[3], era: m[4], fip: m[5], k: m[6], bb: m[7], hr: m[8], csw: m[9], whiff: m[10], gb: m[11], fps: m[12],
      vl: m[13], vr: m[14], vlbf: t[2], vrbf: t[3], models: m[15] || '' });
  }
  D.seasons = [];
  for (let i = 0; i < lay.length; i++) {
    const m = lay[i].match(/^(20\d\d) ([\d—]+\/\d+) ([\d.]+) (\d+-\d+) ([\d.]+) (\d+) (—|\d+)(?: (.*))?$/);
    if (m) D.seasons.push({ year: m[1], team: lay[i + 1], g: m[2], ip: m[3], wl: m[4], era: m[5], k: m[6], bb: m[7], notes: m[8] || '' });
  }
  const prof = lay.find(l => /^2026 PROFILE /.test(l));
  D.profileNote = prof ? prof.replace(/^2026 PROFILE /, '') : '';

  // ---- measured arsenal (layout text) ----
  D.arsenal = [];
  const cap = lay.find(l => /^ARSENAL tracked pitches:/.test(l));
  D.tracked = cap ? cap.match(/tracked pitches: ([^·]+)/)[1].trim() : '';
  for (let i = 0; i < lay.length; i++) {
    const m = lay[i].match(/^([A-Z]{2}) (\d+)% ([\d.]+) (-?[\d.]+) (-?[\d.]+) (\d+) (\d+:\d+) ([\d.]+) ([\d.]+) \/ ([\d.]+) (-?[\d.]+)° ([+-][\d.]+) ([+-][\d.]+) ([+-][\d.]+) (\d+) (\d+) (\d+) (\d+) ([\d.]+) (\d+) (\d+) (\d+\/\d+\/\d+) ([+-][\d.]+) (—|\d+)$/);
    if (!m) continue;
    const n = lay[i + 1].match(/^(.+?) (\d+) ?\/ ?(\d+) max ([\d.]+) lg (\d+) xw ([\d.]+)(?: loc (\d+))?$/);
    D.arsenal.push({ code: m[1], name: n[1], use: m[2], velo: m[3], ivb: m[4], hb: m[5], spin: m[6], ext: m[8], relH: m[9], relS: m[10],
      zone: m[15], whiff: m[16], csw: m[17], chase: m[18], ev: m[19], hard: m[20], gb: m[21], vl: n[2], vr: n[3], top: n[4] });
  }

  // ---- prose (positioned blocks) ----
  const who = find(/^W H O H E WA S/), plan = find(/^O F F S E A S O N P L A N/);
  const foot = B.filter(b => /PA L M B E A C H|I N T E R N A L|nobrandbaseball@/.test(b.text));
  const footY = Math.min(...foot.map(b => b.y));
  const lanes = [['mocap', /^MOCAP & DELIVERY$/], ['shapes', /^PITCH SHAPES & GRIPS$/], ['strength', /^STRENGTH & WORKOUTS$/], ['pens', /^BULLPENS & PLAN$/]]
    .map(([key, re]) => ({ key, head: find(re) }));
  const isHead = b => b === who || b === plan || lanes.some(l => l.head === b) || /^every item is tied/.test(b.text);
  // The "who he was" notes can sit beside the plan header row in a second column; take everything from the
  // who header down to the lane headers that is not a header itself.
  const laneY = Math.min(...lanes.map(l => l.head.y));
  D.who = B.filter(b => b.y > who.y && b.y < laneY - 1 && !isHead(b)).sort((a, b) => (a.y - b.y) || (a.x - b.x)).map(b => b.text);
  const source = B.filter(b => b.y > laneY && b.y < footY - 1 && b.x < 27 && !isHead(b));
  D.source = source.sort((a, b) => a.y - b.y).map(b => b.text).join(' ');
  D.plan = {};
  lanes.forEach((l, i) => {
    const x0 = l.head.x - 4, x1 = i + 1 < lanes.length ? lanes[i + 1].head.x - 4 : 1e9;
    D.plan[l.key] = B.filter(b => b.y > l.head.y2 - 1 && b.y < footY - 1 && b.x >= x0 && b.x < x1 && !isHead(b) && !source.includes(b))
      .sort((a, b) => a.y - b.y).map(b => b.text);
  });

  // ---- "what we need in hand" and the reported (not measured) arsenal ----
  const need = find(/^W H A T W E N E E D/), rep = find(/R E P O RT E D A R S E N A L/);
  D.need = need ? B.filter(b => b.y > need.y2 - 1 && b.y < (rep && rep.y > need.y ? rep.y : who.y) - 1 && b.x >= need.x - 2 && b.x < need.x + 330 && b !== need)
    .flatMap(b => b.lines).sort((a, b) => a.y - b.y).map(l => l.t) : [];
  D.reported = [];
  if (rep) {
    const L = B.flatMap(b => b.lines);
    const hp = L.find(l => l.t === 'PITCH' && l.y > rep.y && l.y < rep.y + 22 && l.x >= rep.x - 4);
    const hn = L.find(l => l.t === 'NOTE' && Math.abs(l.y - hp.y) < 3 && l.x > hp.x);
    // the table ends at the next heading under it
    const end = Math.min(who.y, ...L.filter(l => l.y > hp.y2 && /^(GAME LOG|D AT E|W H O )/.test(l.t)).map(l => l.y));
    // a text line can run across two cells, so cut every line into its name / velo / note pieces first
    const region = [];
    L.filter(l => l.y > hp.y2 - 1 && l.y < end - 2 && l.x >= hp.x - 3).forEach(l => {
      const cells = [[], [], []];
      let inName = Math.abs(l.x - hp.x) < 3;
      l.words.forEach((w, i) => {
        if (w.x >= hn.x - 3) return cells[2].push(w);
        if (inName && i > 0 && w.x - l.words[i - 1].x2 > 12) inName = false;
        cells[inName ? 0 : 1].push(w);
      });
      cells.forEach(c => { if (c.length) region.push({ x: c[0].x, y: l.y, t: c.map(w => w.t).join(' ') }); });
    });
    const rows = region.filter(l => Math.abs(l.x - hp.x) < 3).sort((a, b) => a.y - b.y).map(l => ({ y: l.y, pitch: l.t, velo: [], note: '' }));
    // velo cells are one line each, level with the pitch name
    region.filter(l => l.x > hp.x + 3 && l.x < hn.x - 3).forEach(l => rows.reduce((a, b) => Math.abs(b.y - l.y) < Math.abs(a.y - l.y) ? b : a).velo.push(l.t));
    // note cells wrap: lines 8-9 pt apart are one cell, a bigger step starts the next row's cell
    const notes = [];
    region.filter(l => l.x >= hn.x - 3).sort((a, b) => a.y - b.y).forEach(l => {
      const c = notes[notes.length - 1];
      if (c && l.y - c.y < 10.5) { c.t += ' ' + l.t; c.y = l.y; } else notes.push({ y: l.y, t: l.t });
    });
    if (notes.length !== rows.length) throw new Error(file + ': reported arsenal has ' + rows.length + ' pitches but ' + notes.length + ' notes');
    D.reported = rows.map((r, i) => ({ pitch: r.pitch, velo: r.velo.join(' '), note: notes[i].t }));
  }

  // scrub vendor names everywhere a player reads
  const S = v => typeof v === 'string' ? scrub(v) : Array.isArray(v) ? v.map(S) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, S(x)])) : v;
  return S(D);
}

// ------------------------------------------------------------------------------------------------------------
const PAGE = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'template.html'), 'utf8');
const PLAIN = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'plain.json'), 'utf8'));
const all = {};
for (const [file, id] of Object.entries(PITCHERS)) {
  const D = parse(file); D.id = id; all[id] = D;
  // Player-facing wording: tools/snapshots/plain.json holds the same content in simple language.
  // It may drop numbers but never add one: every number in it has to be in the PDF.
  const P = PLAIN[id];
  if (P && !DUMP) {
    const pdfText = pdftotext(['-layout', path.join(PDF_DIR, file + '.pdf'), '-']);
    const nums = s => s.match(/\d[\d,.:\/]*\d|\d/g) || [];
    const texts = [P.summary, ...P.who, ...Object.values(P.plan).flat(), ...(P.notes || []), ...(P.need || []), P.source];
    const bad = [...new Set(texts.flatMap(nums).filter(n => !pdfText.includes(n)))];
    if (bad.length) throw new Error(id + ': plain wording has numbers that are not in the PDF: ' + bad.join(' '));
    for (const k of Object.keys(D.plan)) if (P.plan[k].length !== D.plan[k].length) throw new Error(id + ': plan lane ' + k + ' has a different number of items');
    if ((P.notes || []).length !== D.reported.length || (P.need || []).length !== D.need.length) throw new Error(id + ': notes or need list length differs');
    D.summary = P.summary; D.who = P.who; D.plan = P.plan; D.source = P.source; D.need = P.need || [];
    D.reported.forEach((r, i) => { r.note = P.notes[i]; });
    D.levels.forEach(l => { delete l.fip; delete l.models; });   // model stats stay on the PDF card, not the player page
    delete D.profileNote;
  }
  if (DUMP) continue;
  const out = path.join(ROOT, 'docs', id);
  fs.mkdirSync(out, { recursive: true });
  const html = PAGE.replace(/__NAME__/g, D.name).replace('__DATA__', () => JSON.stringify(D).replace(/</g, '\\u003c'));
  fs.writeFileSync(path.join(out, 'snapshot-2026.html'), html);
  console.log(`${id}: levels ${D.levels.length} seasons ${D.seasons.length} arsenal ${D.arsenal.length} reported ${D.reported.length} who ${D.who.length} plan ${Object.values(D.plan).map(x => x.length).join('/')} need ${D.need.length}`);
}
if (DUMP) console.log(JSON.stringify(all, null, 1));
