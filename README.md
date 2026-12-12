# Myth: one agent, many minds

**Myth** is an AI agent that runs in the browser. It plans, calls tools, checks what the tools return, and answers. It can do the thinking with **Claude, ChatGPT, Gemini, a local model through Ollama, or any OpenAI-compatible API** (Groq, Mistral, DeepSeek, OpenRouter and others). Every step of the agent loop is shown live in a **trace view**, and **Compare mode** sends one question to several AIs side by side.

> Built by Tansin Habib as a portfolio project to show agentic AI engineering: a hand-written tool-calling loop, one tool layer shared by every provider, and an honest look at how each model plans.

![Myth answering with tools, with the agent trace open](docs/02-agent-trace.png)

## Try it

- **Live demo:** https://tansinhabib26.github.io/myth-ai/
- Works straight away in **demo mode** (a tiny offline brain, no key needed), so anyone can watch the loop run.
- Open **Settings** and paste your own API key to switch to a real AI. Keys stay in your browser (see [Security](#security)).

## What it shows

| Agentic skill | Where to look |
| --- | --- |
| A tool-calling agent loop (think, act, observe, repeat) with a step limit, cancel button and error recovery | [`src/agent/loop.ts`](src/agent/loop.ts) |
| One provider-neutral message format translated to four different APIs | [`src/providers/`](src/providers) |
| Tool design: JSON-schema tools, safe execution, errors returned to the model instead of crashing | [`src/agent/tools.ts`](src/agent/tools.ts), [`src/agent/calc.ts`](src/agent/calc.ts) |
| Observability: a per-step trace with model calls, tool calls, arguments, results and timings | Trace panel in [`src/App.tsx`](src/App.tsx) |
| Model comparison: the same agent and tools with different "brains", run in parallel | Compare tab |
| Provider-specific details done properly: Claude adaptive thinking and refusal fallback, replaying Claude thinking blocks and Gemini thought signatures unchanged | [`anthropic.ts`](src/providers/anthropic.ts), [`gemini.ts`](src/providers/gemini.ts) |
| Tests for the loop, the tools and every message converter, plus a mocked browser run | `src/**/*.test.ts`, [`e2e/browser-check.cjs`](e2e/browser-check.cjs) |

## How the agent works

```mermaid
flowchart LR
    U[User question] --> L{Agent loop}
    L -->|history + tool schemas| P[Provider adapter]
    P -->|Claude / OpenAI / Gemini / Ollama API| M((Model))
    M -->|text or tool calls| P
    P --> L
    L -->|tool calls| T[Tools: calculator, Wikipedia, time, notes]
    T -->|results| L
    L -->|final answer| U
    L -. every step .-> R[Trace view]
```

1. The user's question is added to a **provider-neutral history** (`user`, `assistant` with tool calls, `tool` results).
2. The loop sends that history and the tool schemas to the chosen **provider adapter**, which converts it into that API's format (Claude Messages, OpenAI Chat Completions, Gemini `generateContent`).
3. If the model asks for tools, Myth runs them (in parallel when there are several), adds the results to the history and asks again.
4. When the model answers without a tool call, the loop stops. A step limit (8) stops runaway loops, and a **Stop** button cancels at any time.
5. Every model call and tool call is reported to the **trace view** with its timing.

Because the history is neutral, you can **switch AI in the middle of a conversation**: Claude can start a task and Gemini can finish it.

### Tools

| Tool | What it does |
| --- | --- |
| `calculator` | Exact maths with a hand-written parser (no `eval`): `+ - * / % ^`, brackets, `sqrt`, `sin`, `log`, `pi`… |
| `wikipedia_search` | Looks up facts and returns short summaries with links |
| `get_current_time` | Current date and time in any time zone |
| `save_note` / `list_notes` | A small notebook saved on your device |

Adding a tool is one object in `src/agent/tools.ts`: a name, a description, a JSON schema and a `run` function. Every provider picks it up automatically.

## Providers

| Provider | Default model | Notes |
| --- | --- | --- |
| Claude (Anthropic) | `claude-opus-5-5` | Official SDK, adaptive thinking, server-side refusal fallback turned on |
| ChatGPT (OpenAI) | `gpt-6.3-astra` | Chat Completions with function tools |
| Gemini (Google) | `gemini-3.8-flash` | `generateContent` with function declarations |
| Ollama (local) | `qwen3` | Free models on your own computer, through Ollama's OpenAI-compatible API |
| Any OpenAI-compatible | you choose | Set the base URL and model for Groq, Mistral, DeepSeek, OpenRouter… |

Model names can be changed in Settings.

![Compare mode: one question, four AIs](docs/04-compare.png)

## Security

Myth is a static site with **no server**, so it never sees your keys.

- Keys are saved in your browser's local storage and sent **only** to the provider they belong to.
- Use a key with a **spending limit**, and don't paste keys on a shared computer. **Forget all keys** in Settings removes them.
- Nothing secret is in this repository or in the built site.
- For a public product you would put the keys behind a small server or proxy instead; the provider adapters are already separated so that move is small.

To use **Ollama** from the live site, start it with `OLLAMA_ORIGINS` allowing the site's address, for example `OLLAMA_ORIGINS=https://tansinhabib26.github.io ollama serve`.

## Run it yourself

```bash
git clone https://github.com/tansinhabib26/myth-ai.git
cd myth-ai
npm install
npm run dev        # open the printed localhost link
npm test           # unit tests
npm run build      # production build in dist/
```

Browser check and screenshots (uses mocked AI replies, no keys needed):

```bash
npm run build && npx vite preview &
node e2e/browser-check.cjs
```

## Tech

React 19, TypeScript, Vite, `@anthropic-ai/sdk` (loaded only when Claude is used), Vitest, Playwright, GitHub Actions (tests on every push, deploy to GitHub Pages from `main`).

## Screenshots

| Phone | Settings |
| --- | --- |
| ![Myth on a phone](docs/06-phone.png) | ![Provider settings](docs/05-settings.png) |

The answers from Claude, ChatGPT and Gemini in these screenshots come from the automated browser test, which uses mocked API replies.

## Licence

MIT. Myth is an original project. Claude, ChatGPT, Gemini and Ollama are trademarks of their owners and are used here only to name the APIs Myth can connect to.
