// Minimal n8n MCP (Streamable HTTP) client: initialize, list tools, call tools.
// Usage:
//   node tools/n8n-mcp.mjs list
//   node tools/n8n-mcp.mjs call <tool> '<json-args>'
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL = process.env.N8N_MCP_URL || 'https://n8n.demoappchat.com/mcp-server/http';

function envVal(key) {
  if (process.env[key]) return process.env[key];
  const file = path.join(process.env.HERMES_HOME || path.join(os.homedir(), 'AppData', 'Local', 'hermes'), '.env');
  if (!fs.existsSync(file)) return '';
  const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(key + '='));
  return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, '') : '';
}

const KEY = envVal('MCP_N8N_API_KEY');
let sessionId = null;
let rpcId = 0;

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
      const wait = Number(res.headers.get('retry-after') || 20) * 1000 + 2000;
      console.error(`  429 — menunggu ${Math.round(wait / 1000)}s…`);
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    const sid = res.headers.get('mcp-session-id');
    if (sid) sessionId = sid;
    const text = await res.text();
    if (!res.ok) throw new Error(`MCP HTTP ${res.status}: ${text.slice(0, 300)}`);
    const events = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean);
    let payload;
    try {
      payload = events.length ? JSON.parse(events[events.length - 1]) : JSON.parse(text);
    } catch {
      return { content: [{ type: 'text', text }], isError: true };
    }
    if (payload.error) throw new Error(`MCP error: ${JSON.stringify(payload.error).slice(0, 400)}`);
    return payload.result;
  }
  throw new Error('MCP: kadar had (429) berterusan selepas 4 percubaan.');
}

async function notify(method, params = {}) {
  await fetch(URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${KEY}`,
      ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', method, params }),
  });
}

async function connect() {
  if (!KEY) throw new Error('MCP_N8N_API_KEY tidak ditemui.');
  const init = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'smartpulse-cli', version: '1.0.0' },
  });
  await notify('notifications/initialized');
  return init;
}

async function listTools() {
  const out = [];
  let cursor;
  do {
    const res = await rpc('tools/list', cursor ? { cursor } : {});
    out.push(...(res.tools || []));
    cursor = res.nextCursor;
  } while (cursor);
  return out;
}

async function callTool(name, args) {
  const res = await rpc('tools/call', { name, arguments: args });
  // n8n returns content: [{type:'text', text:'<json>'}]
  const text = (res.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  try { return JSON.parse(text); } catch { return { raw: text, isError: res.isError }; }
}

const [cmd, a, b] = process.argv.slice(2);
await connect();
if (cmd === 'list') {
  const tools = await listTools();
  console.log(`tools: ${tools.length}`);
  for (const t of tools) console.log(`${t.name} :: ${(t.description || '').split('\n')[0].slice(0, 110)}`);
} else if (cmd === 'schema') {
  const tools = await listTools();
  const t = tools.find((x) => x.name === a);
  if (!t) throw new Error(`Tool '${a}' tidak ditemui.`);
  console.log(JSON.stringify({ name: t.name, description: t.description, inputSchema: t.inputSchema }, null, 2));
} else if (cmd === 'call') {
  if (!a) throw new Error('Sebut nama tool.');
  const args = b ? JSON.parse(b) : {};
  const out = await callTool(a, args);
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log('Guna: node tools/n8n-mcp.mjs list | call <tool> <json>');
}
