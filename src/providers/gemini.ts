import type { Msg, Provider, StepArgs, StepResult, ToolCall } from '../agent/types';
import { newId, postJson } from './util';

type Part = Record<string, unknown>;
type Content = { role: 'user' | 'model'; parts: Part[] };

export function toGemini(messages: Msg[]): Content[] {
  const out: Content[] = [];
  const push = (role: Content['role'], parts: Part[]) => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else out.push({ role, parts });
  };
  for (const m of messages) {
    if (m.role === 'user') push('user', [{ text: m.text }]);
    else if (m.role === 'tool') {
      push(
        'user',
        m.results.map((r) => ({
          functionResponse: { ...(r.id.startsWith('gem_') ? {} : { id: r.id }), name: r.name, response: { result: r.output } },
        })),
      );
    } else if (m.raw?.provider === 'gemini') {
      // Replay Gemini's own parts unchanged (keeps its thought signatures).
      push('model', m.raw.data as Part[]);
    } else {
      const parts: Part[] = [];
      if (m.text) parts.push({ text: m.text });
      for (const c of m.toolCalls) parts.push({ functionCall: { name: c.name, args: c.args } });
      if (!parts.length) parts.push({ text: m.note ?? '(no reply)' });
      push('model', parts);
    }
  }
  return out;
}

interface GeminiResponse {
  candidates?: { finishReason?: string; content?: { parts?: Part[] } }[];
  promptFeedback?: { blockReason?: string };
}

export const geminiProvider: Provider = {
  id: 'gemini',
  label: 'Gemini',
  blurb: 'Google Gemini models through the Gemini API.',
  defaultModel: 'gemini-3.8-flash',
  defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  needsKey: true,
  keyHelpUrl: 'https://aistudio.google.com/apikey',

  async step({ system, messages, tools, config, signal }: StepArgs): Promise<StepResult> {
    if (!config.apiKey) throw new Error('Add your Gemini API key in Settings first.');
    const base = (config.baseUrl || this.defaultBaseUrl!).replace(/\/+$/, '');
    const data = (await postJson(
      `${base}/models/${encodeURIComponent(config.model)}:generateContent`,
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: toGemini(messages),
        tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) }],
      },
      { 'x-goog-api-key': config.apiKey },
      signal,
    )) as GeminiResponse;

    if (data.promptFeedback?.blockReason) {
      return { text: '', toolCalls: [], stop: 'refusal', note: `Gemini blocked this request (${data.promptFeedback.blockReason}).` };
    }
    const cand = data.candidates?.[0];
    const parts = cand?.content?.parts ?? [];
    let text = '';
    const toolCalls: ToolCall[] = [];
    for (const p of parts) {
      if (typeof p.text === 'string' && !p.thought) text += p.text;
      const fc = p.functionCall as { id?: string; name: string; args?: Record<string, unknown> } | undefined;
      if (fc) toolCalls.push({ id: fc.id || newId('gem'), name: fc.name, args: fc.args ?? {} });
    }
    const reason = cand?.finishReason;
    return {
      text,
      toolCalls,
      raw: parts,
      stop: reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT' ? 'refusal' : reason === 'MAX_TOKENS' ? 'length' : toolCalls.length ? 'tool' : 'done',
    };
  },
};
