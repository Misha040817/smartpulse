// Build SmartPulse 04 (Approval) through the n8n MCP server: validate -> create -> publish.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL = 'https://n8n.demoappchat.com/mcp-server/http';
const BASE = process.env.SMARTPULSE_BASE || 'https://dock-quarterly-bull-partly.trycloudflare.com';

function envVal(key) {
  if (process.env[key]) return process.env[key];
  const file = path.join(process.env.HERMES_HOME || path.join(os.homedir(), 'AppData', 'Local', 'hermes'), '.env');
  const line = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(key + '=')) : null;
  return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, '') : '';
}

const KEY = envVal('MCP_N8N_API_KEY');
let sessionId = null;
let rpcId = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(method, params) {
  const id = ++rpcId;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${KEY}`,
        ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    if (res.status === 429) {
      const wait = (Number(res.headers.get('retry-after') || 20) + 2) * 1000;
      console.log(`  [429] tunggu ${Math.round(wait / 1000)}s…`);
      await sleep(wait);
      continue;
    }
    const sid = res.headers.get('mcp-session-id');
    if (sid) sessionId = sid;
    const text = await res.text();
    if (!res.ok) throw new Error(`MCP HTTP ${res.status}: ${text.slice(0, 300)}`);
    const events = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean);
    let payload;
    try { payload = events.length ? JSON.parse(events[events.length - 1]) : JSON.parse(text); }
    catch { return { content: [{ type: 'text', text }], isError: true }; }
    if (payload.error) throw new Error(`MCP error: ${JSON.stringify(payload.error).slice(0, 500)}`);
    return payload.result;
  }
  throw new Error('MCP 429 berterusan.');
}

async function connect() {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smartpulse-builder', version: '1.0.0' } });
  await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${KEY}`, ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
  });
}

async function call(name, args) {
  const res = await rpc('tools/call', { name, arguments: args });
  const text = (res.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  try { return JSON.parse(text); } catch { return { raw: text, isError: res.isError }; }
}

const CODE = `import { workflow, node, trigger } from '@n8n/workflow-sdk';

const webhookTrigger = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2,
  config: {
    name: 'Webhook',
    parameters: {
      httpMethod: 'POST',
      path: 'smartpulse-approval',
      responseMode: 'responseNode',
      options: {}
    }
  }
});

const approval = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.2,
  config: {
    name: 'SmartPulse Approval',
    parameters: {
      method: 'POST',
      url: '${BASE}/api/documents/={{ $json.body.documentId }}/approval',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ action: $json.body.action, actor: $json.body.actor, comment: $json.body.comment }) }}',
      options: { timeout: 60000 }
    }
  }
});

const respond = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1,
  config: {
    name: 'Respond',
    parameters: {
      respondWith: 'json',
      responseBody: '={{ $json }}',
      options: {}
    }
  }
});

export default workflow('', 'SmartPulse 04 - Approval')
  .add(webhookTrigger)
  .to(approval)
  .to(respond);
`;

await connect();
console.log('1) validate_workflow…');
const v = await call('validate_workflow', { code: CODE });
console.log(JSON.stringify(v).slice(0, 1200));
if (v.ok === false || v.valid === false || v.isError) process.exit(1);

await sleep(15000);
console.log('2) create_workflow_from_code…');
const c = await call('create_workflow_from_code', { code: CODE });
console.log(JSON.stringify(c).slice(0, 900));
const id = c.id || c.workflowId || c.workflow?.id;
if (!id) process.exit(1);

await sleep(15000);
console.log('3) publish_workflow', id);
const p = await call('publish_workflow', { workflowId: id });
console.log(JSON.stringify(p).slice(0, 600));
console.log('WORKFLOW_ID=' + id);
