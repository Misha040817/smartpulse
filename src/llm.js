// SmartPulse - LLM client (DeepSeek OpenAI-compatible, plus generic OpenAI-compatible base URL)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function loadEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const projectEnv = loadEnvFile(path.join(process.cwd(), '.env'));
// Fallback: reuse the local Hermes key store so the app works out of the box on this machine.
const hermesEnv = loadEnvFile(path.join(process.env.HERMES_HOME || path.join(os.homedir(), 'AppData', 'Local', 'hermes'), '.env'));

export const llmConfig = {
  baseUrl: projectEnv.SMARTPULSE_LLM_BASE_URL || projectEnv.OPENAI_BASE_URL || 'https://api.deepseek.com',
  model: projectEnv.SMARTPULSE_LLM_MODEL || projectEnv.OPENAI_MODEL || 'deepseek-chat',
  apiKey: projectEnv.SMARTPULSE_LLM_API_KEY || projectEnv.DEEPSEEK_API_KEY || hermesEnv.DEEPSEEK_API_KEY || hermesEnv.OPENROUTER_API_KEY || '',
};

export function llmAvailable() {
  return Boolean(llmConfig.apiKey);
}

export async function chatJSON({ system, user, temperature = 0.4, maxTokens = 4000, timeoutMs = 120000 }) {
  if (!llmAvailable()) {
    const err = new Error('TIADA_KUNCI_API');
    err.code = 'NO_KEY';
    throw err;
  }
  const url = llmConfig.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${llmConfig.apiKey}`,
      },
      body: JSON.stringify({
        model: llmConfig.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        stream: false,
      }),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`LLM HTTP ${res.status}: ${text.slice(0, 400)}`);
      err.code = 'LLM_HTTP';
      throw err;
    }
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error('Respons LLM bukan JSON yang sah.');
    }
    const raw = payload?.choices?.[0]?.message?.content ?? '';
    const usage = payload?.usage ?? {};
    return {
      content: raw,
      model: payload?.model || llmConfig.model,
      usage: {
        prompt_tokens: usage.prompt_tokens ?? null,
        completion_tokens: usage.completion_tokens ?? null,
      },
      durationMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseJsonLoose(text) {
  if (!text) return null;
  let s = String(text).trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(s);
  } catch {
    const first = s.indexOf('{');
    const last = s.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(s.slice(first, last + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}
