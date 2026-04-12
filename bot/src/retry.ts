export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  label?: string;
}

export async function fetchWithRetry(
  input: RequestInfo,
  init: RequestInit = {},
  opts: RetryOptions = {},
): Promise<Response> {
  const attempts = opts.attempts ?? 3;
  const baseDelay = opts.baseDelayMs ?? 500;
  const label = opts.label ?? "fetch";

  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const resp = await fetch(input, init);
      if (resp.status === 429 || (resp.status >= 500 && resp.status < 600)) {
        lastErr = new Error(`${label} transient ${resp.status}`);
        if (i < attempts - 1) { await sleep(baseDelay * 2 ** i); continue; }
        return resp;
      }
      return resp;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) { await sleep(baseDelay * 2 ** i); continue; }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`${label} failed`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
