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
  dana: 'dana', kudrna: 'kudrna', bwhite: 'white-brandon', jwhite: 'white-josh' };

const pens = fs.readFileSync(path.join(ROOT, 'www', 'pens', 'index.html'), 'utf8');
const data = JSON.parse(pens.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const shell = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8');
const head = shell.slice(0, shell.indexOf('<script id="data"'));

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
h+=sec('pitches','Pitch by pitch','Tap a pitch. <span class="chip">Where it stands</span> is what the pitch has done. <span class="chip tg">Target</span> is what the offseason is aiming for, not something measured yet.');
h+=D.bands.map(function(b,i){return '<div class="pcard'+(i===0?' open':'')+'"><button type="button" aria-expanded="'+(i===0)+'"><h3>'+e(b.name)+'</h3><i>'+(i===0?'–':'+')+'</i></button><div class="body"><div><span class="chip">Where it stands</span><p>'+e(b.why)+'</p></div><div><span class="chip tg">Target</span><p>'+e(b.band)+'</p></div></div></div>'}).join('')+'</section>';
h+=sec('goals','What we fix',e(D.goalsLabel)+'.');
h+='<div class="fixes">'+D.goals.map(function(g,i){return '<div class="fix"><div class="num">GOAL '+(i+1)+'</div><h3>'+e(g.k)+'</h3><p>'+e(g.v)+'</p></div>'}).join('')+'</div></section>';
var keys=Object.keys(D.mix),same=keys.length<2||JSON.stringify(D.mix[keys[0]])===JSON.stringify(D.mix[keys[1]]);
h+=sec('mix','Planned pitch mix','<span class="chip tg">Target</span> &nbsp;The share of each pitch in the bullpen plan. A plan, not a 2026 number.');
if(!same)h+='<div class="seg">'+keys.map(function(k,i){return '<button type="button" data-k="'+k+'" aria-pressed="'+(i===0)+'">'+e(D.paths[k]||('Path '+k))+'</button>'}).join('')+'</div>';
h+='<div class="hud mix" id="mixbox"></div><a class="go" href="../../pens/index.html#'+e(D.slug)+'">Open the bullpen plan</a></section>';
if(D.open.length)h+='<section id="open"><div class="hud need"><div class="eyebrow">Still open</div><ul>'+D.open.map(function(o){return '<li>'+e(o)+'</li>'}).join('')+'</ul></div></section>';
h+='<p class="note" style="margin-top:28px">Built from his offseason bullpen plan. No season table or movement plot on this page yet.</p>';
h+='<footer><span>No Brand Baseball Analytics</span><span>2026 snapshot · offseason plan</span></footer>';
document.getElementById('app').innerHTML=h;
function mix(k){var m=D.mix[k],max=Math.max.apply(null,Object.keys(m).map(function(p){return m[p]}));
  document.getElementById('mixbox').innerHTML=Object.keys(m).map(function(p){return '<div class="mixrow"><span>'+(NAME[p]||p)+'</span><div class="bar"><span style="width:'+(m[p]/max*100)+'%;background:'+(COL[p]||'#e8f1f6')+'"></span></div><b>'+m[p]+'%</b></div>'}).join('')}
mix(keys[0]);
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
  const html = head.replace(/__NAME__/g, D.name).replace('</style>', EXTRA_CSS + '</style>') +
    '<script id="data" type="application/json">' + JSON.stringify(D).replace(/</g, '\\u003c') + '</script>\n<script>' + SCRIPT + '</script>\n</body></html>\n';
  const out = path.join(ROOT, 'docs', id);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'snapshot-2026.html'), html);
  console.log(`${id}: where ${D.where.length} bands ${D.bands.length} goals ${D.goals.length} open ${D.open.length} mix ${Object.keys(D.mix).length}`);
}
