import type { Provider, ProviderConfig, ProviderId } from '../agent/types';
import { anthropicProvider } from './anthropic';
import { demoProvider } from './demo';
import { geminiProvider } from './gemini';
import { compatibleProvider, ollamaProvider, openaiProvider } from './openai';

export const PROVIDERS: Provider[] = [
  demoProvider,
  anthropicProvider,
  openaiProvider,
  geminiProvider,
  ollamaProvider,
  compatibleProvider,
];

export const getProvider = (id: ProviderId) => PROVIDERS.find((p) => p.id === id) ?? demoProvider;

export type Settings = {
  active: ProviderId;
  configs: Record<ProviderId, ProviderConfig>;
};

const KEY = 'myth.settings';

export function defaultSettings(): Settings {
  const configs = {} as Record<ProviderId, ProviderConfig>;
  for (const p of PROVIDERS) configs[p.id] = { model: p.defaultModel, baseUrl: p.defaultBaseUrl, apiKey: '' };
  return { active: 'demo', configs };
}

export function loadSettings(): Settings {
  const base = defaultSettings();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Settings> | null;
    if (!saved) return base;
    for (const id of Object.keys(base.configs) as ProviderId[]) {
      base.configs[id] = { ...base.configs[id], ...(saved.configs?.[id] ?? {}) };
    }
    if (saved.active && base.configs[saved.active]) base.active = saved.active;
  } catch {
    /* ignore broken settings */
  }
  return base;
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function isReady(p: Provider, c: ProviderConfig): boolean {
  if (!c.model) return false;
  if (p.needsKey && !c.apiKey) return false;
  if (p.id === 'compatible' && !c.baseUrl) return false;
  return true;
}
