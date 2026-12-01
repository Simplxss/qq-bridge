import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
const sha = v => createHash('sha256').update(v).digest('hex');
const localPattern = /^milky-local:([a-f0-9]{64}):([a-f0-9]{64})$/;
const scopeHash = key => sha(String(key));
export function localStickerVisible(entry,key) {
  const url=String(entry?.url??'');
  if(!url.startsWith('milky-local:')) return true;
  const m=localPattern.exec(url);
  return !!m && (key==null || m[1]===scopeHash(key));
}
export function visibleStickers(entries,key) { return entries.filter(e=>localStickerVisible(e,key)); }
export function readBoundedFile(file,maxBytes) {
  const fd=fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW??0) | (fs.constants.O_NONBLOCK??0));
  try {
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.size<1||stat.size>maxBytes) throw new Error('Media file size or type rejected');
    const buffer=Buffer.alloc(stat.size); let n=0;
    while(n<buffer.length){const count=fs.readSync(fd,buffer,n,buffer.length-n,null);if(!count)throw new Error('Media file truncated');n+=count;}
    const extra=Buffer.alloc(1);if(fs.readSync(fd,extra,0,1,null)!==0)throw new Error('Media file grew during read');
    return buffer;
  } finally {fs.closeSync(fd);}
}
export class LocalStickerMedia {
  constructor(dir,{maxFiles=500,maxTotalBytes=256*1024*1024}={}) {this.dir=dir;this.maxFiles=maxFiles;this.maxTotalBytes=maxTotalBytes;}
  put(buffer,key,maxBytes) {
    if(!/^(group|private):[1-9]\d*$/.test(key)||!Buffer.isBuffer(buffer)||!buffer.length||buffer.length>maxBytes)throw new Error('Invalid scoped sticker');
    const digest=sha(buffer), scope=scopeHash(key), name=`${scope}-${digest}.bin`;
    fs.mkdirSync(this.dir,{recursive:true,mode:0o700});
    const target=path.join(this.dir,name);
    if(!fs.existsSync(target)) {
      const names=fs.readdirSync(this.dir).filter(n=>/^[a-f0-9]{64}-[a-f0-9]{64}\.bin$/.test(n));
      const total=names.reduce((n,name)=>n+fs.statSync(path.join(this.dir,name)).size,0);
      if(names.length>=this.maxFiles||total+buffer.length>this.maxTotalBytes)throw new Error('Local sticker storage quota exceeded');
      const tmp=target+'.'+randomUUID()+'.tmp';
      try{fs.writeFileSync(tmp,buffer,{flag:'wx',mode:0o600});fs.renameSync(tmp,target);}finally{try{fs.unlinkSync(tmp);}catch{}}
    }
    return {id:'local-'+sha(scope+digest),url:`milky-local:${scope}:${digest}`,md5:createHash('md5').update(buffer).digest('hex').toUpperCase()};
  }
  read(url,key,maxBytes) {
    const m=localPattern.exec(url);
    if(!m||!localStickerVisible({url},key))throw new Error('Sticker outside current conversation');
    const file=path.join(this.dir,`${m[1]}-${m[2]}.bin`);
    if(fs.lstatSync(file).isSymbolicLink())throw new Error('Unexpected sticker symlink');
    const buffer=readBoundedFile(file,maxBytes);
    if(sha(buffer)!==m[2])throw new Error('Sticker data corrupted');
    return buffer;
  }
}
export const base64Uri = buffer => 'base64://'+buffer.toString('base64');
