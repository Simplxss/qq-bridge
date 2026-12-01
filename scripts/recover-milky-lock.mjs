// Operator-only recovery. Stop all bridge processes and disable restart supervisors first.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dir=path.join(root,'state');
try{
  if(!process.argv.includes('--confirm-stopped'))throw new Error('Stop all bridge processes and disable automatic restart, then run with --confirm-stopped');
  const files=['bridge.lock','milky-message-index.json.lock'].map(x=>path.join(dir,x));
  const stale=[];
  for(const file of files){
    let stat,raw;try{stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Unexpected lock file type');raw=fs.readFileSync(file,'utf8').trim();}catch(e){if(e.code==='ENOENT')continue;throw e;}
    if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<=0)throw new Error('Invalid lock PID; inspect manually: '+path.basename(file));
    try{process.kill(Number(raw),0);throw new Error('Lock PID is alive: '+raw);}catch(e){if(e.code!=='ESRCH')throw e;}
    stale.push({file,raw,stat});
  }
  // Detect changes since inspection. Recovery requires operator to prevent simultaneous startup.
  for(const {file,raw,stat} of stale){const now=fs.lstatSync(file);if(now.ino!==stat.ino||now.mtimeMs!==stat.mtimeMs||fs.readFileSync(file,'utf8').trim()!==raw)throw new Error('Lock changed; abort recovery');}
  for(const {file} of stale){fs.unlinkSync(file);console.log('Removed stale lock: '+path.basename(file));}
  console.log('No state, account marker, or message-index data changed.');
}catch(e){console.error(e.message);process.exitCode=1;}
