import assert from 'node:assert/strict';
import {BlockList,isIP} from 'node:net';
import {crc32} from 'node:zlib';
import {digest} from './rollout-review.mjs';
import {timestamp} from './feed.mjs';

const time=s=>Date.parse(timestamp(s));
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const name=s=>typeof s==='string' && /^[a-z0-9_-]{1,64}$/i.test(s);
const url=s=>{
  const u=new URL(s);
  assert(u.protocol==='https:' && u.href===s && !u.username && !u.password && !/[?#]/.test(s));
  return u;
};

// Import bytes as inert evidence. Never render HTML or infer citations from a screenshot.
export function artifact(bytes,manifest,now) {
  const {type,sha256,at,expires,source}=manifest;
  assert(Buffer.isBuffer(bytes) && bytes.length>0 && bytes.length<=8*1024*1024);
  assert(time(at)<=time(now) && time(now)<time(expires) && digest(bytes)===sha256);
  if(type==='html') {
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    assert(/<html[\s>]/i.test(text) && /<\/html>/i.test(text));
  } else {
    assert(type==='png' && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a');
    let i=8, image=false,end=false;
    while(i<bytes.length){
      const n=bytes.readUInt32BE(i),k=bytes.toString('ascii',i+4,i+8);
      assert(!end && i+n+12<=bytes.length && crc32(bytes.subarray(i+4,i+8+n))===bytes.readUInt32BE(i+8+n));
      if(i===8) assert(k==='IHDR' && n===13 && bytes.readUInt32BE(i+8)>0 && bytes.readUInt32BE(i+12)>0);
      if(k==='IDAT' && n) image=true;
      if(k==='IEND') {assert(n===0);end=true}
      i+=12+n;
    }
    assert(end && image);
  }
  return {type,sha256,at,expires,site:url(source).hostname,review:'manual'};
}

export function monitor({scope,slots,competitor},captures) {
  assert(slots.length && unique(slots.map(time)) && name(scope));
  url(competitor);
  const byTime=new Map(),used=new Set();
  for(const row of captures) {
    assert(row.scope===scope && slots.includes(row.at) && !byTime.has(row.at));
    byTime.set(row.at,row);
  }
  let hits=0,readable=0;
  for(const at of slots) {
    const row=byTime.get(at);
    if(row?.coverage!=='complete') continue;
    assert(Array.isArray(row.links) && /^[a-f0-9]{64}$/.test(row.evidence));
    assert(!used.has(row.evidence),'Reused answer evidence');
    used.add(row.evidence);
    row.links.forEach(url);
    readable++;
    if(row.links.includes(competitor)) hits++;
  }
  return {hits,readable,unknown:slots.length-readable,share:readable?hits/readable:null};
}

export function rankPassages(query,passages) {
  const {model,vector:q}=query;
  const norm=a=>{
    assert(Array.isArray(a) && a.length>0 && a.length<=8192 && a.every(Number.isFinite));
    const n=Math.hypot(...a);
    assert(n>0 && Number.isFinite(n));
    return a.map(v=>v/n);
  };
  const a=norm(q);
  assert(name(model) && unique(passages.map(p=>p.id)));
  return passages.map(p=>{
    assert(name(p.id) && p.model===model && p.vector.length===q.length && p.sha256===digest(p.text));
    const score=norm(p.vector).reduce((s,b,i)=>s+b*a[i],0);
    return {id:p.id,score,entailment:'unverified'};
  }).sort((a,b)=>b.score-a.score);
}

export function fanout(expected,proposed) {
  const set=a=>new Set(a.map(s=>{assert(typeof s==='string' && s.trim());return s.trim().toLowerCase()}));
  const gold=set(expected),guess=set(proposed);
  const matches=[...guess].filter(q=>gold.has(q)).length;
  return {matches,expected:gold.size,proposed:guess.size,precision:guess.size?matches/guess.size:null,recall:gold.size?matches/gold.size:null};
}

export function googlebot(ip,feed,pin,now) {
  const family=isIP(ip);
  assert(family && !ip.includes('%') && digest(feed)===pin);
  const {creationTime,prefixes}=JSON.parse(feed);
  // Google's feed uses fractional seconds without a trailing UTC marker.
  const created=creationTime.replace(/(\.\d{3})\d{1,6}(Z?)$/, '$1$2');
  const age=time(now)-time(created.endsWith('Z') ? created : created+'Z');
  if(age<0 || age>7*86400000) return 'unknown';
  const ranges=new BlockList();
  assert(prefixes.length);
  for(const p of prefixes) {
    assert(Object.hasOwn(p,'ipv4Prefix')!==Object.hasOwn(p,'ipv6Prefix'));
    const [addr,bits,...rest]=(p.ipv4Prefix??p.ipv6Prefix).split('/');
    const v=isIP(addr);
    assert(!rest.length && v && /^[1-9]\d*$/.test(bits) && (v===4?!!p.ipv4Prefix:!!p.ipv6Prefix));
    ranges.addSubnet(addr,+bits,'ipv'+v);
  }
  return ranges.check(ip,'ipv'+family)?'verified_ip_range':'unverified';
}

// Exact first-party campaign join. Missing and ambiguous records never receive credit.
export function attribution(touches,leads,windowDays=30) {
  assert(Number.isSafeInteger(windowDays) && windowDays>0 && unique(leads.map(l=>l.id)));
  const seen=new Set(),credits=new Map();
  const ambiguous=new Set(leads.filter(l=>{if(seen.has(l.key))return true;seen.add(l.key);return false}).map(l=>l.key));
  let held=0;
  for(const l of leads) {
    assert(name(l.id) && name(l.key));
    const at=time(l.at);
    const eligible=touches.filter(t=>t.key===l.key && t.consent===true && time(t.at)<=at && at-time(t.at)<=windowDays*86400000);
    if(l.consent!==true || eligible.length!==1 || ambiguous.has(l.key)){held++;continue}
    const campaign=eligible[0].campaign;
    assert(name(campaign));
    credits.set(campaign,(credits.get(campaign)??0)+1);
  }
  return {credits:Object.fromEntries(credits),held,total:leads.length};
}

// Matched randomization within each pair. Exact two-sided sign test, ties excluded.
export function experiment(roster,results) {
  assert(roster.length && roster.length<=500 && unique(roster.flat()) && unique(results.map(x=>x.id)));
  assert(roster.every(p=>p.length===2 && p.every(name)));
  const vals=new Map(results.map(x=>[x.id,x.converted]));
  assert(results.every(x=>roster.flat().includes(x.id) && typeof x.converted==='boolean'));
  if(vals.size!==2*roster.length) return {status:'hold',missing:2*roster.length-vals.size};
  const delta=roster.map(([a,b])=>Number(vals.get(a))-Number(vals.get(b)));
  const wins=delta.filter(d=>d>0).length,n=delta.filter(Boolean).length;
  let mass=2**-n,tail=mass;
  for(let i=1;i<=Math.min(wins,n-wins);i++){mass*=(n-i+1)/i;tail+=mass}
  return {status:'descriptive',pairs:roster.length,discordant:n,lift:(2*wins-n)/roster.length,p:Math.min(1,2*tail)};
}
