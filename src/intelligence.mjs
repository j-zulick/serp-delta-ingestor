import {investigate,digest} from './rollout-review.mjs';
import {diagnose} from './search-diagnostics.mjs';
import {discovery} from './discovery.mjs';
import {render} from './rollout-report.mjs';

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function study(bundle,events=[],meta=null){
  const {plan,search,triage,data}=bundle;
  const diagnostics=diagnose(search,plan);
  const report=investigate({...plan,coverage:diagnostics.coverage.complete?'complete':'partial',
    observations:diagnostics.observations},triage,events);
  if(report.result!=='repair_comparison' && (diagnostics.difference===null ||
    Math.abs(report.metrics.difference-diagnostics.difference)>1e-8)) throw Error('Comparison disagreement');
  const selected=triage.cases.find(c=>c.id===plan.case_id);
  if(data.query!==selected.keyword || !search.devices.includes(data.device.toUpperCase()) ||
    data.captures.some(c=>c.url!==selected.target_url)) throw Error("Capture panel and editorial scope disagree");
  const {bulk,...evidence}=discovery(data,plan);
  const {ai,crawl,leads}=evidence;
  const ideas=diagnostics.hypotheses;
  const add=(name,status,evidence,next)=>ideas.push({name,status,evidence,next});
  const denied=crawl.after.denied_or_limited;
  add('Crawler access',denied?'investigate':'hold',denied?denied+' search requests denied or limited in the launch week.':'Coverage is insufficient to rule out access problems.',
    'Review edge policy and affected URLs. Requests cannot establish citation or indexing.');
  const ok=ai.before.present && ai.after.present && !ai.before.unknown && !ai.after.unknown;
  add('AI citation change',!ok?'hold':ai.after.shareOfPresent<ai.before.shareOfPresent?'investigate':'no_signal',
    [ai.before,ai.after].map(a=>a.cited+' linked / '+a.present+' present, '+a.readable+' readable / '+a.scheduled+' supplied').join(' → '),
    'Recheck missing answers under the same device, query and market. This panel cannot establish displacement.');
  const {before,after}=leads.organic??{};
  const ready=before?.rate!=null && after?.rate!=null;
  add('Commercial outcomes',!ready?'hold':before.qualifiedPerDay!==after.qualifiedPerDay?'investigate':'no_signal',
    ready?[before,after].map(a=>a.qualified+' qualified / '+a.sessions+' sessions ('+a.rate.toFixed(2)+'%), '+a.qualifiedPerDay.toFixed(2)+' qualified per day').join(' → '):'Need complete daily session and qualification counts.',
    'Check lead quality and conversion lag. These are changed-page outcomes only.');
  report.inputs={plan:digest(JSON.stringify(plan)),bundle:digest(JSON.stringify(bundle)),
    cases:digest(JSON.stringify(triage)),feed:meta,context:meta?'Optional external context':'No external feed supplied'};
  report.diagnostics=diagnostics;
  report.discovery=evidence;
  report.study={query:data.query,device:data.device,launch:plan.launch_date};
  return {report,bulk};
}

export function decisionPage(r){
  const intro='<section><small>Investigation · '+r.diagnostics.coverage.received+' / '+r.diagnostics.coverage.expected+
    ' Search Console rows</small><h2>What deserves a closer look?</h2><p>Two baseline weeks → one launch week. All explanations remain provisional.</p>';
  const cards=r.diagnostics.hypotheses.map(h=>'<details><summary>'+esc(h.name)+' · '+esc(h.status.replaceAll('_',' '))+'</summary><p>'+esc(h.evidence)+'</p><p>'+esc(h.next)+'</p></details>').join('');
  const questions=r.discovery.questions.map(q=>'<p><b>'+esc(q.origin)+'</b> · '+esc(q.label)+'<br>'+esc(q.question)+'</p>').join('');
  const table=['before','after'].map(k=>{
    const a=r.discovery.ai[k],l=r.discovery.leads.ai_referral?.[k];
    return '<tr><td>'+k+'</td><td>'+a.cited+' / '+a.present+'</td><td>'+a.unknown+'</td><td>'+(l?.rate==null?'—':l.qualified+' / '+l.sessions)+'</td></tr>';
  }).join('');
  const extra=intro+cards+'</section><section><small>Separate measurements</small><h2>'+esc(r.study.query)+'</h2><p>Google AI Overviews · '+esc(r.study.device)+' · referral counts cover both changed pages</p><table><tr><th>Period</th><th>Linked / present</th><th>Unknown</th><th>Qualified / AI sessions</th></tr>'+table+'</table><p>Counts cover supplied records. A dash means insufficient data.</p>'+questions+'</section>';
  return render(r).replace('<footer>',()=>extra+'<footer>');
}
