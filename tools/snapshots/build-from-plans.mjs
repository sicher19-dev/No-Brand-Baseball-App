// Builds an interactive 2026 snapshot page for pitchers who have no one-page snapshot PDF,
// from what the bullpen plans page (www/pens/index.html) already holds for them:
// the 2026 recap lines, the goals, the pitch targets and the planned 2027 mix.
//   node tools/snapshots/build-from-plans.mjs
// Nothing is typed in here: every word and number on a page is copied from that pitcher's entry.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// bullpen-plans slug -> roster id
const PITCHERS = { skenes: 'skenes', chandler: 'chandler', gore: 'gore', jax: 'jax', gtaylor: 'taylor', joyce: 'joyce',
  dana: 'dana', kudrna: 'kudrna', bwhite: 'white-brandon', jwhite: 'white-josh', panzini: 'panzini', nardi: 'nardi' };

const pens = fs.readFileSync(path.join(ROOT, 'www', 'pens', 'index.html'), 'utf8');
const data = JSON.parse(pens.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const shell = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8');
const head = shell.slice(0, shell.indexOf('<script id="data"'));
const PULLED = JSON.parse(fs.readFileSync(path.join(HERE, 'pulled-2026.json'), 'utf8'));
const PITCH = { '4-Seam Fastball': 'Four-seam', 'Split-Finger': 'Splitter' };
// names the pitcher's own plan uses where the public label differs
const OWN = { skenes: { FS: 'Splinker' }, joyce: { FS: 'Split-change' }, dana: { CH: 'Split-change' } };

const EXTRA_CSS = `
.list{margin:10px 0 0;padding-left:16px;display:grid;gap:8px;color:var(--ink2)}
.list li::marker{color:var(--cy)}
.said{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.said span{border:1px solid var(--line2);padding:4px 8px;font:500 12px/1.3 var(--body);color:var(--ink);background:var(--panel2)}
.fixes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.fix{padding:16px 18px;border:1px solid var(--line);background:var(--panel)}
.fix .num{font:600 11px var(--mono);color:var(--cy);letter-spacing:.14em}
.fix h3{font-size:20px;color:#fff;margin-top:4px}.fix p{margin:8px 0 0;color:var(--ink2);font-size:13.5px}
.chip.tg{background:transparent;border:1px dashed var(--cy);color:var(--cy)}
.pcard{border:1px solid var(--line);background:var(--panel);margin-top:8px}
.pcard button{display:flex;width:100%;align-items:center;gap:10px;background:transparent;border:0;padding:12px 14px;text-align:left}
.pcard button h3{font-size:19px;flex:1}
.pcard button i{font:600 16px var(--mono);color:var(--cy);font-style:normal}
.pcard .body{display:none;padding:0 14px 14px;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
.pcard.open .body{display:grid}
.pcard .body div p{margin:6px 0 0;color:var(--ink2);font-size:13.5px}
.seg{display:inline-flex;border:1px solid var(--line2);margin-bottom:12px;flex-wrap:wrap}
.seg button{background:transparent;border:0;padding:8px 12px;font:600 14px var(--disp);letter-spacing:.06em;text-transform:uppercase;color:var(--ink2)}
.seg button[aria-pressed="true"]{background:var(--cydim);color:#fff;outline:1px solid var(--cy)}
.mix{display:grid;gap:8px;padding:16px 18px}
.mixrow{display:grid;grid-template-columns:110px minmax(0,1fr) 44px;gap:10px;align-items:center;font:500 13px var(--body)}
.mixrow .bar{height:18px;background:var(--panel2);border:1px solid var(--line)}
.mixrow .bar span{display:block;height:100%;transition:width .25s}
.mixrow b{font:600 13px var(--mono);text-align:right}
.go{display:inline-block;margin-top:14px;border:1px solid var(--cy);background:var(--cydim);color:#fff;text-decoration:none;padding:9px 14px;font:600 15px var(--disp);letter-spacing:.08em;text-transform:uppercase}
@media (max-width:700px){.fixes{grid-template-columns:minmax(0,1fr)}.pcard .body{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.mixrow .bar span{transition:none}}
`;

const SCRIPT = `
(function(){
var D=JSON.parse(document.getElementById('data').textContent);
function e(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
var COL={FB:'#ff6b5a',SI:'#f2d15c',CT:'#ffb347',SL:'#a98bff',SW:'#ff8fd0',CB:'#4da8ff',CH:'#36e2b4',SPL:'#9be36a'};
var NAME={FB:'Four-seam',SI:'Sinker',CT:'Cutter',SL:'Slider',SW:'Sweeper',CB:'Curve',CH:'Changeup',SPL:'Splitter'};
var h='',n=0;
function sec(id,title,sub){n++;return '<section id="'+id+'"><div class="sechead"><span class="n">0'+n+'</span><h2>'+title+'</h2>'+(sub?'<p>'+sub+'</p>':'')+'</div>'}
h+='<div class="hero"><div class="hud id"><div class="eyebrow">'+e(D.hand)+' · '+e(D.from)+'</div><h1>'+e(D.name)+'</h1><div class="org"><em>'+e(D.org)+'</em></div>'+
   (D.said.length?'<div class="org" style="margin-top:14px">'+e(D.saidLabel)+'</div><div class="said">'+D.said.map(function(s){return '<span>'+e(s)+'</span>'}).join('')+'</div>':'')+'</div>'+
   '<div class="hud where"><div class="eyebrow">2026 in short</div><ul class="list">'+D.where.map(function(w){return '<li>'+e(w)+'</li>'}).join('')+'</ul></div></div>';
var LEVEL={MLB:'MLB',AAA:'Triple-A',AA:'Double-A','A+':'High-A',A:'Single-A',Rk:'Rookie'};
function sign(v){return (/^-/.test(v)?'':'+')+v}
if(D.lines.length){
  h+=sec('season','Season by level','K% is strikeouts and BB% is walks, out of every hitter he faced.');
  h+='<div class="tablewrap"><table><thead><tr><th>Level</th><th>G</th><th>GS</th><th>IP</th><th>ERA</th><th>K</th><th>K%</th><th>BB</th><th>BB%</th><th>HR</th></tr></thead><tbody>'+
  D.lines.map(function(l){return '<tr><td><b>'+e(LEVEL[l.level]||l.level)+'</b><small>'+e(l.team)+'</small></td>'+[l.g,l.gs,l.ip,l.era,l.so,l.kp+'%',l.bb,l.bbp+'%',l.hr].map(function(v){return '<td class="m">'+e(v)+'</td>'}).join('')+'</tr>'}).join('')+'</tbody></table></div></section>';
}
if(D.pitches.length){
  h+=sec('arsenal','The arsenal','<span class="chip">Measured</span> &nbsp;'+e(D.measured)+' Break is from his side: + ride means it holds up, + run means it moves to his arm side. Exit velo and hard-hit are on balls in play. Tap a pitch.');
  var PC={FF:'#ff6b5a',SI:'#f2d15c',FC:'#ffb347',SL:'#a98bff',ST:'#ff8fd0',CU:'#4da8ff',CH:'#36e2b4',FS:'#9be36a'};
  var W=420,H=420,R=25,px=function(v){return W/2+v*(W/2)/R},py=function(v){return H/2-v*(H/2)/R},dir=D.hand==='LHP'?-1:1,s='';
  s+='<rect x="0" y="0" width="'+W+'" height="'+H+'" fill="#0b1319" stroke="#24394a"/>';
  for(var g=-20;g<=20;g+=10){
    s+='<line x1="'+px(g)+'" y1="0" x2="'+px(g)+'" y2="'+H+'" stroke="'+(g?'#1a2a36':'#2f4a5e')+'"/><line x1="0" y1="'+py(g)+'" x2="'+W+'" y2="'+py(g)+'" stroke="'+(g?'#1a2a36':'#2f4a5e')+'"/>';
    if(g){s+='<text x="'+px(g)+'" y="'+(py(0)+13)+'" fill="#6f8494" font-size="10" text-anchor="middle" font-family="IBM Plex Mono">'+Math.abs(g)+'</text>';
          s+='<text x="'+(px(0)+5)+'" y="'+(py(g)+3)+'" fill="#6f8494" font-size="10" font-family="IBM Plex Mono">'+(g>0?'+':'')+g+'</text>';}
  }
  s+='<text x="'+(W/2)+'" y="13" fill="#a9b9c5" font-size="10" text-anchor="middle" font-family="IBM Plex Mono">RIDE ↑</text>';
  s+='<text x="'+(dir>0?W-6:6)+'" y="'+(H-8)+'" fill="#a9b9c5" font-size="10" text-anchor="'+(dir>0?'end':'start')+'" font-family="IBM Plex Mono">ARM SIDE</text>';
  s+='<text x="'+(dir>0?6:W-6)+'" y="'+(H-8)+'" fill="#a9b9c5" font-size="10" text-anchor="'+(dir>0?'start':'end')+'" font-family="IBM Plex Mono">GLOVE SIDE</text>';
  D.pitches.forEach(function(p,i){var x=px(dir*parseFloat(p.hb)),y=py(parseFloat(p.ivb)),c=PC[p.code]||'#e8f1f6';
    s+='<g class="dot" data-i="'+i+'" tabindex="0" role="button" aria-label="'+e(p.name)+'"><circle cx="'+x+'" cy="'+y+'" r="20" fill="'+c+'" fill-opacity=".14" stroke="'+c+'" stroke-opacity=".5"/><circle class="core" cx="'+x+'" cy="'+y+'" r="11" fill="'+c+'"/><text x="'+x+'" y="'+(y+3.5)+'" text-anchor="middle" font-size="10" font-weight="700" fill="#06090c" font-family="IBM Plex Mono">'+p.code+'</text></g>'});
  h+='<div class="two"><div class="hud plot"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Pitch movement plot, pitcher\\'s view">'+s+'</svg><div class="read" id="pread"></div></div>';
  h+='<div class="tablewrap"><table><thead><tr><th>Pitch</th><th>Use</th><th>vs L</th><th>vs R</th><th>Velo</th><th>Top</th><th>Spin</th><th>Ride</th><th>Run</th><th>Whiff</th><th>EV</th><th>Hard</th></tr></thead><tbody class="pick">'+
  D.pitches.map(function(p,i){return '<tr data-i="'+i+'"><td style="white-space:nowrap"><span class="pill" style="background:'+(PC[p.code]||'#e8f1f6')+'">'+p.code+'</span>'+e(p.name)+'</td>'+
    [p.use+'%',p.vl+'%',p.vr+'%',p.velo,p.top,Number(p.spin).toLocaleString('en-US'),sign(p.ivb),sign(p.hb),p.whiff==null?'—':p.whiff+'%',p.ev,p.hard==null?'—':p.hard+'%'].map(function(v){return '<td class="m">'+e(v)+'</td>'}).join('')+'</tr>'}).join('')+'</tbody></table></div></div></section>';
}
h+=sec('pitches','Pitch by pitch','Tap a pitch. <span class="chip">Where it stands</span> is what the pitch has done. <span class="chip tg">Target</span> is what the offseason is aiming for, not something measured yet.');
h+=D.bands.map(function(b,i){return '<div class="pcard'+(i===0?' open':'')+'"><button type="button" aria-expanded="'+(i===0)+'"><h3>'+e(b.name)+'</h3><i>'+(i===0?'–':'+')+'</i></button><div class="body"><div><span class="chip">Where it stands</span><p>'+e(b.why)+'</p></div><div><span class="chip tg">Target</span><p>'+e(b.band)+'</p></div></div></div>'}).join('')+'</section>';
h+=sec('goals','What we fix',e(D.goalsLabel)+'.');
h+='<div class="fixes">'+D.goals.map(function(g,i){return '<div class="fix"><div class="num">GOAL '+(i+1)+'</div><h3>'+e(g.k)+'</h3><p>'+e(g.v)+'</p></div>'}).join('')+'</div></section>';
var keys=Object.keys(D.mix),same=keys.length<2||JSON.stringify(D.mix[keys[0]])===JSON.stringify(D.mix[keys[1]]);
h+=sec('mix','Planned pitch mix','<span class="chip tg">Target</span> &nbsp;The share of each pitch in the bullpen plan. A plan, not a 2026 number.');
if(!same)h+='<div class="seg">'+keys.map(function(k,i){return '<button type="button" data-k="'+k+'" aria-pressed="'+(i===0)+'">'+e(D.paths[k]||('Path '+k))+'</button>'}).join('')+'</div>';
h+='<div class="hud mix" id="mixbox"></div><a class="go" href="../../pens/index.html#'+e(D.slug)+'">Open the bullpen plan</a></section>';
if(D.open.length)h+='<section id="open"><div class="hud need"><div class="eyebrow">Still open</div><ul>'+D.open.map(function(o){return '<li>'+e(o)+'</li>'}).join('')+'</ul></div></section>';
h+='<p class="note" style="margin-top:28px">Season lines and pitch numbers are his official 2026 regular season. Recap, goals and targets come from his offseason bullpen plan.</p>';
h+='<footer><span>No Brand Baseball Analytics</span><span>2026 snapshot · offseason plan</span></footer>';
document.getElementById('app').innerHTML=h;
function mix(k){var m=D.mix[k],max=Math.max.apply(null,Object.keys(m).map(function(p){return m[p]}));
  document.getElementById('mixbox').innerHTML=Object.keys(m).map(function(p){return '<div class="mixrow"><span>'+(NAME[p]||p)+'</span><div class="bar"><span style="width:'+(m[p]/max*100)+'%;background:'+(COL[p]||'#e8f1f6')+'"></span></div><b>'+m[p]+'%</b></div>'}).join('')}
mix(keys[0]);
var pread=document.getElementById('pread');
function pick(i){var p=D.pitches[i];
  document.querySelectorAll('tbody.pick tr').forEach(function(r){r.classList.toggle('on',+r.dataset.i===i)});
  document.querySelectorAll('.dot').forEach(function(d){var on=+d.dataset.i===i;d.querySelector('.core').setAttribute('stroke',on?'#fff':'none');d.querySelector('.core').setAttribute('stroke-width',on?2:0)});
  pread.innerHTML='<b>'+e(p.name)+'</b> · '+e(p.velo)+' mph, top '+e(p.top)+' · ride '+e(sign(p.ivb))+' in, run '+e(sign(p.hb))+' in<br>thrown '+e(p.use)+'% · '+e(p.vl)+'% to lefties, '+e(p.vr)+'% to righties'+(p.whiff==null?'':' · whiff '+e(p.whiff)+'%');}
if(pread){document.querySelectorAll('tbody.pick tr,.dot').forEach(function(el){el.addEventListener('click',function(){pick(+el.dataset.i)});el.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pick(+el.dataset.i)}})});pick(0);}
document.querySelectorAll('.seg button').forEach(function(b){b.addEventListener('click',function(){document.querySelectorAll('.seg button').forEach(function(x){x.setAttribute('aria-pressed',x===b)});mix(b.dataset.k)})});
document.querySelectorAll('.pcard button').forEach(function(b){b.addEventListener('click',function(){var c=b.parentNode,o=c.classList.toggle('open');b.setAttribute('aria-expanded',o);b.querySelector('i').textContent=o?'–':'+'})});
})();
`;

for (const [slug, id] of Object.entries(PITCHERS)) {
  const p = data.players.find(x => x.slug === slug);
  if (!p) throw new Error('not in the bullpen plans page: ' + slug);
  // Chandler's short lines are his own words; everyone else's are just the goal titles again, so they are left out.
  const ownWords = /his words/i.test(p.goalsLabel || '');
  const D = { slug, id, name: p.name, hand: p.hand === 'L' ? 'LHP' : 'RHP', from: p.from, org: p.org, where: p.where, goals: p.goals,
    goalsLabel: ownWords ? 'Goals for the offseason' : p.goalsLabel, said: ownWords ? p.derek : [], saidLabel: ownWords ? p.goalsLabel : '',
    bands: p.bands.map(b => ({ name: b.name, band: b.band, why: b.why })), mix: p.mix, paths: p.paths || {}, open: p.open || [] };
  // Official 2026 season lines and measured pitch numbers (tools/snapshots/pulled-2026.json, made by pull/pull.mjs + pull/calc.mjs).
  const P = PULLED[id];
  D.lines = P.lines.map(l => ({ level: l.level, team: l.team, g: l.g, gs: l.gs, ip: l.ip, era: l.era, so: l.so, bb: l.bb, hr: l.hr,
    kp: (l.so / l.bf * 100).toFixed(1), bbp: (l.bb / l.bf * 100).toFixed(1) }));
  D.pitches = P.pitches.filter(x => x.use >= 1).map(x => ({ code: x.code, name: (OWN[id] || {})[x.code] || PITCH[x.name] || x.name, use: x.use, vl: x.vl, vr: x.vr,
    velo: x.velo, top: x.top, spin: x.spin, ivb: x.ivb, hb: x.hb,
    // too few swings or balls in play to mean anything: leave the cell blank
    whiff: x.swings >= 10 ? x.whiff : null, ev: x.bip >= 5 ? x.ev : '—', hard: x.bip >= 5 ? x.hard : null }));
  const day = s => new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const where = [P.bySrc.milb ? 'Triple-A' : '', P.bySrc.mlb ? 'MLB' : ''].filter(Boolean).join(' and ');
  D.measured = `${P.from === P.to ? day(P.from) : day(P.from) + ' to ' + day(P.to)}, 2026: ${P.tracked.toLocaleString('en-US')} tracked pitches in ${P.games} ${where} game${P.games === 1 ? '' : 's'}.`;
  // The official ERA is newer than the one in his plan's recap line; keep the page in step with the table.
  if (id === 'chandler') D.where = D.where.map(w => w.replace('4.62 ERA', P.lines[0].era + ' ERA'));
  const html = head.replace(/__NAME__/g, D.name).replace('</style>', EXTRA_CSS + '</style>') +
    '<script id="data" type="application/json">' + JSON.stringify(D).replace(/</g, '\\u003c') + '</script>\n<script>' + SCRIPT + '</script>\n</body></html>\n';
  const out = path.join(ROOT, 'docs', id);
  fs.mkdirSync(out, { recursive: true });
  for (let i = 0; ; i++) { try { fs.writeFileSync(path.join(out, 'snapshot-2026.html'), html); break; } catch (e) { if (i > 5) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400); } }   // a preview or sync tool can hold the file for a moment
  console.log(`${id}: where ${D.where.length} bands ${D.bands.length} goals ${D.goals.length} open ${D.open.length} mix ${Object.keys(D.mix).length}`);
}
