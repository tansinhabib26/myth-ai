import { useEffect, useMemo, useRef, useState } from 'react';
import { finalText, runAgent, type TraceEvent } from './agent/loop';
import { TOOLS } from './agent/tools';
import type { Msg, ProviderId, ToolResult } from './agent/types';
import { defaultSettings, getProvider, isReady, loadSettings, PROVIDERS, saveSettings, type Settings } from './providers';
import { Logo } from './ui/Logo';
import { Markdown } from './ui/Markdown';
import './App.css';

const SUGGESTIONS = [
  'What is (18.5 * 4) ^ 2 / 3?',
  'What time is it in Helsinki?',
  'Who was Alan Turing?',
  'Remember that my demo is on Friday',
];

type View = 'chat' | 'compare';
type TraceItem = TraceEvent | { kind: 'question'; text: string };

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [view, setView] = useState<View>('chat');
  const [showSettings, setShowSettings] = useState(false);
  const [showTrace, setShowTrace] = useState(false);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <Logo size={30} />
          <span>Myth</span>
          <small>multi-AI agent</small>
        </div>
        <nav className="tabs" aria-label="View">
          <button className={view === 'chat' ? 'on' : ''} onClick={() => setView('chat')}>
            Agent
          </button>
          <button className={view === 'compare' ? 'on' : ''} onClick={() => setView('compare')}>
            Compare
          </button>
        </nav>
        <div className="top-actions">
          {view === 'chat' && (
            <button className={`ghost ${showTrace ? 'on' : ''}`} onClick={() => setShowTrace((v) => !v)} aria-pressed={showTrace}>
              Trace
            </button>
          )}
          <button className="ghost" onClick={() => setShowSettings(true)}>
            Settings
          </button>
        </div>
      </header>

      {view === 'chat' ? (
        <ChatView settings={settings} setSettings={setSettings} showTrace={showTrace} openSettings={() => setShowSettings(true)} />
      ) : (
        <CompareView settings={settings} openSettings={() => setShowSettings(true)} />
      )}

      {showSettings && <SettingsPanel settings={settings} setSettings={setSettings} onClose={() => setShowSettings(false)} />}
    </div>
  );
}

/* ---------------------------------- Chat ---------------------------------- */

function ChatView({
  settings,
  setSettings,
  showTrace,
  openSettings,
}: {
  settings: Settings;
  setSettings: (s: Settings) => void;
  showTrace: boolean;
  openSettings: () => void;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [trace, setTrace] = useState<TraceItem[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const provider = getProvider(settings.active);
  const config = settings.configs[settings.active];
  const ready = isReady(provider, config);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    if (!ready) {
      setError(`${provider.label} needs ${provider.needsKey ? 'an API key' : 'a model and base URL'}. Open Settings to add it.`);
      return;
    }
    setError('');
    setInput('');
    const history: Msg[] = [...messages, { role: 'user', text: q }];
    setMessages(history);
    setTrace((t) => [...t, { kind: 'question', text: q }]);
    setBusy(true);
    abort.current = new AbortController();
    try {
      await runAgent({
        provider,
        config,
        history,
        signal: abort.current.signal,
        onUpdate: setMessages,
        onTrace: (e) => setTrace((t) => [...t, e]),
      });
    } catch (err) {
      const e = err as Error;
      if (e.name !== 'AbortError') setError(e.message);
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  const resultsById = useMemo(() => {
    const map = new Map<string, ToolResult>();
    for (const m of messages) if (m.role === 'tool') for (const r of m.results) map.set(r.id, r);
    return map;
  }, [messages]);

  return (
    <main className={`chat-layout ${showTrace ? 'with-trace' : ''}`}>
      <section className="chat">
        <div className="provider-bar">
          <label>
            Thinking with
            <select value={settings.active} onChange={(e) => setSettings({ ...settings, active: e.target.value as ProviderId })}>
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                  {isReady(p, settings.configs[p.id]) ? '' : ' (needs setup)'}
                </option>
              ))}
            </select>
          </label>
          <span className="model-tag">{config.model || 'no model set'}</span>
          {messages.length > 0 && (
            <button
              className="link"
              onClick={() => {
                setMessages([]);
                setTrace([]);
                setError('');
              }}
            >
              New chat
            </button>
          )}
        </div>

        <div className="messages" aria-live="polite">
          {messages.length === 0 && (
            <div className="empty">
              <Logo size={72} />
              <h1>Ask Myth anything</h1>
              <p>
                One agent, many minds. Myth plans, calls tools, checks the results and answers, using Claude, ChatGPT, Gemini or a local model.
              </p>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
              {settings.active === 'demo' && (
                <p className="hint">
                  You&apos;re in offline demo mode. <button className="link" onClick={openSettings}>Add an API key</button> to use a real AI.
                </p>
              )}
            </div>
          )}

          {messages.map((m, i) => {
            if (m.role === 'user')
              return (
                <div key={i} className="msg user">
                  <div className="bubble">{m.text}</div>
                </div>
              );
            if (m.role === 'tool') return null;
            return (
              <div key={i} className="msg bot">
                <div className="avatar">
                  <Logo size={22} />
                </div>
                <div className="bot-body">
                  {m.toolCalls.length > 0 ? (
                    <>
                      {m.text && <div className="thought">{m.text}</div>}
                      {m.toolCalls.map((c) => {
                        const r = resultsById.get(c.id);
                        return (
                          <details key={c.id} className={`tool ${r?.isError ? 'err' : ''}`}>
                            <summary>
                              <span className="tool-icon">⚙</span>
                              <b>{c.name}</b>
                              <span className="args">{summariseArgs(c.args)}</span>
                              <span className="state">{r ? (r.isError ? 'failed' : 'done') : 'running…'}</span>
                            </summary>
                            {r && <pre>{r.output}</pre>}
                          </details>
                        );
                      })}
                    </>
                  ) : (
                    m.text && (
                      <div className="bubble">
                        <Markdown text={m.text} />
                      </div>
                    )
                  )}
                  {m.note && <div className="note">{m.note}</div>}
                  {m.by && m.toolCalls.length === 0 && (
                    <div className="by">
                      via {getProvider(m.by.provider).label} · {m.by.model}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {busy && (
            <div className="msg bot">
              <div className="avatar spin">
                <Logo size={22} />
              </div>
              <div className="typing">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
          {error && <div className="error">{error}</div>}
          <div ref={endRef} />
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            value={input}
            placeholder={`Message Myth (${provider.label})`}
            rows={1}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          {busy ? (
            <button type="button" className="stop" onClick={() => abort.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" disabled={!input.trim()}>
              Send
            </button>
          )}
        </form>
      </section>

      {showTrace && <TracePanel trace={trace} />}
    </main>
  );
}

function summariseArgs(args: Record<string, unknown>) {
  const s = Object.values(args)
    .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
    .join(', ');
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
}

/* ---------------------------------- Trace --------------------------------- */

function TracePanel({ trace }: { trace: TraceItem[] }) {
  const runs: { question: string; events: TraceEvent[] }[] = [];
  for (const e of trace) {
    if (e.kind === 'question') runs.push({ question: e.text, events: [] });
    else runs[runs.length - 1]?.events.push(e);
  }
  return (
    <aside className="trace" aria-label="Agent trace">
      <h2>Agent trace</h2>
      <p className="muted">Every step the agent took: each model call, the tools it chose, their results and timings.</p>
      {runs.length === 0 && <p className="muted">Ask something to see the loop run.</p>}
      {runs.map((run, ri) => {
        const modelCalls = run.events.filter((e) => e.kind === 'model').length;
        const toolCalls = run.events.filter((e) => e.kind === 'tool').length;
        const ms = run.events.reduce((a, e) => a + ('ms' in e ? e.ms : 0), 0);
        return (
          <div key={ri} className="run">
            <div className="run-q">“{run.question}”</div>
            <div className="run-stats">
              {modelCalls} model call{modelCalls === 1 ? '' : 's'} · {toolCalls} tool call{toolCalls === 1 ? '' : 's'} · {(ms / 1000).toFixed(1)}s
            </div>
            <ol>
              {run.events.map((e, i) => (
                <li key={i} className={`ev ${e.kind}`}>
                  {e.kind === 'model' && (
                    <>
                      <span className="ev-step">Step {e.step}</span> <b>Think</b> with {e.provider} <code>{e.model}</code>
                      <div className="ev-detail">
                        {e.toolCalls.length ? `decided to call ${e.toolCalls.join(', ')}` : e.stop === 'done' ? 'wrote the final answer' : `stopped: ${e.stop}`}
                        <span className="ms">{e.ms} ms</span>
                      </div>
                    </>
                  )}
                  {e.kind === 'tool' && (
                    <>
                      <span className="ev-step">Step {e.step}</span> <b>Act</b> <code>{e.name}</code>({summariseArgs(e.args)})
                      <div className="ev-detail">
                        {e.isError ? '✗ ' : '→ '}
                        {e.output.length > 120 ? `${e.output.slice(0, 117)}…` : e.output}
                        <span className="ms">{e.ms} ms</span>
                      </div>
                    </>
                  )}
                  {e.kind === 'error' && (
                    <>
                      <b>Error</b> <div className="ev-detail">{e.message}</div>
                    </>
                  )}
                </li>
              ))}
            </ol>
          </div>
        );
      })}
      <div className="tools-list">
        <h3>Tools Myth can use</h3>
        <ul>
          {TOOLS.map((t) => (
            <li key={t.spec.name}>
              <code>{t.spec.name}</code> {t.spec.description.split('.')[0]}.
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

/* --------------------------------- Compare -------------------------------- */

type CompareResult = { status: 'running' | 'done' | 'error'; text: string; ms: number; tools: string[]; steps: number };

function CompareView({ settings, openSettings }: { settings: Settings; openSettings: () => void }) {
  const readyIds = PROVIDERS.filter((p) => isReady(p, settings.configs[p.id])).map((p) => p.id);
  // Local models are opt-in here, since they only work when Ollama runs on this computer.
  const [picked, setPicked] = useState<ProviderId[]>(() => readyIds.filter((id) => id !== 'ollama' || settings.active === 'ollama'));
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Partial<Record<ProviderId, CompareResult>>>({});

  async function run() {
    const question = q.trim();
    if (!question) return;
    const ids = picked.filter((id) => readyIds.includes(id));
    setResults(Object.fromEntries(ids.map((id) => [id, { status: 'running', text: '', ms: 0, tools: [], steps: 0 }])));
    await Promise.all(
      ids.map(async (id) => {
        const t0 = performance.now();
        const tools: string[] = [];
        let steps = 0;
        try {
          const msgs = await runAgent({
            provider: getProvider(id),
            config: settings.configs[id],
            history: [{ role: 'user', text: question }],
            onTrace: (e) => {
              if (e.kind === 'tool') tools.push(e.name);
              if (e.kind === 'model') steps++;
            },
          });
          setResults((r) => ({ ...r, [id]: { status: 'done', text: finalText(msgs), ms: performance.now() - t0, tools, steps } }));
        } catch (err) {
          setResults((r) => ({ ...r, [id]: { status: 'error', text: (err as Error).message, ms: performance.now() - t0, tools, steps } }));
        }
      }),
    );
  }

  return (
    <main className="compare">
      <h1>Ask several AIs at once</h1>
      <p className="muted">
        The same agent and tools, different brains. Compare answers, speed and how each model chose to use tools.{' '}
        {readyIds.length < 3 && (
          <button className="link" onClick={openSettings}>
            Add more API keys
          </button>
        )}
      </p>
      <div className="pickers">
        {PROVIDERS.map((p) => {
          const ok = readyIds.includes(p.id);
          return (
            <label key={p.id} className={ok ? '' : 'disabled'}>
              <input
                type="checkbox"
                disabled={!ok}
                checked={ok && picked.includes(p.id)}
                onChange={(e) => setPicked((cur) => (e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id)))}
              />
              {p.label}
            </label>
          );
        })}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <textarea value={q} rows={2} placeholder="For example: What is 17% of 2,340, and who invented the percent sign?" onChange={(e) => setQ(e.target.value)} />
        <button type="submit" disabled={!q.trim()}>
          Compare
        </button>
      </form>
      <div className="cards">
        {(Object.keys(results) as ProviderId[]).map((id) => {
          const r = results[id]!;
          const p = getProvider(id);
          return (
            <article key={id} className={`card ${r.status}`}>
              <header>
                <b>{p.label}</b>
                <code>{settings.configs[id].model}</code>
              </header>
              {r.status === 'running' ? (
                <div className="typing">
                  <span />
                  <span />
                  <span />
                </div>
              ) : (
                <Markdown text={r.text || '(no answer)'} />
              )}
              {r.status !== 'running' && (
                <footer>
                  {(r.ms / 1000).toFixed(1)}s · {r.steps} step{r.steps === 1 ? '' : 's'} · {r.tools.length ? `tools: ${r.tools.join(', ')}` : 'no tools'}
                </footer>
              )}
            </article>
          );
        })}
      </div>
    </main>
  );
}

/* --------------------------------- Settings ------------------------------- */

function SettingsPanel({ settings, setSettings, onClose }: { settings: Settings; setSettings: (s: Settings) => void; onClose: () => void }) {
  const update = (id: ProviderId, patch: Partial<Settings['configs'][ProviderId]>) =>
    setSettings({ ...settings, configs: { ...settings.configs, [id]: { ...settings.configs[id], ...patch } } });

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Settings" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>AI providers</h2>
          <button className="ghost" onClick={onClose}>
            Done
          </button>
        </header>
        <p className="privacy">
          🔒 Your keys are saved only in this browser and are sent only to the provider they belong to. Myth has no server. Use a key with a spending
          limit, and don&apos;t enter keys on a shared computer.
        </p>
        {PROVIDERS.filter((p) => p.id !== 'demo').map((p) => {
          const c = settings.configs[p.id];
          return (
            <fieldset key={p.id}>
              <legend>
                {p.label} {isReady(p, c) ? <span className="ok">ready</span> : null}
              </legend>
              <p className="muted">{p.blurb}</p>
              {p.needsKey && (
                <label>
                  API key{' '}
                  {p.keyHelpUrl && (
                    <a href={p.keyHelpUrl} target="_blank" rel="noreferrer">
                      get one
                    </a>
                  )}
                  <input type="password" autoComplete="off" value={c.apiKey ?? ''} placeholder="Paste key" onChange={(e) => update(p.id, { apiKey: e.target.value.trim() })} />
                </label>
              )}
              <label>
                Model
                <input value={c.model} placeholder="model id" onChange={(e) => update(p.id, { model: e.target.value.trim() })} />
              </label>
              {p.defaultBaseUrl !== undefined && (
                <label>
                  Base URL
                  <input value={c.baseUrl ?? ''} placeholder="https://…/v1" onChange={(e) => update(p.id, { baseUrl: e.target.value.trim() })} />
                </label>
              )}
            </fieldset>
          );
        })}
        <button
          className="danger"
          onClick={() => {
            const fresh = defaultSettings();
            setSettings(fresh);
          }}
        >
          Forget all keys and reset
        </button>
      </div>
    </div>
  );
}
