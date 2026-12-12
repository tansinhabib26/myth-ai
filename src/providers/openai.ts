import type { Msg, Provider, StepArgs, StepResult, ToolCall } from '../agent/types';
import { newId, postJson } from './util';

/** Chat Completions format. Used by OpenAI and by every OpenAI-compatible API (Ollama, Groq, Mistral, OpenRouter, DeepSeek…). */
export function toOpenAI(system: string, messages: Msg[]) {
  const out: Record<string, unknown>[] = [{ role: 'system', content: system }];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.text });
    else if (m.role === 'tool') {
      for (const r of m.results) out.push({ role: 'tool', tool_call_id: r.id, content: r.output });
    } else {
      out.push({
        role: 'assistant',
        content: m.text || (m.toolCalls.length ? null : m.note ?? ''),
        ...(m.toolCalls.length
          ? {
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: 'function',
                function: { name: c.name, arguments: JSON.stringify(c.args) },
              })),
            }
          : {}),
      });
    }
  }
  return out;
}

interface ChatResponse {
  choices?: {
    finish_reason?: string;
    message?: {
      content?: string | null;
      refusal?: string | null;
      tool_calls?: { id?: string; function: { name: string; arguments: string | Record<string, unknown> } }[];
    };
  }[];
}

function parseArgs(a: string | Record<string, unknown>): Record<string, unknown> {
  if (typeof a !== 'string') return a ?? {};
  try {
    return JSON.parse(a || '{}');
  } catch {
    return {};
  }
}

function makeChatProvider(p: Omit<Provider, 'step'>): Provider {
  return {
    ...p,
    async step({ system, messages, tools, config, signal }: StepArgs): Promise<StepResult> {
      if (p.needsKey && !config.apiKey) throw new Error(`Add your ${p.label} API key in Settings first.`);
      const base = (config.baseUrl || p.defaultBaseUrl || '').replace(/\/+$/, '');
      if (!base) throw new Error('Set the API base URL in Settings first.');
      const data = (await postJson(
        `${base}/chat/completions`,
        {
          model: config.model,
          messages: toOpenAI(system, messages),
          tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
        },
        config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {},
        signal,
      )) as ChatResponse;

      const choice = data.choices?.[0];
      const msg = choice?.message ?? {};
      const toolCalls: ToolCall[] = (msg.tool_calls ?? []).map((c) => ({
        id: c.id || newId(),
        name: c.function.name,
        args: parseArgs(c.function.arguments),
      }));
      if (msg.refusal) return { text: msg.refusal, toolCalls: [], stop: 'refusal' };
      return {
        text: msg.content ?? '',
        toolCalls,
        stop: choice?.finish_reason === 'length' ? 'length' : toolCalls.length ? 'tool' : 'done',
      };
    },
  };
}

export const openaiProvider = makeChatProvider({
  id: 'openai',
  label: 'ChatGPT',
  blurb: 'OpenAI GPT models through the Chat Completions API.',
  defaultModel: 'gpt-6.3-astra',
  defaultBaseUrl: 'https://api.openai.com/v1',
  needsKey: true,
  keyHelpUrl: 'https://platform.openai.com/api-keys',
});

export const ollamaProvider = makeChatProvider({
  id: 'ollama',
  label: 'Ollama (local)',
  blurb: 'Free open models running on your own computer. Start Ollama with OLLAMA_ORIGINS set to this site.',
  defaultModel: 'qwen3',
  defaultBaseUrl: 'http://localhost:11434/v1',
  needsKey: false,
  keyHelpUrl: 'https://ollama.com/download',
});

export const compatibleProvider = makeChatProvider({
  id: 'compatible',
  label: 'Any OpenAI-compatible',
  blurb: 'Groq, Mistral, DeepSeek, OpenRouter and others that speak the OpenAI format. Set the base URL and model.',
  defaultModel: '',
  defaultBaseUrl: '',
  needsKey: true,
});
