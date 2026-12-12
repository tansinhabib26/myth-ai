let counter = 0;

export function newId(prefix = 'call'): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter}`;
}

/** Tool-call ids must be simple across providers (Claude only allows letters, digits, _ and -). */
export function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_') || newId();
}

export async function postJson(url: string, body: unknown, headers: Record<string, string>, signal?: AbortSignal) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    const host = new URL(url).host;
    throw new Error(
      host.startsWith('localhost') || host.startsWith('127.')
        ? `Couldn't reach ${host}. Is Ollama running, with OLLAMA_ORIGINS allowing this site?`
        : `Couldn't reach ${host}. Check your connection, the base URL, and that this provider allows browser requests.`,
    );
  }
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const err = data as { error?: { message?: string } | string } | undefined;
    const msg = typeof err?.error === 'string' ? err.error : err?.error?.message;
    throw new Error(`${res.status}: ${msg ?? (text.slice(0, 200) || res.statusText)}`);
  }
  return data;
}
