export type ProviderId = 'demo' | 'anthropic' | 'openai' | 'gemini' | 'ollama' | 'compatible';

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  id: string;
  name: string;
  output: string;
  isError?: boolean;
}

/** Provider-neutral chat history. Each provider adapter converts it to its own wire format. */
export type Msg =
  | { role: 'user'; text: string }
  | {
      role: 'assistant';
      text: string;
      toolCalls: ToolCall[];
      /** Which provider + model produced this turn (shown in the UI). */
      by?: { provider: ProviderId; model: string };
      /** Native response content, replayed unchanged when the same provider continues. */
      raw?: { provider: ProviderId; data: unknown };
      note?: string;
    }
  | { role: 'tool'; results: ToolResult[] };

export interface JsonSchema {
  type: 'object';
  properties: Record<string, { type: string; description?: string }>;
  required?: string[];
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface ProviderConfig {
  apiKey?: string;
  model: string;
  baseUrl?: string;
}

export interface StepResult {
  text: string;
  toolCalls: ToolCall[];
  raw?: unknown;
  stop: 'done' | 'tool' | 'refusal' | 'length';
  note?: string;
}

export interface StepArgs {
  system: string;
  messages: Msg[];
  tools: ToolSpec[];
  config: ProviderConfig;
  signal?: AbortSignal;
}

export interface Provider {
  id: ProviderId;
  label: string;
  blurb: string;
  defaultModel: string;
  defaultBaseUrl?: string;
  needsKey: boolean;
  keyHelpUrl?: string;
  step(args: StepArgs): Promise<StepResult>;
}
