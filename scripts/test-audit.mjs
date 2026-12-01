// Offline audit suite for the current Milky bridge.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root=fileURLToPath(new URL('..',import.meta.url));
const tests=[
  "test-milky-smoke.mjs",
  "test-audit-protocol.mjs",
  "test-audit-security.mjs",
  "test-audit-network-boundaries.mjs",
  "test-audit-dsh-endpoints.mjs",
  "test-audit-runtime-boundaries.mjs",
  "test-dsh-inbox-projection.mjs",
  "test-adaptation-probes.mjs",
  "test-slang-learn.mjs",
  "test-mux-reconnect.mjs",
  "test-restart-instance.mjs",
  "test-preset-prompt.mjs",
  "test-role-card.mjs",
  "test-token-usage.mjs",
  "test-hardening.mjs",
  "test-voice-volume.mjs",
  "test-qq-mode-plugin.mjs",
  "test-tool-restrict-guard.mjs",
  "test-v2-wait.mjs"
];
let failed=0;
for(const test of tests){console.log('Running '+test);const r=spawnSync(process.execPath,[path.join(root,'scripts',test)],{cwd:root,stdio:'inherit',timeout:60000,env:{...process.env,QQ_BRIDGE_TEST_LIVE:'0'}});if(r.status!==0||r.error)failed++;}
console.log('Audit: '+(tests.length-failed)+'/'+tests.length+' scripts passed.');
process.exitCode=failed?1:0;
