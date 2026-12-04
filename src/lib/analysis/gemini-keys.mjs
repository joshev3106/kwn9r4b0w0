const FAILOVER_STATUSES = new Set([429, 401, 403, 500, 502, 503, 504]);
const RETRYABLE_SINGLE_KEY = new Set([429, 500, 502, 503, 504]);
const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNREFUSED", "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_SOCKET",
]);

function getCooldown(state, idx) {
  const entry = state.get(idx);
  if (typeof entry === "number") return { until: entry, kind: "rate_limit" };
  if (entry && typeof entry === "object" && Number.isFinite(entry.until)) {
    return { until: entry.until, kind: entry.kind === "auth" ? "auth" : "rate_limit" };
  }
  return { until: 0, kind: "rate_limit" };
}

function isTransientNetworkError(error, signal) {
  if (!error || typeof error !== "object" || typeof error.status === "number") return false;
  if (signal?.aborted || error.name === "AbortError") return false;
  if (error instanceof TypeError && /fetch|network|socket/i.test(String(error.message || ""))) return true;
  const code = error.code ?? error.cause?.code;
  if (typeof code === "string" && TRANSIENT_NETWORK_CODES.has(code)) return true;
  return /fetch failed|network|socket|econnreset|etimedout/i.test(String(error.message || ""));
}

/** Read ordered, deduplicated Gemini API keys from server environment variables. */
export function parseGeminiKeys(env = process.env) {
  const seen = new Set();
  const keys = [];
  for (const name of ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3"]) {
    const raw = env?.[name];
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    keys.push(trimmed);
  }
  return keys;
}

/** Shared in-memory cooldown map (0-based key index -> cooldown entry or expiry epoch ms). */
export function createKeyFailoverState() {
  return new Map();
}

function waitRetryDelay(ms, signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Create a server-side generate wrapper with ordered multi-key failover and cooldowns.
 * @param {{
 *   keys: string[],
 *   invoke: (params: { apiKey: string, keyIndex: number, request: any, timeoutMs: number }) => Promise<{ text?: string }>,
 *   timeoutMs: number,
 *   state?: Map<number, number | { until: number, kind: string }>,
 *   now?: () => number,
 *   wait?: (ms: number, signal?: AbortSignal) => Promise<boolean>,
 *   onFailover?: (info: { fromIndex: number, toIndex: number, status: number }) => void,
 *   rateLimitCooldownMs?: number,
 *   authCooldownMs?: number,
 * }} options
 */
export function createKeyFailoverGenerate({
  keys,
  invoke,
  timeoutMs,
  state = createKeyFailoverState(),
  now = () => Date.now(),
  wait = waitRetryDelay,
  onFailover,
  rateLimitCooldownMs = 60000,
  authCooldownMs = 300000,
}) {
  return async function generate(request, callOptions = {}) {
    if (!Array.isArray(keys) || keys.length === 0) {
      throw new Error("gemini_not_configured");
    }
    const effectiveTimeoutMs = Number.isInteger(callOptions?.timeoutMs) && callOptions.timeoutMs > 0
      ? Math.min(timeoutMs, callOptions.timeoutMs)
      : timeoutMs;
    const startedAt = now();
    const signal = request?.config?.abortSignal;
    if (signal?.aborted) {
      throw signal.reason ?? new Error("aborted");
    }
    const current = now();
    const ready = [];
    for (let i = 0; i < keys.length; i++) {
      if (getCooldown(state, i).until <= current) ready.push(i);
    }
    let candidates = ready;
    if (!candidates.length) {
      let best = 0;
      let bestCooldown = getCooldown(state, 0);
      for (let i = 1; i < keys.length; i++) {
        const cd = getCooldown(state, i);
        const bestIsAuth = bestCooldown.kind === "auth";
        const cdIsAuth = cd.kind === "auth";
        if ((bestIsAuth && !cdIsAuth) || (bestIsAuth === cdIsAuth && cd.until < bestCooldown.until)) {
          bestCooldown = cd;
          best = i;
        }
      }
      candidates = [best];
    }

    let lastError;
    for (let pos = 0; pos < candidates.length; pos++) {
      const idx = candidates[pos];
      const remaining = effectiveTimeoutMs - (now() - startedAt);
      if (signal?.aborted) {
        throw lastError ?? signal.reason ?? new Error("aborted");
      }
      if (pos > 0 && remaining <= 2000) {
        throw lastError ?? new Error("model_timeout");
      }
      const attemptTimeout = pos === 0 ? effectiveTimeoutMs : remaining;
      try {
        const result = await invoke({ apiKey: keys[idx], keyIndex: idx, request, timeoutMs: attemptTimeout });
        state.delete(idx);
        return result;
      } catch (error) {
        lastError = error;
        const status = error?.status;
        if (status === 429) state.set(idx, { until: now() + rateLimitCooldownMs, kind: "rate_limit" });
        else if (status === 401 || status === 403) state.set(idx, { until: now() + authCooldownMs, kind: "auth" });

        const transientNet = isTransientNetworkError(error, signal);
        if ((!transientNet && (typeof status !== "number" || !FAILOVER_STATUSES.has(status))) || signal?.aborted) {
          throw error;
        }

        if (pos < candidates.length - 1) {
          const nextRemaining = effectiveTimeoutMs - (now() - startedAt);
          if (nextRemaining <= 2000) throw error;
          onFailover?.({ fromIndex: idx + 1, toIndex: candidates[pos + 1] + 1, status: typeof status === "number" ? status : 0 });
          continue;
        }

        const allowRetry = pos === candidates.length - 1 && (
          transientNet
          || (RETRYABLE_SINGLE_KEY.has(status) && status !== 429)
          || (candidates.length === 1 && keys.length === 1 && status === 429)
        );
        if (allowRetry) {
          const retryBudget = effectiveTimeoutMs - (now() - startedAt);
          if (retryBudget <= 5000) throw error;
          const proceeded = await wait(1500, signal);
          const retryTimeout = effectiveTimeoutMs - (now() - startedAt);
          if (!proceeded || signal?.aborted || retryTimeout <= 1000) throw error;
          try {
            const retried = await invoke({ apiKey: keys[idx], keyIndex: idx, request, timeoutMs: retryTimeout });
            state.delete(idx);
            return retried;
          } catch (retryError) {
            const retryStatus = retryError?.status;
            if (retryStatus === 429) state.set(idx, { until: now() + rateLimitCooldownMs, kind: "rate_limit" });
            else if (retryStatus === 401 || retryStatus === 403) state.set(idx, { until: now() + authCooldownMs, kind: "auth" });
            throw retryError;
          }
        }

        throw error;
      }
    }
    throw lastError ?? new Error("model_unavailable");
  };
}
