import { tableLabel } from '../model/labels'
import { seatLabel } from '../model/presets'
import { ownsItem, timeline } from '../model/programme'
import { FIXTURE_BY_KIND } from '../model/catalog'
import type { Layout, Programme, ProgrammeItem, WeddingData } from '../model/types'

/** Data embedded in a day-of sheet. Kept small and free of anything not needed on the day. */
export interface SheetData {
  title: string
  subtitle: string
  generatedAt: string
  personName?: string
  events: {
    name: string
    date?: string
    items: { start: number; end: number; title: string; who: string; where: string; av: string; notes: string; mine: boolean }[]
  }[]
  guests?: { n: string; h?: string; d?: string; seats: string[] }[]
  maps?: { name: string; img: string }[]
}

export function locationName(item: ProgrammeItem, layout?: Layout): string {
  const f = item.locationFixtureId ? layout?.fixtures.find((x) => x.id === item.locationFixtureId) : undefined
  const parts = [f ? f.label || FIXTURE_BY_KIND[f.kind]?.label : '', f?.offPlan ? `(${f.offPlan})` : '', item.locationText ?? ''].filter(Boolean)
  return parts.join(' ')
}

export function avText(item: ProgrammeItem): string {
  const a = item.av
  return [a.music && `Music: ${a.music}`, a.video && `Video: ${a.video}`, a.lights && `Lights: ${a.lights}`, a.mic && `Mic: ${a.mic}`, a.other].filter(Boolean).join(' · ')
}

export interface SheetOptions {
  /** normalised person key to highlight (omit for the full run sheet) */
  personKey?: string
  personName?: string
  /** receptionist edition: include guest lookup */
  guestLookup?: boolean
  includeDietary?: boolean
  /** Show only the person's own items (otherwise all items, theirs highlighted). */
  onlyMine?: boolean
  maps?: { name: string; img: string }[]
}

export function sheetData(data: WeddingData, o: SheetOptions): SheetData {
  const events = data.programmes.map((p: Programme) => {
    const layout = data.layouts.find((l) => l.id === p.layoutId)
    const items = timeline(p)
      .map((it) => ({
        start: it.start,
        end: it.end,
        title: it.title,
        who: it.owners.join(', '),
        where: locationName(it, layout),
        av: avText(it),
        notes: it.notes,
        mine: o.personKey ? ownsItem(it, o.personKey) : false,
      }))
      .filter((it) => !o.onlyMine || it.mine)
    return { name: p.name, date: p.date, items }
  })
  let guests: SheetData['guests']
  if (o.guestLookup) {
    guests = data.guests
      .filter((g) => g.rsvp !== 'declined')
      .map((g) => ({
        n: g.name,
        h: g.householdLabel || undefined,
        d: o.includeDietary ? [g.dietary, g.allergies && `allergy: ${g.allergies}`, g.child && 'child', g.highChair && 'high chair', g.wheelchair && 'wheelchair'].filter(Boolean).join(', ') || undefined : undefined,
        seats: data.layouts
          .map((l) => {
            const a = l.assignments[g.id]
            const t = a && l.tables.find((x) => x.id === a.tableId)
            if (!t) return ''
            return `${l.name}: ${tableLabel(t)}${a.seat != null ? (t.shape === 'row' ? ` seat ${seatLabel(t, a.seat)}` : `, seat ${a.seat + 1}`) : ''}`
          })
          .filter(Boolean),
      }))
      .sort((a, b) => a.n.localeCompare(b.n))
  }
  return {
    title: data.name,
    subtitle: o.guestLookup ? 'Reception desk' : o.personName ? `Run sheet for ${o.personName}` : 'Full run sheet',
    generatedAt: new Date().toISOString(),
    personName: o.personName,
    events,
    guests,
    maps: o.maps,
  }
}

/**
 * A single self-contained HTML file: opens offline on any phone, shows now/next live on the day,
 * highlights the person's own segments, and (receptionist edition) has a guest search.
 * Printing it gives a clean PDF.
 */
export function buildSheetHtml(d: SheetData): string {
  const json = JSON.stringify(d).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(d.title)} — ${esc(d.subtitle)}</title>
<style>
:root{--ink:#2b241c;--muted:#7a6c58;--line:#e4dccf;--accent:#a2456b;--mine:#fdeef3;--now:#e8f5e9}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI","Noto Sans","PingFang SC","Microsoft YaHei",sans-serif;color:var(--ink);background:#f6f2ec;font-size:16px}
header{background:#fff;border-bottom:1px solid var(--line);padding:14px 16px;position:sticky;top:0;z-index:2}
h1{font-size:20px;margin:0}header p{margin:2px 0 0;color:var(--muted);font-size:14px}
main{padding:12px 12px 40px;max-width:760px;margin:0 auto}
.live{display:none;background:var(--ink);color:#fff;border-radius:12px;padding:12px 14px;margin:8px 0 14px}
.live b{color:#ffd54f}.live div{margin:2px 0}
h2{font-size:17px;margin:22px 4px 8px}
.item{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0;display:grid;grid-template-columns:62px 1fr;gap:2px 10px}
.item .t{font-weight:700;font-variant-numeric:tabular-nums}.item .t small{display:block;font-weight:400;color:var(--muted)}
.item .ti{font-weight:600}.item .m{color:var(--muted);font-size:14px;grid-column:2}
.item.mine{background:var(--mine);border-color:var(--accent);border-width:2px}.item.mine .ti::before{content:"★ ";color:var(--accent)}
.item.now{outline:3px solid #2e7d32}.item.past{opacity:.55}
.tag{display:inline-block;font-size:12px;background:var(--accent);color:#fff;border-radius:6px;padding:0 6px;margin-left:6px;vertical-align:1px}
.search{position:sticky;top:64px;z-index:1;background:#f6f2ec;padding:6px 0 8px}
.search input{width:100%;font:inherit;font-size:18px;padding:12px 14px;border:2px solid var(--accent);border-radius:12px}
.g{background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:6px 0}
.g b{font-size:17px}.g .s{color:var(--accent);font-weight:600;margin-top:2px}.g .h,.g .d{color:var(--muted);font-size:14px}
.tabs{display:flex;gap:6px;margin:6px 0}.tabs button{font:inherit;flex:1;padding:10px;border:1px solid var(--line);border-radius:10px;background:#fff}
.tabs button.on{background:var(--accent);color:#fff;border-color:var(--accent)}
.map img{max-width:100%;border:1px solid var(--line);border-radius:10px;background:#fff}
.empty{color:var(--muted);text-align:center;padding:20px}
.yours{background:var(--mine);border:2px solid var(--accent);border-radius:12px;padding:4px 12px 10px;margin:4px 0 8px}.yours h2{margin:8px 0 4px;color:var(--accent)}.yr{padding:3px 0}
footer{color:var(--muted);font-size:12px;text-align:center;margin-top:24px}
@media print{header,.search{position:static}.live,.tabs,.search{display:none!important}body{background:#fff}.item{break-inside:avoid}.panel{display:block!important}}
</style></head><body>
<header><h1>${esc(d.title)}</h1><p>${esc(d.subtitle)}</p></header>
<main>
<div class="live" id="live"></div>
<div class="tabs" id="tabs"></div>
<div id="panels"></div>
<footer id="foot"></footer>
</main>
<script type="application/json" id="data">${json}</script>
<script>
(function(){
var D=JSON.parse(document.getElementById('data').textContent);
function el(t,c,h){var e=document.createElement(t);if(c)e.className=c;if(h!=null)e.textContent=h;return e}
function hm(m){m=((Math.round(m)%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
var panels=document.getElementById('panels'),tabs=document.getElementById('tabs');
var views=[];
if(D.guests){views.push(['Find a guest',guestPanel()])}
views.push(['Programme',progPanel()]);
if(D.maps&&D.maps.length){views.push(['Floor plan',mapPanel()])}
views.forEach(function(v,i){v[1].className+=' panel';v[1].style.display=i?'none':'block';panels.appendChild(v[1]);
 if(views.length>1){var b=el('button',i?'':'on',v[0]);b.onclick=function(){views.forEach(function(w,j){w[1].style.display=j===i?'block':'none';tabs.children[j].className=j===i?'on':''})};tabs.appendChild(b)}});
function progPanel(){var p=el('div','prog');
 var mine=[];D.events.forEach(function(ev){ev.items.forEach(function(it){if(it.mine)mine.push([ev,it])})});
 if(D.personName&&mine.length){var y=el('div','yours');y.appendChild(el('h2','','Your parts ('+mine.length+')'));mine.forEach(function(m){var r=el('div','yr');r.appendChild(el('b','',hm(m[1].start)+' '));r.appendChild(document.createTextNode(m[1].title+(D.events.length>1?' — '+m[0].name:'')+(m[1].where?' @ '+m[1].where:'')));y.appendChild(r)});p.appendChild(y)}
 D.events.forEach(function(ev){if(!ev.items.length)return;p.appendChild(el('h2','',ev.name+(ev.date?' · '+new Date(ev.date+'T00:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'}):'')));
  ev.items.forEach(function(it){var c=el('div','item'+(it.mine?' mine':''));it._el=c;it._ev=ev;
   var t=el('div','t',hm(it.start));t.appendChild(el('small','',(it.end-it.start)+' min'));c.appendChild(t);
   var ti=el('div','ti',it.title);if(it.mine)ti.appendChild(el('span','tag','You'));c.appendChild(ti);
   var meta=[it.who&&('Who: '+it.who),it.where&&('Where: '+it.where)].filter(Boolean).join(' · ');if(meta)c.appendChild(el('div','m',meta));
   if(it.av)c.appendChild(el('div','m','AV: '+it.av));if(it.notes)c.appendChild(el('div','m',it.notes));p.appendChild(c)})});
 if(!p.children.length)p.appendChild(el('div','empty','No programme items.'));return p}
function guestPanel(){var w=el('div','');var s=el('div','search');var i=el('input');i.type='search';i.placeholder='Type a guest\\u2019s name\\u2026';i.setAttribute('aria-label','Guest name');s.appendChild(i);w.appendChild(s);
 var list=el('div','');w.appendChild(list);
 function norm(x){return (x||'').normalize('NFKC').toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu,' ').trim()}
 function render(){var q=norm(i.value);list.innerHTML='';var n=0;
  D.guests.forEach(function(g){if(q&&norm(g.n+' '+(g.h||'')).indexOf(q)<0)return;if(++n>80)return;var c=el('div','g');c.appendChild(el('b','',g.n));
   if(g.seats.length)g.seats.forEach(function(x){c.appendChild(el('div','s',x))});else c.appendChild(el('div','d','No seat assigned'));
   if(g.h)c.appendChild(el('div','h',g.h));if(g.d)c.appendChild(el('div','d',g.d));list.appendChild(c)});
  if(!n)list.appendChild(el('div','empty',q?'No guest matches \\u201c'+i.value+'\\u201d':'No guests'));
  if(n>80)list.appendChild(el('div','empty',(n-80)+' more \\u2014 keep typing'))}
 i.oninput=render;render();return w}
function mapPanel(){var w=el('div','map');D.maps.forEach(function(m){w.appendChild(el('h2','',m.name));var im=el('img');im.src=m.img;im.alt='Floor plan: '+m.name;w.appendChild(im)});return w}
function tick(){var live=document.getElementById('live');var lines=[];var now=new Date();
 D.events.forEach(function(ev){if(!ev.date)return;var day=new Date(ev.date+'T00:00');var m=(now-day)/60000;var cur=null,next=null;
  ev.items.forEach(function(it){var e=it._el;if(!e)return;e.classList.toggle('now',m>=it.start&&m<it.end);e.classList.toggle('past',m>=it.end);
   if(m>=it.start&&m<it.end)cur=it;else if(it.start>m&&!next)next=it});
  if(cur)lines.push('<div><b>NOW</b> '+hm(cur.start)+' '+esc(cur.title)+(cur.mine?' \\u2605':'')+'</div>');
  if(next&&(cur||next.start-m<180))lines.push('<div><b>NEXT</b> '+hm(next.start)+' '+esc(next.title)+(next.mine?' \\u2605':'')+' <span style="opacity:.7">(in '+Math.max(0,Math.round(next.start-m))+' min)</span></div>')});
 live.innerHTML=lines.join('');live.style.display=lines.length?'block':'none'}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
tick();setInterval(tick,30000);
document.getElementById('foot').textContent='Made with Seat Planner \\u00b7 '+new Date(D.generatedAt).toLocaleString()+' \\u00b7 works offline \\u2014 if plans change you\\u2019ll get a new copy';
})();
</script></body></html>`
}

export function sheetFileName(wedding: string, who: string) {
  const s = (x: string) => x.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-')
  return `${s(wedding) || 'wedding'}-${s(who) || 'run-sheet'}.html`
}
