import { describe, expect, it } from 'vitest';
import type { Msg } from '../agent/types';
import { toAnthropic } from './anthropic';
import { toGemini } from './gemini';
import { toOpenAI } from './openai';

const history: Msg[] = [
  { role: 'user', text: 'What is 2+2?' },
  { role: 'assistant', text: 'Calculating', toolCalls: [{ id: 'call:1', name: 'calculator', args: { expression: '2+2' } }] },
  { role: 'tool', results: [{ id: 'call:1', name: 'calculator', output: '4' }] },
  { role: 'assistant', text: 'It is 4.', toolCalls: [] },
  { role: 'user', text: 'Thanks' },
];

describe('provider message conversion', () => {
  it('Claude: tool results become user tool_result blocks with safe ids', () => {
    const out = toAnthropic(history);
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    expect(out[1].content[1]).toMatchObject({ type: 'tool_use', id: 'call_1', name: 'calculator' });
    expect(out[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'call_1', content: '4' });
  });

  it('Claude: replays its own raw content unchanged', () => {
    const raw = [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: 'hi' }];
    const out = toAnthropic([{ role: 'user', text: 'x' }, { role: 'assistant', text: 'hi', toolCalls: [], raw: { provider: 'anthropic', data: raw } }]);
    expect(out[1].content).toEqual(raw);
  });

  it('OpenAI format: system first, tool_calls with JSON arguments, tool messages', () => {
    const out = toOpenAI('sys', history);
    expect(out[0]).toEqual({ role: 'system', content: 'sys' });
    expect(out[2]).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call:1', function: { name: 'calculator', arguments: '{"expression":"2+2"}' } }] });
    expect(out[3]).toEqual({ role: 'tool', tool_call_id: 'call:1', content: '4' });
  });

  it('Gemini: model role, functionCall and functionResponse parts', () => {
    const out = toGemini(history);
    expect(out.map((c) => c.role)).toEqual(['user', 'model', 'user', 'model', 'user']);
    expect(out[1].parts[1]).toEqual({ functionCall: { name: 'calculator', args: { expression: '2+2' } } });
    expect(out[2].parts[0]).toMatchObject({ functionResponse: { name: 'calculator', response: { result: '4' } } });
  });
});
