import { describe, expect, it, vi } from 'vitest';
import { finalText, runAgent, type TraceEvent } from './loop';
import type { Tool } from './tools';
import type { Provider, StepArgs } from './types';
import { demoProvider } from '../providers/demo';

const echoTool: Tool = {
  spec: { name: 'echo', description: 'Echo text', parameters: { type: 'object', properties: { text: { type: 'string' } } } },
  run: async (a) => `echo:${a.text}`,
};

function scripted(steps: ((a: StepArgs) => ReturnType<Provider['step']>)[]): Provider {
  let i = 0;
  return { id: 'demo', label: 'Scripted', blurb: '', defaultModel: 'x', needsKey: false, step: (a) => steps[i++](a) };
}

describe('agent loop', () => {
  it('runs tools, feeds results back and stops on a final answer', async () => {
    const provider = scripted([
      async () => ({ text: 'Let me check', toolCalls: [{ id: 'c1', name: 'echo', args: { text: 'hi' } }], stop: 'tool' }),
      async ({ messages }) => {
        const last = messages[messages.length - 1];
        expect(last.role).toBe('tool');
        return { text: last.role === 'tool' ? `Got ${last.results[0].output}` : '', toolCalls: [], stop: 'done' };
      },
    ]);
    const trace: TraceEvent[] = [];
    const msgs = await runAgent({ provider, config: { model: 'x' }, history: [{ role: 'user', text: 'hi' }], tools: [echoTool], onTrace: (e) => trace.push(e) });
    expect(finalText(msgs)).toBe('Got echo:hi');
    expect(trace.map((e) => e.kind)).toEqual(['model', 'tool', 'model']);
  });

  it('reports unknown tools and tool errors back to the model instead of crashing', async () => {
    const provider = scripted([
      async () => ({ text: '', toolCalls: [{ id: 'c1', name: 'nope', args: {} }], stop: 'tool' }),
      async ({ messages }) => {
        const last = messages[messages.length - 1];
        return { text: last.role === 'tool' && last.results[0].isError ? 'recovered' : 'bad', toolCalls: [], stop: 'done' };
      },
    ]);
    const msgs = await runAgent({ provider, config: { model: 'x' }, history: [{ role: 'user', text: 'go' }], tools: [echoTool] });
    expect(finalText(msgs)).toBe('recovered');
  });

  it('stops after the step limit', async () => {
    const step = vi.fn(async () => ({ text: '', toolCalls: [{ id: 'c', name: 'echo', args: { text: 'x' } }], stop: 'tool' as const }));
    const provider: Provider = { id: 'demo', label: 'Loop', blurb: '', defaultModel: 'x', needsKey: false, step };
    const msgs = await runAgent({ provider, config: { model: 'x' }, history: [{ role: 'user', text: 'go' }], tools: [echoTool], maxSteps: 3 });
    expect(step).toHaveBeenCalledTimes(3);
    expect(finalText(msgs)).toMatch(/Stopped after 3 steps/);
  });

  it('demo brain uses the calculator end to end', async () => {
    const msgs = await runAgent({ provider: demoProvider, config: { model: 'myth-demo' }, history: [{ role: 'user', text: 'What is (18.5 * 4) ^ 2?' }] });
    expect(finalText(msgs)).toContain('5476');
  });
});

describe('demo maths phrasing', () => {
  it('understands percentages and thousands separators', async () => {
    const msgs = await runAgent({ provider: demoProvider, config: { model: 'myth-demo' }, history: [{ role: 'user', text: 'What is 17% of 2,340?' }] });
    expect(finalText(msgs)).toContain('397.8');
  });
});
