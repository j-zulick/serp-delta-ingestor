import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from '../src/study-example.mjs';
import {digest} from '../src/rollout-review.mjs';
import {investigate,rollback,reviewArgs,tick} from '../src/operations.mjs';
import {monitor,attribution,googlebot} from '../src/signals.mjs';
import {analyticsWindow} from '../src/sync.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const date=n=>'2026-11-'+n+'T00:00:00Z';
const at=date(10),now=date(11);
test('Reject observations with no delivery identifier',()=>{
 const r={previous:digest('old'),next:digest('new'),at};
 const checks=['before','restored','recheck'].map((stage,i)=>({stage,at:date(12+i),digest:i?r.previous:r.next,healthy:true}));
 assert.throws(()=>rollback(r,checks));
});
test('Invalid GA4 property cannot change the request path',async()=>{
 let called=false;
 await assert.rejects(analyticsWindow({property:['123'],startDate:'2026-11-11',endDate:'2026-11-12'},'fake',async()=>{called=true;throw Error()}));
 assert(!called);
});
test('No duplicate consent keys assigned by input order',()=>{
 const person={key:'buyer',consent:true,at};
 const leads=['a','b'].map(id=>({...person,at:now,id}));
 assert.equal(attribution([{...person,campaign:'organic'}],leads).held,2);
});
test('A missing set of complete links never confirms absence',()=>{
 const panel={scope:'abc',slots:[at],competitor:'https://site.example/guide'};
 assert.throws(()=>monitor(panel,[{scope:'abc',at,coverage:'complete',links:[]}]));
});
test('Duplicate captures cannot fill a missing independent observation',()=>{
 const panel={scope:'abc',slots:[at,now],competitor:'https://site.example/guide'};
 assert.throws(()=>monitor(panel,[at,now].map(at=>({scope:'abc',at,coverage:'complete',links:[],evidence:digest('same')}))));
});
test('Require official Googlebot source shape with exactly one family per row',()=>{
 const feed=JSON.stringify({creationTime:at,prefixes:[{ipv4Prefix:'192.0.2.0/24',ipv6Prefix:'2001:db8::/32'}]});
 assert.throws(()=>googlebot('192.0.2.1',feed,digest(feed),now));
});
test('Reject a modified Crossvet brief or vendor alias collision',()=>{
 const brief=investigate(example());
 assert.throws(()=>reviewArgs({...brief,summary:'modified'},['a:m','b:m']));
 assert.throws(()=>reviewArgs(brief,['a:m','A:n']));
});
test('Updated evidence with an unchanged summary must not look like a retry',t=>{
 const dir=mkdtempSync(join(tmpdir(),'alerts-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const b=investigate(example());
 tick(dir,'test',at,60,b);
 assert.throws(()=>tick(dir,'test',at,60,{...b,bundle:digest('different')}));
});
test('Incomplete search panel must not produce a numeric executive estimate',()=>{
 const bundle=example();bundle.search.rows.pop();
 const b=investigate(bundle);
 assert.match(b.summary,/repair comparison/);
 assert.match(b.summary,/per page: unknown/);
});

test('Withheld conclusions are visible in the operator brief',()=>{
 const b=example();
 b.plan.coverage='partial';
 const result=investigate(b);
 assert.match(result.summary,/repair comparison/);
 assert.match(result.summary,/per page: unknown/);
});
