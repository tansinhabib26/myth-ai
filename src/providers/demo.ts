import type { Msg, Provider, StepArgs, StepResult } from '../agent/types';
import { newId } from './util';

/**
 * Offline demo brain. It needs no key, so anyone visiting the live demo can see
 * the agent loop (thinking → tool → answer) working before adding a real AI.
 */
const FN = '(?:sqrt|sin|cos|tan|log|ln|abs|round|pi)';
const MATH = new RegExp(`((?:[-(]\\s*)*(?:\\d|${FN})(?:[\\d\\s.+\\-*/^%()×÷]|${FN})*[\\d)])`, 'i');

/** Turn everyday phrasing ("17% of 2,340") into a calculator expression. */
export function normaliseMaths(q: string): string {
  return q
    .replace(/(\d),(\d{3})\b/g, '$1$2')
    .replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/gi, '($1 / 100 * $2)');
}

function lastUser(messages: Msg[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user') return m.text;
  }
  return '';
}

export function demoPlan(messages: Msg[]): StepResult {
  const last = messages[messages.length - 1];
  const call = (name: string, args: Record<string, unknown>, text: string): StepResult => ({
    text,
    toolCalls: [{ id: newId('demo'), name, args }],
    stop: 'tool',
  });

  if (last?.role === 'tool') {
    const r = last.results[0];
    if (r.isError) return { text: `That tool hit a problem: ${r.output}`, toolCalls: [], stop: 'done' };
    const answers: Record<string, string> = {
      calculator: `The answer is **${r.output}**.`,
      get_current_time: `It's ${r.output}.`,
      save_note: `Done, it\u2019s in your notebook. ${r.output.replace(/^Saved\.\s*/, '')}`,
      list_notes: `Here are your notes:\n${r.output}`,
      wikipedia_search: `Here's what Wikipedia says:\n\n${r.output.split('\n\n')[0]}`,
    };
    return { text: answers[r.name] ?? r.output, toolCalls: [], stop: 'done' };
  }

  const q = lastUser(messages);
  const lower = q.toLowerCase();
  if (/\b(remember|note that|save a note|write down)\b/.test(lower)) {
    const text = q.replace(/^.*?(remember( that)?|note that|save a note( that)?|write down)\s*:?\s*/i, '').trim() || q;
    return call('save_note', { text }, 'I’ll save that to your notebook.');
  }
  if (/\b(my notes|list notes|what did i (ask you to )?(remember|save))\b/.test(lower)) {
    return call('list_notes', {}, 'Let me open your notebook.');
  }
  if (/\b(time|date|day is it|today)\b/.test(lower) && !/\bwho\b/.test(lower)) {
    const tz = /helsinki|finland/.test(lower) ? 'Europe/Helsinki' : /london/.test(lower) ? 'Europe/London' : /new york/.test(lower) ? 'America/New_York' : undefined;
    return call('get_current_time', tz ? { timezone: tz } : {}, 'Checking the clock.');
  }
  const math = MATH.exec(normaliseMaths(q));
  if (math && /[\d)]\s*[-+*/^%×÷]\s*[\d(a-z]|sqrt|sin|cos|tan|log|ln\(/i.test(math[1])) {
    return call('calculator', { expression: math[1].trim() }, 'Let me calculate that exactly.');
  }
  const topic = /(?:who (?:is|was)|what (?:is|are|was)|tell me about|search(?: for)?|look up)\s+(.+?)[?.!]*$/i.exec(q);
  if (topic) return call('wikipedia_search', { query: topic[1] }, `Looking up "${topic[1]}" on Wikipedia.`);

  return {
    text:
      'Hi, I’m **Myth**, an AI agent that can think with Claude, ChatGPT, Gemini or a local model, and use tools along the way.\n\n' +
      'You’re in **demo mode**, so I’m running a tiny offline brain. Try:\n' +
      '- "What is (18.5 * 4) ^ 2?"\n- "What time is it in Helsinki?"\n- "Who was Alan Turing?"\n- "Remember that my train leaves at 8"\n\n' +
      'Open **Settings** to add your own API key and switch to a real AI.',
    toolCalls: [],
    stop: 'done',
  };
}

export const demoProvider: Provider = {
  id: 'demo',
  label: 'Demo (offline)',
  blurb: 'A tiny built-in brain so you can try Myth without any API key.',
  defaultModel: 'myth-demo',
  needsKey: false,
  async step({ messages, signal }: StepArgs) {
    await new Promise((r) => setTimeout(r, 350));
    signal?.throwIfAborted();
    return demoPlan(messages);
  },
};
