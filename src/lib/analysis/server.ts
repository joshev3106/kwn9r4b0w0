import "server-only";
import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import { createEvidenceAnalyzer } from "./evidence-analysis.mjs";
import { createClaimExtractor } from "./claim-extraction.mjs";
import { createClaimReviewPipeline } from "./claim-pipeline.mjs";
import { createTavilySearch } from "@/lib/evidence/tavily-search.mjs";
import { retrieveSubmittedArticle } from "@/lib/ingestion/server";
import { getAdminAccess } from "@/lib/admin-auth";
import { createEvidenceComparator } from "./evidence-comparison.mjs";

const apiKey = process.env.GEMINI_API_KEY;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function waitRetryDelay(ms: number, signal?: AbortSignal): Promise<boolean> {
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

function createGenerate(timeoutMs: number) {
  return async function generate(request: object) {
    const startedAt = Date.now();
    const signal = (request as { config?: { abortSignal?: AbortSignal } })?.config?.abortSignal;
    const attempt = async (attemptTimeout: number) => {
      const client = new GoogleGenAI({ apiKey, vertexai: false, httpOptions: { timeout: attemptTimeout, retryOptions: { attempts: 1 } } });
      const response = await client.models.generateContent(request as GenerateContentParameters);
      const finish = response.candidates?.[0]?.finishReason;
      if (finish && finish !== "STOP") {
        const reason = ["MAX_TOKENS", "SAFETY", "RECITATION", "OTHER"].includes(finish) ? finish.toLowerCase() : "unavailable";
        console.warn(`cekfakta_check:analysis:${reason}`);
      }
      return { text: response.text };
    };
    try {
      return await attempt(timeoutMs);
    } catch (error) {
      const status = (error as { status?: unknown })?.status;
      const remaining = timeoutMs - (Date.now() - startedAt);
      if (typeof status !== "number" || !RETRYABLE_STATUSES.has(status) || signal?.aborted || remaining <= 5000) {
        throw error;
      }
      const proceeded = await waitRetryDelay(1500, signal);
      const retryTimeout = timeoutMs - (Date.now() - startedAt);
      if (!proceeded || signal?.aborted || retryTimeout <= 1000) throw error;
      return attempt(retryTimeout);
    }
  };
}

// No implicit model fallback: model availability/quota must be checked explicitly.
export const analyzeClaimFromMetadata = createEvidenceAnalyzer({
  enabled: process.env.GEMINI_ANALYSIS_ENABLED === "true",
  apiKey, model: process.env.GEMINI_MODEL,
  generate: createGenerate(15000),
});

export const extractCandidateClaim = createClaimExtractor({
  enabled: process.env.GEMINI_ANALYSIS_ENABLED === "true",
  apiKey, model: process.env.GEMINI_MODEL,
  timeoutMs: 15000,
  wholeTextFallback: true,
  includeSearchQuery: process.env.WEB_SEARCH_ENABLED === "true",
  generate: createGenerate(15000),
});

export const compareClaimWithEvidence = createEvidenceComparator({
  enabled: process.env.GEMINI_ANALYSIS_ENABLED === "true",
  apiKey, model: process.env.GEMINI_MODEL,
  timeoutMs: 35000,
  generate: createGenerate(35000),
});
const reviewText = createClaimReviewPipeline({
  extract: extractCandidateClaim,
  compare: compareClaimWithEvidence,
  webSearch: createTavilySearch({
    enabled: process.env.WEB_SEARCH_ENABLED === "true",
    apiKey: process.env.TAVILY_API_KEY,
    extractMissing: true,
    loadArticle: retrieveSubmittedArticle,
  }),
});

// Admin draft workflow entry point. Guard before any model/retrieval spend.
export async function reviewTextForAdmin(text: string, category: string, context?: { reserveWebSearch?: () => Promise<boolean> }) {
  const access = await getAdminAccess();
  if (access.status !== 200) return { status: access.status === 503 ? "unavailable" : "forbidden", draft: null };
  if (process.env.WEB_SEARCH_ENABLED !== "true" || !process.env.TAVILY_API_KEY) return { status: "web_search_unavailable", draft: null };
  return reviewText({ text, category }, context);
}
