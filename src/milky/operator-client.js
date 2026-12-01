// Read-only tools must not open/write the bridge's message index from another process.
import fs from 'node:fs';
import path from 'node:path';
import { MilkyClient, safeInteger } from './index.js';
export function readMilkyConfig(root) {
  const cfg=JSON.parse(fs.readFileSync(path.join(root,'config.json'),'utf8').replace(/^\uFEFF/,''));
  if (!cfg?.milky || (typeof cfg.milky !== 'object' || Array.isArray(cfg.milky))) throw new Error('Configure milky in config.json first');
  return cfg;
}
export async function verifiedMilkyClient(root, cfg=readMilkyConfig(root), {allowUnbound=false}={}) {
  if (!cfg?.milky || (typeof cfg.milky !== 'object' || Array.isArray(cfg.milky))) throw new Error('Configure milky in config.json first');
  const api=new MilkyClient(cfg);
  const expected=cfg.milky.expectedSelfId == null ? null : safeInteger(cfg.milky.expectedSelfId,'expectedSelfId');
  const marker=path.join(root,'state','milky-account.json');
  let bound=null;
  try { const m=JSON.parse(fs.readFileSync(marker,'utf8')); if(m.version!==1) throw new Error('Unknown account marker'); bound=safeInteger(m.selfId,'bound account'); }
  catch(e) { if(e.code!=='ENOENT') throw e; }
  if(expected!==null && bound!==null && expected!==bound) throw new Error('Configured account differs from bridge state');
  if (expected===null && bound===null && !allowUnbound) throw new Error('Set milky.expectedSelfId or initialize bridge state before querying');
  const login=await api.getLoginInfo();
  if((expected??bound)!==null && login.uin!==(expected??bound)) throw new Error('Milky account mismatch');
  return {api,login};
}
export function historyView(result,groupId) {
  if(!Array.isArray(result?.messages)) throw new Error('Invalid Milky history');
  return {messages:result.messages.map(m=>{
    if(m.message_scene!=='group'||safeInteger(m.peer_id,'peer_id')!==groupId) throw new Error('Milky history scope mismatch');
    return {message_scene:'group',peer_id:groupId,message_seq:safeInteger(m.message_seq,'message_seq',0),sender_id:safeInteger(m.sender_id,'sender_id'),time:m.time,segments:(m.segments??[]).map(s=>s.type==='text'?{type:'text',data:{text:String(s.data?.text??'')}}:{type:s.type})};
  }),next_message_seq:result.next_message_seq==null?null:safeInteger(result.next_message_seq,'next_message_seq',0)};
}
