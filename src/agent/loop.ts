import { runTool, TOOLS, type Tool } from './tools';
import type { Msg, Provider, ProviderConfig } from './types';

export const MYTH_SYSTEM = `You are Myth, a friendly and capable AI agent.
- Think about what the user really needs, then answer clearly and briefly.
- Use your tools when they make the answer more accurate: the calculator for any arithmetic, wikipedia_search for facts you are not sure about, get_current_time for dates and times, save_note and list_notes when the user asks you to remember or recall something.
- After using tools, give the final answer in plain language. Mention a source link when you used Wikipedia.
- If you cannot do something, say so honestly.`;

export interface RunOptions {
  provider: Provider;
  config: ProviderConfig;
  history: Msg[];
  tools?: Tool[];
  system?: string;
  maxSteps?: number;
  signal?: AbortSignal;
  onUpdate?: (messages: Msg[]) => void;
  onTrace?: (event: TraceEvent) => void;
}

/** One entry in the agent's step-by-step trace (what it decided, which tool ran, how long it took). */
export type TraceEvent =
  | { kind: 'model'; step: number; provider: string; model: string; ms: number; toolCalls: string[]; stop: string }
  | { kind: 'tool'; step: number; name: string; args: Record<string, unknown>; output: string; isError: boolean; ms: number }
  | { kind: 'error'; step: number; message: string };

/**
 * The agent loop: ask the model, run any tools it calls, feed the results back,
 * and repeat until it answers without calling a tool (or the step limit is hit).
 */
export async function runAgent(opts: RunOptions): Promise<Msg[]> {
  const { provider, config, tools = TOOLS, maxSteps = 8, signal, onUpdate, onTrace } = opts;
  const system = opts.system ?? `${MYTH_SYSTEM}\nToday is ${new Date().toDateString()}.`;
  const messages = [...opts.history];

  for (let step = 0; step < maxSteps; step++) {
    signal?.throwIfAborted();
    const t0 = performance.now();
    let r;
    try {
      r = await provider.step({ system, messages, tools: tools.map((t) => t.spec), config, signal });
    } catch (err) {
      onTrace?.({ kind: 'error', step: step + 1, message: (err as Error).message });
      throw err;
    }
    onTrace?.({
      kind: 'model',
      step: step + 1,
      provider: provider.label,
      model: config.model,
      ms: Math.round(performance.now() - t0),
      toolCalls: r.toolCalls.map((c) => c.name),
      stop: r.stop,
    });
    let note = r.note;
    if (r.stop === 'refusal') note = note ?? 'The model declined to answer this request.';
    if (r.stop === 'length') note = note ?? 'The answer was cut off because it hit the length limit.';
    messages.push({
      role: 'assistant',
      text: r.text,
      toolCalls: r.toolCalls,
      by: { provider: provider.id, model: config.model },
      raw: r.raw === undefined ? undefined : { provider: provider.id, data: r.raw },
      note,
    });
    onUpdate?.([...messages]);
    if (r.toolCalls.length === 0) return messages;

    const results = await Promise.all(
      r.toolCalls.map(async (c) => {
        const t1 = performance.now();
        const res = await runTool(c, tools);
        onTrace?.({ kind: 'tool', step: step + 1, name: c.name, args: c.args, output: res.output, isError: !!res.isError, ms: Math.round(performance.now() - t1) });
        return res;
      }),
    );
    messages.push({ role: 'tool', results });
    onUpdate?.([...messages]);
  }

  messages.push({
    role: 'assistant',
    text: '',
    toolCalls: [],
    by: { provider: provider.id, model: config.model },
    note: `Stopped after ${maxSteps} steps to keep things safe. Ask me to continue if you want more.`,
  });
  onUpdate?.([...messages]);
  return messages;
}

/** Text of the last assistant turn, for compare mode and tests. */
export function finalText(messages: Msg[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'assistant' && (m.text || m.note)) return m.text || m.note || '';
  }
  return '';
}
