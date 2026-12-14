import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {example} from '../src/study-example.mjs';
import {investigate,tick,expire,crossvet,proposal,deliver,rollback} from '../src/operations.mjs';
import {artifact,monitor,rankPassages,fanout,googlebot,attribution,experiment} from '../src/signals.mjs';
import {capture,searchWindow,analyticsWindow,ingest} from '../src/sync.mjs';
import {comparePanel,schedule} from '../src/pilot.mjs';
import {openSearch,drafts,observe} from '../src/transports.mjs';

const [command='demo',input,...flags]=process.argv.slice(2);
const env=process.env;
function bytes(path){
  const stat=statSync(path);
  assert(stat.isFile() && stat.size<=8*1024*1024);
  return readFileSync(path);
}
async function run(){
  const live=['search','analytics','capture','observe','schedule-capture','review','index','deliver'].includes(command);
  const apply=['index','deliver'].includes(command);
  const required=apply?['--live','--apply']:live?['--live']:[];
  if(command==='expire' && flags[0]==='--apply') required.push('--apply');
  if(JSON.stringify(flags)!==JSON.stringify(required)) throw Error('flags');
  const x=command==='demo'?example():JSON.parse(bytes(input));
  const now=new Date().toISOString();
  switch(command){
    case 'demo': return investigate(x).summary;
    case 'brief': return investigate(x);
    case 'search': return searchWindow(x.plan,x.devices,env.GOOGLE_ACCESS_TOKEN);
    case 'analytics': return analyticsWindow(x,env.GOOGLE_ACCESS_TOKEN);
    case 'capture': return capture(x,env.SERPAPI_KEY);
    case 'artifact': return artifact(bytes(x.path),x.manifest,now);
    case 'monitor': return monitor(x.panel,x.captures);
    case 'rank': return rankPassages(x.query,x.passages);
    case 'fanout': return fanout(x.expected,x.proposed);
    case 'crawler': return googlebot(x.ip,bytes(x.path),x.sha256,now);
    case 'index': return ingest(x,openSearch(env.OPENSEARCH_URL,env.OPENSEARCH_TOKEN));
    case 'attribute': return attribution(x.touches,x.leads,x.windowDays);
    case 'experiment': return experiment(x.roster,x.results);
    case 'panel': return comparePanel(x.bundle,x.competitor,x.slots);
    case 'schedule':
    case 'schedule-capture':
      assert(command==='schedule-capture'?!!x.context:!x.context);
      return schedule({dir:env.SERP_ALERT_DIR,name:x.monitor,minutes:x.intervalMinutes,runs:x.runs,
        load:()=>JSON.parse(bytes(x.path)),context:x.context,key:env.SERPAPI_KEY,maxCaptures:x.maxCaptures});
    case 'tick': return tick(env.SERP_ALERT_DIR,x.monitor,now,x.intervalMinutes,investigate(x.bundle));
    case 'expire': return expire(env.SERP_ALERT_DIR,now,x.days,!flags.includes('--apply'));
    case 'review': return crossvet(investigate(x.bundle),x.models);
    case 'proposal': return {key:proposal(x.target,x.previous,x.copy,x.evidence)};
    case 'deliver': return deliver(x.change,x.approval,now,drafts(env.CMS_URL,env.CMS_TOKEN));
    case 'observe': return observe(x.receipt,x.stage,env.CMS_URL,env.CMS_TOKEN);
    case 'rollback': return rollback(x.receipt,x.checks);
    default: throw Error('command');
  }
}
try {
  const result=await run();
  console.log(typeof result==='string'?result:JSON.stringify(result,null,2));
} catch(error) {
  const reason=error.message==='flags'?'Check explicit --live and --apply flags':
    error.code==='ENOENT'?'File or executable missing':
    error.message.match(/^(Provider request failed: \d+|Remote operation failed \(\d+\))$/)?.[0] ??
    'Check command, configuration and evidence. Reconcile any remote write before retrying';
  console.error('Operation held. '+reason+'. See docs/operations.md.');
  process.exitCode=1;
}
