import "server-only";
import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import { createClaimExtractor } from "./claim-extraction.mjs";
import { createEvidenceComparator } from "./evidence-comparison.mjs";
import { createKeyFailoverGenerate, createKeyFailoverState, parseGeminiKeys } from "./gemini-keys.mjs";

const apiKeys = parseGeminiKeys(process.env);
const primaryApiKey = apiKeys[0];
const sharedKeyCooldowns = createKeyFailoverState();
const clients = new Map<string, GoogleGenAI>();

function getClient(apiKey: string) {
  let client = clients.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      vertexai: false,
      httpOptions: { retryOptions: { attempts: 1 } },
    });
    clients.set(apiKey, client);
  }
  return client;
}

function createGenerate(timeoutMs: number) {
  return createKeyFailoverGenerate({
    keys: apiKeys,
    timeoutMs,
    state: sharedKeyCooldowns,
    onFailover: ({ fromIndex, toIndex, status }) => {
      const code = Number.isInteger(status) && status > 0 ? String(status) : "network";
      console.warn(`cekfakta_check:gemini:failover_${fromIndex}_to_${toIndex}_${code}`);
    },
    invoke: async ({ apiKey, request, timeoutMs: attemptTimeout }) => {
      const params = request as GenerateContentParameters;
      const response = await getClient(apiKey).models.generateContent({
        ...params,
        config: {
          ...params.config,
          httpOptions: {
            ...params.config?.httpOptions,
            timeout: attemptTimeout,
            retryOptions: { attempts: 1 },
          },
        },
      });
      const finish = response.candidates?.[0]?.finishReason;
      if (finish && finish !== "STOP") {
        const reason = ["MAX_TOKENS", "SAFETY", "RECITATION", "OTHER"].includes(finish) ? finish.toLowerCase() : "unavailable";
        console.warn(`cekfakta_check:analysis:${reason}`);
      }
      return { text: response.text };
    },
  });
}

// No implicit model fallback: model availability/quota must be checked explicitly.
export const extractCandidateClaim = createClaimExtractor({
  enabled: process.env.GEMINI_ANALYSIS_ENABLED === "true",
  apiKey: primaryApiKey, model: process.env.GEMINI_MODEL,
  timeoutMs: 12000,
  wholeTextFallback: true,
  includeSearchQuery: process.env.WEB_SEARCH_ENABLED === "true",
  generate: createGenerate(12000),
});

export const compareClaimWithEvidence = createEvidenceComparator({
  enabled: process.env.GEMINI_ANALYSIS_ENABLED === "true",
  apiKey: primaryApiKey, model: process.env.GEMINI_MODEL,
  timeoutMs: 30000,
  generate: createGenerate(30000),
});
