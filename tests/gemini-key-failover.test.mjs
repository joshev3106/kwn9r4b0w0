import test from "node:test";
import assert from "node:assert/strict";
import {
  createKeyFailoverGenerate,
  createKeyFailoverState,
  parseGeminiKeys,
} from "../src/lib/analysis/gemini-keys.mjs";

test("parseGeminiKeys trims, drops empty entries, deduplicates, and preserves 1->2->3 order", () => {
  assert.deepEqual(parseGeminiKeys({}), []);
  assert.deepEqual(
    parseGeminiKeys({
      GEMINI_API_KEY: "  key-1  ",
      GEMINI_API_KEY_2: "",
      GEMINI_API_KEY_3: "key-3",
    }),
    ["key-1", "key-3"],
  );
  assert.deepEqual(
    parseGeminiKeys({
      GEMINI_API_KEY: "key-1",
      GEMINI_API_KEY_2: "key-1",
      GEMINI_API_KEY_3: "key-2",
    }),
    ["key-1", "key-2"],
  );
});

test("failover moves from 429 key 1 to key 2 and skips cooling-down key 1 on subsequent calls", async () => {
  let clock = 1000;
  const called = [];
  const failovers = [];
  const state = createKeyFailoverState();
  const generate = createKeyFailoverGenerate({
    keys: ["KEY_ONE", "KEY_TWO"],
    timeoutMs: 15000,
    state,
    now: () => clock,
    onFailover: info => failovers.push(info),
    invoke: async ({ apiKey }) => {
      called.push(apiKey);
      if (apiKey === "KEY_ONE") {
        const err = new Error("rate_limited");
        err.status = 429;
        throw err;
      }
      return { text: '{"ok":true}' };
    },
  });

  const first = await generate({ contents: "a" });
  assert.equal(first.text, '{"ok":true}');
  assert.deepEqual(called, ["KEY_ONE", "KEY_TWO"]);
  assert.deepEqual(failovers, [{ fromIndex: 1, toIndex: 2, status: 429 }]);

  clock += 10000; // Still inside 60s cooldown for key 1.
  const second = await generate({ contents: "b" });
  assert.equal(second.text, '{"ok":true}');
  assert.deepEqual(called, ["KEY_ONE", "KEY_TWO", "KEY_TWO"]);

  clock += 60000; // Cooldown expired: key 1 is tried first again.
  await generate({ contents: "c" });
  assert.deepEqual(called, ["KEY_ONE", "KEY_TWO", "KEY_TWO", "KEY_ONE", "KEY_TWO"]);
});

test("chained failover across 3 keys (429 -> 403 -> key 3 success) and shared cooldown state across stages", async () => {
  const clock = 5000;
  const state = createKeyFailoverState();
  const extractCalls = [];
  const compareCalls = [];

  const extractGen = createKeyFailoverGenerate({
    keys: ["K1", "K2", "K3"],
    timeoutMs: 15000,
    state,
    now: () => clock,
    invoke: async ({ apiKey }) => {
      extractCalls.push(apiKey);
      if (apiKey === "K1") throw Object.assign(new Error("429"), { status: 429 });
      if (apiKey === "K2") throw Object.assign(new Error("403"), { status: 403 });
      return { text: "extracted" };
    },
  });

  const compareGen = createKeyFailoverGenerate({
    keys: ["K1", "K2", "K3"],
    timeoutMs: 35000,
    state,
    now: () => clock,
    invoke: async ({ apiKey }) => {
      compareCalls.push(apiKey);
      return { text: "compared" };
    },
  });

  assert.equal((await extractGen({})).text, "extracted");
  assert.deepEqual(extractCalls, ["K1", "K2", "K3"]);
  // Shared cooldown state skips K1 (429) and K2 (403) immediately in compare stage.
  assert.equal((await compareGen({})).text, "compared");
  assert.deepEqual(compareCalls, ["K3"]);
});

test("400 and 404 do not trigger failover to backup keys", async () => {
  for (const status of [400, 404]) {
    const called = [];
    const generate = createKeyFailoverGenerate({
      keys: ["K1", "K2"],
      timeoutMs: 15000,
      invoke: async ({ apiKey }) => {
        called.push(apiKey);
        throw Object.assign(new Error(`err_${status}`), { status });
      },
    });
    await assert.rejects(generate({}), err => err.status === status);
    assert.deepEqual(called, ["K1"]);
  }
});

test("when all keys fail with 429, throws 429 and next call within cooldown probes earliest expiring key once", async () => {
  let clock = 1000;
  const state = createKeyFailoverState();
  const called = [];
  const generate = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    state,
    now: () => clock,
    invoke: async ({ apiKey }) => {
      called.push(apiKey);
      throw Object.assign(new Error("quota"), { status: 429 });
    },
  });

  await assert.rejects(generate({}), err => err.status === 429);
  assert.deepEqual(called, ["K1", "K2"]);

  clock += 1000;
  await assert.rejects(generate({}), err => err.status === 429);
  assert.equal(called.length, 3);
});

test("stops failover immediately when AbortSignal is aborted or remaining time budget <= 2000ms", async () => {
  const controller = new AbortController();
  const abortedCalls = [];
  const abortedGen = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    invoke: async ({ apiKey }) => {
      abortedCalls.push(apiKey);
      controller.abort();
      throw Object.assign(new Error("429"), { status: 429 });
    },
  });
  await assert.rejects(abortedGen({ config: { abortSignal: controller.signal } }), err => err.status === 429);
  assert.deepEqual(abortedCalls, ["K1"]);

  let clock = 0;
  const budgetCalls = [];
  const budgetGen = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 5000,
    now: () => clock,
    invoke: async ({ apiKey }) => {
      budgetCalls.push(apiKey);
      clock += 3500; // Only 1500ms remaining (< 2000ms threshold).
      throw Object.assign(new Error("503"), { status: 503 });
    },
  });
  await assert.rejects(budgetGen({}), err => err.status === 503);
  assert.deepEqual(budgetCalls, ["K1"]);
});

test("single-key configuration preserves 1x retry with delay on 429/503", async () => {
  let attempts = 0;
  const waited = [];
  const generate = createKeyFailoverGenerate({
    keys: ["ONLY_KEY"],
    timeoutMs: 15000,
    wait: async ms => {
      waited.push(ms);
      return true;
    },
    invoke: async () => {
      attempts++;
      if (attempts === 1) throw Object.assign(new Error("503"), { status: 503 });
      return { text: "recovered" };
    },
  });

  const res = await generate({});
  assert.equal(res.text, "recovered");
  assert.equal(attempts, 2);
  assert.deepEqual(waited, [1500]);
});

test("401 sets 5-minute auth cooldown and expires properly", async () => {
  let clock = 1000;
  const called = [];
  const state = createKeyFailoverState();
  const generate = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    state,
    now: () => clock,
    invoke: async ({ apiKey }) => {
      called.push(apiKey);
      if (apiKey === "K1" && clock < 301000) {
        throw Object.assign(new Error("unauthorized"), { status: 401 });
      }
      return { text: apiKey };
    },
  });

  assert.equal((await generate({})).text, "K2");
  clock += 299999; // Still inside 300s cooldown.
  assert.equal((await generate({})).text, "K2");
  clock += 1; // 300000ms elapsed: K1 tried again and succeeds.
  assert.equal((await generate({})).text, "K1");
  assert.deepEqual(called, ["K1", "K2", "K2", "K1"]);
});

test("5xx fails over across keys without cooldown, and single-key 429 retries once", async () => {
  const called = [];
  const state = createKeyFailoverState();
  const multi = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    state,
    invoke: async ({ apiKey }) => {
      called.push(apiKey);
      if (apiKey === "K1") throw Object.assign(new Error("503"), { status: 503 });
      return { text: "ok" };
    },
  });
  assert.equal((await multi({})).text, "ok");
  assert.equal(state.size, 0);
  assert.deepEqual(called, ["K1", "K2"]);

  let singleAttempts = 0;
  const single = createKeyFailoverGenerate({
    keys: ["ONLY"],
    timeoutMs: 15000,
    wait: async () => true,
    invoke: async () => {
      singleAttempts++;
      if (singleAttempts === 1) throw Object.assign(new Error("429"), { status: 429 });
      return { text: "ok_429" };
    },
  });
  assert.equal((await single({})).text, "ok_429");
  assert.equal(singleAttempts, 2);
});

test("1 ready key of 3 retries 1x on 503 but does not retry on 429", async () => {
  const clock = 10000;
  const state = createKeyFailoverState();
  state.set(0, { until: clock + 60000, kind: "rate_limit" });
  state.set(1, { until: clock + 60000, kind: "rate_limit" });
  let attempts = 0;
  const generate503 = createKeyFailoverGenerate({
    keys: ["K1", "K2", "K3"],
    timeoutMs: 15000,
    state,
    now: () => clock,
    wait: async () => true,
    invoke: async ({ apiKey }) => {
      attempts++;
      assert.equal(apiKey, "K3");
      if (attempts === 1) throw Object.assign(new Error("503"), { status: 503 });
      return { text: "recovered_k3" };
    },
  });
  assert.equal((await generate503({})).text, "recovered_k3");
  assert.equal(attempts, 2);

  let attempts429 = 0;
  const generate429 = createKeyFailoverGenerate({
    keys: ["K1", "K2", "K3"],
    timeoutMs: 15000,
    state,
    now: () => clock,
    wait: async () => true,
    invoke: async () => {
      attempts429++;
      throw Object.assign(new Error("429"), { status: 429 });
    },
  });
  await assert.rejects(generate429({}), err => err.status === 429);
  assert.equal(attempts429, 1);
});

test("pre-aborted AbortSignal throws an Error, not undefined", async () => {
  const controller = new AbortController();
  controller.abort(new Error("cancelled_by_caller"));
  const generate = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    invoke: async () => { throw new Error("must not run"); },
  });
  await assert.rejects(generate({ config: { abortSignal: controller.signal } }), err => err instanceof Error);
});

test("all-cooldown probe prefers 429 over 401/403 and clears cooldown on success", async () => {
  const clock = 1000;
  const state = createKeyFailoverState();
  // Key 1 (index 0) is auth-failed expiring sooner; Key 2 (index 1) is 429 expiring later.
  state.set(0, { until: clock + 10000, kind: "auth" });
  state.set(1, { until: clock + 50000, kind: "rate_limit" });
  const called = [];
  const generate = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    state,
    now: () => clock,
    invoke: async ({ apiKey }) => {
      called.push(apiKey);
      return { text: apiKey };
    },
  });
  assert.equal((await generate({})).text, "K2");
  assert.deepEqual(called, ["K2"]);
  assert.equal(state.has(1), false);
});

test("transient network errors failover without cooldown and callOptions clamps timeoutMs", async () => {
  const timeouts = [];
  const state = createKeyFailoverState();
  const generate = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 35000,
    state,
    now: () => 5000,
    invoke: async ({ apiKey, timeoutMs }) => {
      timeouts.push(timeoutMs);
      if (apiKey === "K1") throw new TypeError("fetch failed");
      return { text: "ok" };
    },
  });
  assert.equal((await generate({}, { timeoutMs: 12000 })).text, "ok");
  assert.equal(state.size, 0);
  assert.deepEqual(timeouts, [12000, 12000]);
});

test("multi-key 503 failover across all keys waits 1500ms and retries last key once; skips retry when budget <= 5000ms", async () => {
  const called = [];
  const waited = [];
  const state = createKeyFailoverState();
  const generate = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    state,
    wait: async ms => {
      waited.push(ms);
      return true;
    },
    invoke: async ({ apiKey }) => {
      called.push(apiKey);
      if (called.length <= 2) throw Object.assign(new Error("503"), { status: 503 });
      return { text: "recovered_multi_503" };
    },
  });
  assert.equal((await generate({})).text, "recovered_multi_503");
  assert.deepEqual(called, ["K1", "K2", "K2"]);
  assert.deepEqual(waited, [1500]);

  let clock = 0;
  const lowBudgetCalls = [];
  const lowBudget = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 10000,
    now: () => clock,
    wait: async () => { throw new Error("must not wait"); },
    invoke: async ({ apiKey }) => {
      lowBudgetCalls.push(apiKey);
      clock += 3000; // After K2 fails, 4000ms left (<= 5000ms threshold).
      throw Object.assign(new Error("503"), { status: 503 });
    },
  });
  await assert.rejects(lowBudget({}), err => err.status === 503);
  assert.deepEqual(lowBudgetCalls, ["K1", "K2"]);
});

test("retry failure with 429 or 403 records cooldown in state", async () => {
  let clock = 1000;
  const state429 = createKeyFailoverState();
  const calls429 = [];
  const gen429 = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    state: state429,
    now: () => clock,
    wait: async () => true,
    invoke: async ({ apiKey }) => {
      calls429.push(apiKey);
      if (calls429.length <= 2) throw Object.assign(new Error("503"), { status: 503 });
      if (calls429.length === 3) throw Object.assign(new Error("429"), { status: 429 });
      return { text: apiKey };
    },
  });
  await assert.rejects(gen429({}), err => err.status === 429);
  assert.equal(state429.get(1)?.kind, "rate_limit");
  assert.equal((await gen429({})).text, "K1");

  const state403 = createKeyFailoverState();
  const calls403 = [];
  const gen403 = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    state: state403,
    now: () => clock,
    wait: async () => true,
    invoke: async ({ apiKey }) => {
      calls403.push(apiKey);
      if (calls403.length <= 2) throw Object.assign(new Error("503"), { status: 503 });
      if (calls403.length === 3) throw Object.assign(new Error("403"), { status: 403 });
      return { text: apiKey };
    },
  });
  await assert.rejects(gen403({}), err => err.status === 403);
  assert.equal(state403.get(1)?.kind, "auth");
  assert.equal((await gen403({})).text, "K1");
});

test("non-network programming TypeError fails immediately without failover or retry", async () => {
  const called = [];
  const generate = createKeyFailoverGenerate({
    keys: ["K1", "K2"],
    timeoutMs: 15000,
    wait: async () => { throw new Error("must not wait"); },
    invoke: async ({ apiKey }) => {
      called.push(apiKey);
      throw new TypeError("Cannot read properties of undefined (reading 'text')");
    },
  });
  await assert.rejects(generate({}), err => err instanceof TypeError);
  assert.deepEqual(called, ["K1"]);
});
