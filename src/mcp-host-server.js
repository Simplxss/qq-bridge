// Read-only gateway probe. HTTP identity is not proof of QQ event delivery.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import {verifiedMilkyClient} from './milky/operator-client.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const server=new McpServer({name:'qq-host',version:'0.2.2-final'});
server.registerTool('milky_status',{description:'只读探测 Milky HTTP API 和账号身份；不代表 QQ 事件链路在线。',inputSchema:z.object({}).strict()},async()=>{
  try {const {login}=await verifiedMilkyClient(ROOT);return {content:[{type:'text',text:JSON.stringify({apiReachable:true,user_id:login.uin,nickname:login.nickname,online:null})}]};}
  catch {return {content:[{type:'text',text:'Milky HTTP 探测或账号验证失败，请检查服务、配置及账号。'}],isError:true};}
});
await server.connect(new StdioServerTransport());
