import assert from 'node:assert/strict';
import {digest} from './rollout-review.mjs';

// Only the operator config chooses the destination. Never follow a redirect with credentials.
function client(origin,token,send) {
  const url=new URL(origin);
  assert(url.protocol==='https:' && url.origin===origin && typeof token==='string' && token.trim());
  return async (path,method='GET',data,headers={})=>{
    const ndjson=typeof data==='string';
    const res=await send(origin+path,{
      method,signal:AbortSignal.timeout(20000),redirect:'error',
      headers:{authorization:'Bearer '+token,'content-type':ndjson?'application/x-ndjson':'application/json',...headers},
      body:ndjson?data:JSON.stringify(data)
    });
    assert(res.ok,'Remote operation failed ('+res.status+')');
    const result=await res.json();
    assert(result && !result.error);
    return result;
  };
}

export function openSearch(origin,token,send=fetch) {
  const request=client(origin,token,send);
  return {
    async prepare(index,mapping) {
      const r=await request('/'+index,'PUT',mapping);
      assert(r.acknowledged===true && r.index===index);
    },
    bulk:body=>request('/_bulk','POST',body),
    async read(index,ids){return (await request('/'+index+'/_mget','POST',{ids})).docs}
  };
}

export function drafts(origin,token,send=fetch) {
  const request=client(origin,token,send);
  return {
    async authenticate(approval){
      const r=await request('/approvals/verify','POST',approval);
      return r.valid===true && r.key===approval.key && typeof r.approver==='string' && !!r.approver.trim();
    },
    async read(target){
      const r=await request('/drafts/'+target);
      assert(r.target===target && typeof r.copy==='string');
      return digest(r.copy);
    },
    async write({target,copy,key,previous}){
      const r=await request('/drafts/'+target,'PUT',{copy,key},{
        'if-match':'"'+previous+'"','idempotency-key':key
      });
      assert(r.key===key && r.target===target && r.saved===true);
    }
  };
}

// Sample the publishing gateway's current serving state, never trigger a rollback.
export async function observe(receipt,stage,origin,token,send=fetch) {
  assert(['before','restored','recheck'].includes(stage));
  const {target,key}=receipt;
  assert(typeof target==='string' && /^[a-z0-9_-]{1,64}$/i.test(target) && /^[a-f0-9]{64}$/.test(key));
  const r=await client(origin,token,send)('/serving/'+target,'GET',undefined,{'cache-control':'no-cache'});
  assert(r.target===target && r.healthy===true && typeof r.copy==='string');
  return {stage,target,key,at:new Date().toISOString(),healthy:true,digest:digest(r.copy)};
}
