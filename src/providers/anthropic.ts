import type Anthropic from '@anthropic-ai/sdk';
import type { Msg, Provider, StepArgs, StepResult, ToolCall } from '../agent/types';
import { safeId } from './util';

type Block = Record<string, unknown>;
type AMessage = { role: 'user' | 'assistant'; content: Block[] };

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

export function toAnthropic(messages: Msg[]): AMessage[] {
  const out: AMessage[] = [];
  const push = (role: AMessage['role'], content: Block[]) => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...content);
    else out.push({ role, content });
  };
  for (const m of messages) {
    if (m.role === 'user') push('user', [{ type: 'text', text: m.text }]);
    else if (m.role === 'tool') {
      push(
        'user',
        m.results.map((r) => ({ type: 'tool_result', tool_use_id: safeId(r.id), content: r.output, is_error: !!r.isError })),
      );
    } else if (m.raw?.provider === 'anthropic') {
      // Replay Claude's own content (including thinking blocks) unchanged.
      push('assistant', m.raw.data as Block[]);
    } else {
      const blocks: Block[] = [];
      if (m.text) blocks.push({ type: 'text', text: m.text });
      for (const c of m.toolCalls) blocks.push({ type: 'tool_use', id: safeId(c.id), name: c.name, input: c.args });
      if (!blocks.length) blocks.push({ type: 'text', text: m.note ?? '(no reply)' });
      push('assistant', blocks);
    }
  }
  return out;
}

export const anthropicProvider: Provider = {
  id: 'anthropic',
  label: 'Claude',
  blurb: 'Anthropic Claude. Strong at reasoning, writing and tool use.',
  defaultModel: 'claude-opus-5-5',
  needsKey: true,
  keyHelpUrl: 'https://platform.claude.com/settings/keys',

  async step({ system, messages, tools, config, signal }: StepArgs): Promise<StepResult> {
    if (!config.apiKey) throw new Error('Add your Claude API key in Settings first.');
    // Keys stay in this browser and are sent only to Anthropic.
    // The SDK is loaded only when Claude is used, keeping the first page load small.
    const { default: AnthropicClient } = await import('@anthropic-ai/sdk');
    const client = new AnthropicClient({ apiKey: config.apiKey, dangerouslyAllowBrowser: true });
    const useFallback = FALLBACK_MODELS.has(config.model);

    const params = {
      model: config.model,
      max_tokens: 16000,
      system,
      messages: toAnthropic(messages),
      tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
    };
    const res = await client.beta.messages.create(params as unknown as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming, {
      signal,
    });

    let text = '';
    const toolCalls: ToolCall[] = [];
    for (const block of res.content) {
      if (block.type === 'text') text += block.text;
      else if (block.type === 'tool_use') toolCalls.push({ id: block.id, name: block.name, args: (block.input ?? {}) as Record<string, unknown> });
    }
    const servedBy = res.model !== config.model ? `Answered by ${res.model} after ${config.model} declined.` : undefined;
    return {
      text,
      toolCalls,
      raw: res.content,
      stop: res.stop_reason === 'refusal' ? 'refusal' : res.stop_reason === 'max_tokens' ? 'length' : toolCalls.length ? 'tool' : 'done',
      note: servedBy,
    };
  },
};
