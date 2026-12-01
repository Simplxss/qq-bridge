import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifiedMilkyClient,readMilkyConfig} from '../src/milky/operator-client.js';
import {MilkyEventClient} from '../src/milky/index.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try {
  const cfg=readMilkyConfig(root);const {api,login}=await verifiedMilkyClient(root,cfg,{allowUnbound:true});
  console.log('Milky HTTP OK:',login.uin,login.nickname??'');
  const impl=await api.getImplInfo(); console.log('Implementation:',impl?.impl_name,impl?.impl_version);
  const events=new MilkyEventClient({...cfg,milky:{...cfg.milky,reconnect:{...cfg.milky.reconnect,enabled:false}}});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(new Error('Milky WS open timeout')),events.config.connectTimeoutMs+1000);
    function finish(e){clearTimeout(timer);events.removeAllListeners();events.stop();e?reject(e):resolve();}
    events.once('open',()=>finish());events.once('transportError',finish);events.once('close',()=>finish(new Error('Milky WS closed before open')));events.start();
  });
  console.log('Milky WebSocket handshake OK; QQ receive health remains unknown.');
} catch(e){console.error(e.message);process.exitCode=1;}
