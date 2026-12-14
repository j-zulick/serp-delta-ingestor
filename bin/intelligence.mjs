import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {study,decisionPage} from '../src/intelligence.mjs';
import {mapping,query} from '../src/discovery.mjs';
import {example} from '../src/study-example.mjs';
import {loadSnapshot} from './investigate.mjs';
const [source,out='output/intelligence',file,pin]=process.argv.slice(2);
if(!source)throw Error('Provide demo or a private study JSON path');
const bundle=source==='demo'?example():JSON.parse(readFileSync(source));
const {rows,meta}=file?loadSnapshot(file,pin):{rows:[],meta:null};
const {report,bulk}=study(bundle,rows,meta);
mkdirSync(out,{recursive:true,mode:0o700});
for(const [name,value] of Object.entries({'decision.html':decisionPage(report),'decision.json':report,'mapping.json':mapping,'query.json':query,'bulk.ndjson':bulk,...(source==='demo'?{'example.json':bundle}:{})}))
  writeFileSync(join(out,name),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{mode:0o600});
console.log(report.kind,report.result,report.metrics.difference,report.diagnostics.coverage.received,join(out,'decision.html'));
