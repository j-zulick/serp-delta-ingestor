import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {readFileSync,writeFileSync,mkdirSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {digest} from './rollout-review.mjs';
import {timestamp} from './feed.mjs';
import {investigate,tick} from './operations.mjs';
import {capture} from './sync.mjs';
import {monitor,fanout} from './signals.mjs';

// Use the existing validated AI capture panel. The operator supplies the expected schedule.
export function comparePanel(bundle,competitor,slots){
  const report=investigate(bundle);
  const {data,plan}=bundle;
  const scope=digest(JSON.stringify([data.query,data.device,plan.country,'google-ai-overview']));
  const records=data.captures.map(c=>({scope,at:c.timestamp,coverage:c.state==='unknown'?'unknown':'complete',
      evidence:c.reference?digest(c.reference.trim()):null,links:c.links}));
  const counts=monitor({scope,slots,competitor},records);
  const questions=origin=>data.questions.filter(q=>q.origin===origin).map(q=>q.question);
  const overlap=fanout(questions('provider_trace'),questions('generated'));
  return {study:report.bundle,scope,counts,overlap};
}

// A bounded foreground schedule. No registration, background jobs or automatic retries.
export async function schedule({dir,name,minutes,runs,load,context,key,maxCaptures=0},
  {clock=()=>new Date().toISOString(),wait=sleep,send=fetch}={}) {
  assert(Number.isInteger(minutes) && minutes>=1 && minutes<=1440);
  assert(Number.isInteger(runs) && runs>=1 && runs<=31);
  assert(typeof name==='string' && /^[a-z0-9_-]{1,64}$/i.test(name));
  if(context) assert(Number.isSafeInteger(maxCaptures) && runs<=maxCaptures && key);
  mkdirSync(dir,{mode:0o700,recursive:true});
  const stat=lstatSync(dir);
  assert(stat.isDirectory() && !(stat.mode&0o077));
  const receipts=[];
  for(let n=0;n<runs;n++) {
    if(n) await wait(minutes*60000);
    const at=timestamp(clock());
    const input=await load();
    const brief=investigate(input);
    const slot=Math.floor(Date.parse(at)/(minutes*60000));
    const base=join(dir,digest(JSON.stringify([name,slot])));
    let status='disabled';
    if(context){
      assert(input.plan.kind==='observed' || send!==fetch,'Do not spend live quota on fixtures');
      assert(context.query===input.data.query && context.device===input.data.device && context.market===input.plan.country);
      const claim=JSON.stringify({name,slot,minutes,context:digest(JSON.stringify(context)),study:brief.bundle});
      try{
        writeFileSync(base+'.claim',claim,{flag:'wx',mode:0o600});
        const snapshot=await capture(context,key,send);
        assert(Math.abs(Date.parse(at)-Date.parse(snapshot.observed_at))<=300000,'Capture outside five-minute collection window');
        status=snapshot.coverage;
        writeFileSync(base+'.snapshot',JSON.stringify({snapshot,checksum:digest(JSON.stringify(snapshot))}),{flag:'wx',mode:0o600});
      } catch(e){
        if(e.code!=='EEXIST') throw e;
        assert(lstatSync(base+'.claim').isFile() && readFileSync(base+'.claim','utf8')===claim);
        assert(lstatSync(base+'.snapshot').isFile(),'Reconcile the interrupted capture before retrying');
        const saved=JSON.parse(readFileSync(base+'.snapshot','utf8'));
        assert(saved.checksum===digest(JSON.stringify(saved.snapshot)));
        status='already_recorded';
      }
    }
    receipts.push({at,status,alert:tick(dir,name,at,minutes,brief)});
  }
  return receipts;
}
