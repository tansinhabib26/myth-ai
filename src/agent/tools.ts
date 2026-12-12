import { evaluate, formatNumber } from './calc';
import type { ToolCall, ToolResult, ToolSpec } from './types';

export interface Tool {
  spec: ToolSpec;
  run(args: Record<string, unknown>): Promise<string>;
}

const NOTES_KEY = 'myth.notes';

function readNotes(): { text: string; at: string }[] {
  try {
    return JSON.parse(localStorage.getItem(NOTES_KEY) ?? '[]');
  } catch {
    return [];
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

export const TOOLS: Tool[] = [
  {
    spec: {
      name: 'calculator',
      description:
        'Evaluate a maths expression exactly. Supports + - * / % ^, parentheses, pi, e, sqrt(), sin(), cos(), tan(), log() (base 10), ln(), abs(), round().',
      parameters: {
        type: 'object',
        properties: { expression: { type: 'string', description: 'For example: (12.5 * 4) ^ 2 / 3' } },
        required: ['expression'],
      },
    },
    async run(args) {
      return formatNumber(evaluate(str(args.expression)));
    },
  },
  {
    spec: {
      name: 'get_current_time',
      description: 'Get the current date and time, optionally in an IANA time zone such as Europe/Helsinki.',
      parameters: {
        type: 'object',
        properties: { timezone: { type: 'string', description: 'IANA time zone name. Defaults to the user’s own.' } },
      },
    },
    async run(args) {
      const timeZone = str(args.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const text = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'long', timeZone }).format(new Date());
      return `${text} (${timeZone})`;
    },
  },
  {
    spec: {
      name: 'wikipedia_search',
      description: 'Search English Wikipedia and return short summaries of the top matching articles. Use for facts about people, places, history and concepts.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'What to look up' } },
        required: ['query'],
      },
    },
    async run(args) {
      const q = encodeURIComponent(str(args.query));
      const res = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrlimit=3&prop=extracts|info&exintro=1&explaintext=1&exchars=600&inprop=url&format=json&origin=*`,
      );
      if (!res.ok) throw new Error(`Wikipedia returned ${res.status}`);
      const data = await res.json();
      const pages = Object.values<{ title: string; extract?: string; fullurl?: string; index?: number }>(data?.query?.pages ?? {});
      if (!pages.length) return 'No Wikipedia articles found.';
      return pages
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .map((p) => `## ${p.title}\n${p.extract ?? ''}\n${p.fullurl ?? ''}`)
        .join('\n\n');
    },
  },
  {
    spec: {
      name: 'save_note',
      description: 'Save a short note to the user’s notebook on this device so it can be recalled later.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'The note to save' } },
        required: ['text'],
      },
    },
    async run(args) {
      const notes = readNotes();
      notes.push({ text: str(args.text), at: new Date().toISOString() });
      localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
      return `Saved. The notebook now has ${notes.length} note(s).`;
    },
  },
  {
    spec: {
      name: 'list_notes',
      description: 'List every note saved in the user’s notebook on this device.',
      parameters: { type: 'object', properties: {} },
    },
    async run() {
      const notes = readNotes();
      if (!notes.length) return 'The notebook is empty.';
      return notes.map((n, i) => `${i + 1}. ${n.text} (saved ${n.at.slice(0, 10)})`).join('\n');
    },
  },
];

export async function runTool(call: ToolCall, tools: Tool[] = TOOLS): Promise<ToolResult> {
  const tool = tools.find((t) => t.spec.name === call.name);
  if (!tool) return { id: call.id, name: call.name, output: `Unknown tool: ${call.name}`, isError: true };
  try {
    return { id: call.id, name: call.name, output: await tool.run(call.args ?? {}) };
  } catch (err) {
    return { id: call.id, name: call.name, output: `Error: ${(err as Error).message}`, isError: true };
  }
}
