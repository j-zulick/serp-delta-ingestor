import {readFileSync} from 'node:fs';
import {exampleSearch} from './search-diagnostics.mjs';
const fixture=name=>JSON.parse(readFileSync(new URL('../fixtures/'+name+'.json',import.meta.url)));
export function example(){
  const plan={...fixture('pad-rollout'),platform:'google',product:'google-search',case_id:'google-pad-guide'};
  delete plan.observations;
  const triage=fixture('search-evidence-delta').citation_triage;
  const c=triage.cases[1];triage.cases=[c];
  c.id=plan.case_id;c.surface='google-ai-overview';
  c.timeline.change.platform='google';c.timeline.change.id='google-pad-change';c.timeline.events=[];
  const link=c.citation_evidence[1];
  c.citation_evidence=[{...link,id:'guide-observation',provider:'manual-google-capture',surface:c.surface,
    capture_ref:'https://captures.example/guide-observation'}];
  const base={kind:'fixture',url:plan.changed[0],country:plan.country};
  const data={kind:'fixture',device:'mobile',query:c.keyword,captures:[],requests:[],outcomes:[],questions:[]};
  for(const [i,origin] of ['generated','paa','provider_trace','bing_grounding'].entries()){
    data.questions.push({...base,id:'q'+i,origin,timestamp:'2026-11-19T09:00:00Z',reference:'fictional-query-'+i,
      question:['What changes the installed price?','Can I replace pads alone?','Which parts fit this model year?','When should rotors be inspected?'][i]});
  }
  for(let i=0;i<21;i++){
    const date='2026-11-'+String(i+7).padStart(2,'0'),after=i>=14;
    const timestamp=date+'T12:00:00Z';
    const state=i===20?'unknown':i%4?'present':'absent';
    data.captures.push({...base,id:'a'+i,timestamp,query:c.keyword,device:'mobile',surface:c.surface,reference:'fictional-answer-'+i,
      state,complete:state!=='unknown',links:state==='present'&&(!after||i===15)?[base.url]:[]});
    for(let j=0;j<(after?4:1);j++) data.requests.push({...base,request_id:i+'-'+j,timestamp,layer:'edge',
      agent:['OAI-SearchBot','GPTBot','ChatGPT-User','OAI-SearchBot'][j],verified:j!==3,verification:'edge_verified',method:'GET',mime:'text/html',status:after&&j===0?403:200});
    for(const url of plan.changed) for(const channel of ['organic','ai_referral']) {
      const organic=channel==='organic';
      data.outcomes.push({...base,url,date,channel,sessions:organic?(after?64:80):10,qualified:organic?(after?5:4):1});
    }
  }
  return {plan,triage,search:exampleSearch(plan),data};
}
