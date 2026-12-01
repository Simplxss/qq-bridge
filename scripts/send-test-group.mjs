import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {readMilkyConfig} from '../src/milky/operator-client.js';
import {safeInteger} from '../src/milky/index.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try{
  const cfg=readMilkyConfig(root);const id=safeInteger(process.argv[2],'group_id');
  const message=process.argv[3]??'【桥接测试】Milky 消息发送测试';
  const port=safeInteger(cfg.consolePort??3100,'consolePort');if(port>65535)throw new Error('Invalid console port');
  const token=cfg.consoleToken||fs.readFileSync(path.join(root,'state','console-token'),'utf8').trim();
  if(!token)throw new Error('Missing console token');
  const res=await fetch(`http://127.0.0.1:${port}/api/test-send`,{method:'POST',redirect:'error',headers:{'content-type':'application/json','x-console-token':token},body:JSON.stringify({kind:'group',id,message}),signal:AbortSignal.timeout(30000)});
  const data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error??`HTTP ${res.status}`);console.log('Sent:',data.message_id??'(ID unavailable)');
}catch(e){console.error(e.message);process.exitCode=1;}
