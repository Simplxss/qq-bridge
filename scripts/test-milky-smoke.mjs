// One offline end-to-end boundary smoke. No real QQ, DSH, external network, or credentials.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import {MilkyBridgeBackend} from '../src/milky/bridge-backend.js';
import {MessageIndex, MilkyEventClient, text} from '../src/milky/index.js';
import {LocalStickerMedia} from '../src/milky/media.js';
import {verifiedMilkyClient} from '../src/milky/operator-client.js';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'milky-smoke-'));
const stateDir=path.join(dir,'state');fs.mkdirSync(stateDir);
const calls=[];let self=123456;
const event=(type,data)=>({event_type:type,self_id:self,time:1234567890,data});
const msg=(scene,peer,seq,sender,segments)=>({message_scene:scene,peer_id:peer,message_seq:seq,sender_id:sender,time:1234567890,segments,...(scene==='group'?{group_member:{user_id:sender,nickname:'member'}}:{friend:{user_id:sender,nickname:'friend'}})});
const server=http.createServer(async(req,res)=>{
  let body='';for await(const c of req)body+=c;
  let data=null;const params=JSON.parse(body||'{}');calls.push({url:req.url,params});
  assert.equal(req.method,'POST');assert.equal(req.headers.authorization,'Bearer local-test-token');
  switch(req.url){
    case '/api/get_login_info':data={uin:self,nickname:'mock'};break;
    case '/api/send_group_message':data={message_seq:88,time:1234567890};break;
    case '/api/get_message':data={message:msg(params.message_scene,params.peer_id,params.message_seq,params.peer_id===77?99:self,text('readback'))};break;
    case '/api/get_resource_temp_url':data={url:'https://example.invalid/mock-image'};break;
    default:res.writeHead(404,{'content-type':'application/json'});res.end(JSON.stringify({status:'failed',retcode:-404}));return;
  }
  res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({status:'ok',retcode:0,data}));
});
class FakeSocket extends EventTarget {
  static current;
  constructor(url){super();this.url=new URL(url);this.readyState=0;FakeSocket.current=this;queueMicrotask(()=>{if(this.readyState!==0)return;this.readyState=1;this.dispatchEvent(new Event('open'));});}
  close(){this.readyState=3;}
  deliver(value){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(value)}));}
}
let backend;
const timeout=p=>Promise.race([p,new Promise((_,rej)=>{const t=setTimeout(()=>rej(new Error('Smoke timed out')),5000);t.unref();})]);
try {
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const cfg={milky:{baseUrl:'http://127.0.0.1:'+server.address().port,accessToken:'local-test-token',expectedSelfId:self,reconnect:{enabled:false}}};
 // Force local options, regardless of the deployment environment.
 const old={MILKY_BASE_URL:process.env.MILKY_BASE_URL,MILKY_ACCESS_TOKEN:process.env.MILKY_ACCESS_TOKEN};
 delete process.env.MILKY_BASE_URL;delete process.env.MILKY_ACCESS_TOKEN;
 try{
  backend=new MilkyBridgeBackend(cfg,{stateDir});backend.events.WebSocketImpl=FakeSocket;
  await backend.init();assert.equal(backend.selfId,self);
  const open=once(backend,'open');backend.start();await timeout(open);
  assert.equal(FakeSocket.current.url.pathname,'/event');assert.equal(FakeSocket.current.url.searchParams.get('access_token'),'local-test-token');
  const received=[];backend.on('messageEvent',m=>received.push(m));
  const e=event('message_receive',msg('group',77,1,99,[...text('hello'),{type:'image',data:{resource_id:'opaque',temp_url:'',sub_type:'normal'}}]));
  FakeSocket.current.deliver(e);FakeSocket.current.deliver(e);assert.equal(received.length,1);const m=received[0];assert.equal(m.message[1].data.resource_id,'opaque');
  assert.equal(await backend.getMessage(m.message_id,'group',78),null);
  assert.equal((await backend.getMessage(m.message_id,'group',77)).message[0].data.text,'readback');
  const before=calls.filter(c=>c.url==='/api/send_group_message').length;
  await assert.rejects(backend.send('group',77,text('blocked'),{beforeSend:()=>{throw new Error('permission changed');}}),/permission changed/);
  assert.equal(calls.filter(c=>c.url==='/api/send_group_message').length,before);
  await assert.rejects(backend.send('group',78,[{type:'reply',data:{id:m.message_id}}]),/Reply target/);
  const sent=await backend.send('group',77,[{type:'reply',data:{id:m.message_id}},...text('[literal segment text]')]);
  assert.ok(Number.isSafeInteger(sent.message_id));assert.deepEqual(calls.findLast(c=>c.url==='/api/send_group_message').params.message,[{type:'reply',data:{message_seq:1}},{type:'text',data:{text:'[literal segment text]'}}]);
  FakeSocket.current.deliver(event('message_recall',{message_scene:'group',peer_id:77,message_seq:1,sender_id:99,operator_id:99}));
  assert.equal(await backend.getMessage(m.message_id,'group',77),null);
  assert.equal(await backend.getResourceTempUrl('opaque'),'https://example.invalid/mock-image');
  // Scoped sticker content cannot be read from another conversation.
  const store=new LocalStickerMedia(path.join(stateDir,'stickers'));const sticker=store.put(Buffer.from('bytes'),'group:77',64);
  assert.deepEqual(store.read(sticker.url,'group:77',64),Buffer.from('bytes'));assert.throws(()=>store.read(sticker.url,'group:78',64));
  // A read-only client must verify the same account; another account permanently disables backend.
  assert.equal((await verifiedMilkyClient(dir,cfg)).login.uin,self);
  self=654321;await assert.rejects(backend.send('group',77,text('wrong account')),/account changed/);assert.equal(backend.ready,false);assert.equal(backend.identityRejected,true);
  self=123456;await assert.rejects(backend.send('group',77,text('must restart')),/not verified/);
  backend.close();backend=null;
  const index=new MessageIndex({file:path.join(stateDir,'milky-message-index.json')});
  try{assert.equal(index.resolve(m.message_id,{selfId:self,scene:'group',peerId:77}),null);assert.equal(index.resolve(sent.message_id,{selfId:self,scene:'group',peerId:77}).messageSeq,88);}finally{index.close();}
 } finally {for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
 console.log('Milky smoke passed: native HTTP, event conversion, scoped IDs, recall persistence, permission recheck, local media and account rejection.');
}finally{backend?.close();server.close();fs.rmSync(dir,{recursive:true,force:true});}
