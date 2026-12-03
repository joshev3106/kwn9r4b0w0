import { createHash } from "node:crypto";
import { sourcePayload } from "../evidence/source-repository.mjs";
import { domainGroup, isTrustedUrl } from "../evidence/trusted-domains.mjs";
import { containsRawUrl, sliceCodePoints } from "../text-utils.mjs";

export const ASSESSMENT_POLICY = "evidence-v1";
const reasons = {
  no_full_text: "Isi sumber yang dapat dibandingkan belum tersedia. Metadata atau tautan saja belum cukup untuk menilai klaim.",
  partial_context: "Bukti belum mencakup seluruh klaim dengan kecocokan waktu, lokasi, pelaku dan konteks yang memadai.",
  conflicting_evidence: "Sumber yang ditemukan memberikan bukti yang bertentangan. Klaim belum dapat disimpulkan.",
  insufficient_sources: "Bukti yang cocok belum didukung kutipan dari setidaknya dua kelompok domain sumber yang berbeda.",
  supported: "Penilaian otomatis menemukan kutipan dari beberapa sumber yang mendukung seluruh klaim dengan konteks yang sesuai.",
  contradicted: "Penilaian otomatis menemukan kutipan dari beberapa sumber yang bertentangan dengan seluruh klaim dalam konteks yang sesuai.",
};
const hash = text => createHash("sha256").update(text).digest("hex");
const years = text => text.match(/\b(?:19|20)\d{2}\b/g) || [];
const quantities = text => (text.match(/\b\d+(?:[.,]\d+)*\b/g) || []).filter(value => !/^(?:19|20)\d{2}$/.test(value)).map(value => value.replaceAll(",", "."));

/** Provisional inference from full-text evidence. Never publication authority.
 * Recomputed by the persistence boundary; server gates always govern valid/hoax,
 * and a model verdict may only tighten the outcome to unverified. */
export function assessEvidence({ claim, sources = [], comparison } = {}) {
  const outcome = (verdict, reason, evidenceIds = []) => ({ verdict, reason: reasons[reason] || reason, reasonCode: Object.hasOwn(reasons, reason) ? reason : "partial_context", evidenceIds, policyVersion: ASSESSMENT_POLICY });
  if (typeof claim !== "string" || comparison?.status !== "compared" || !Array.isArray(comparison.comparisons)) return outcome("unverified", "no_full_text");
  try { sourcePayload(sources); } catch { return outcome("unverified", "partial_context"); }

  const seen = new Set();
  const eligible = [];
  const relevant = [];
  let hasTrusted = false;
  for (const item of comparison.comparisons) {
    const source = sources.find(source => source.id === item.evidenceId);
    if (!source || seen.has(item.evidenceId)) return outcome("unverified", "partial_context");
    seen.add(item.evidenceId);
    if (!isTrustedUrl(source.url)) continue;
    hasTrusted = true;
    if (!["supports", "contradicts"].includes(item.relation) || !["full", "partial"].includes(item.coverage)
      || !item.context
      || source.evidenceKind !== "web_source_content" || !source.documentText || !item.quote || !item.provenance) continue;
    const { start, end } = item.provenance.span || {};
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > source.documentText.length
      || item.quote !== source.documentText.slice(start, end) || item.provenance.documentHash !== hash(source.documentText)
      || source.excerpt !== item.quote || source.quoteSpan?.start !== start || source.quoteSpan?.end !== end) continue;
    const claimYears = years(claim);
    if (claimYears.some(year => !source.documentText.includes(year)) || (claimYears.length && years(item.quote).some(year => !claimYears.includes(year)))) continue;
    if (!["actor", "time", "location", "event"].some(key => item.context[key] === "differs")) relevant.push({ id: source.id, relation: item.relation });
    if (item.coverage !== "full" || ["actor", "time", "location", "event"].some(key => item.context[key] !== "matches")) continue;
    // A claimed quantity must actually occur in a supporting quote. Refutations
    // may provide a different quantity, so this guard applies only to supports.
    if (item.relation === "supports" && quantities(claim).some(value => !quantities(item.quote).includes(value))) continue;
    const group = domainGroup(source.url);
    if (!group) continue;
    eligible.push({ id: source.id, relation: item.relation, group });
  }
  if (new Set(relevant.map(item => item.relation)).size > 1) return outcome("unverified", "conflicting_evidence", relevant.map(item => item.id));
  if (!eligible.length) return outcome("unverified", hasTrusted ? "partial_context" : "insufficient_sources");
  if (new Set(eligible.map(item => item.group)).size < 2) return outcome("unverified", "insufficient_sources", eligible.map(item => item.id));

  const serverVerdict = eligible.some(item => item.relation === "supports") ? "valid" : "hoax";
  const code = serverVerdict === "valid" ? "supported" : "contradicted";
  const hasModelVerdict = typeof comparison.verdict === "string" && ["valid", "hoax", "unverified"].includes(comparison.verdict);
  if (hasModelVerdict) {
    if (comparison.verdict !== serverVerdict) {
      return outcome("unverified", "partial_context", []);
    }
    const reasonText = typeof comparison.reason === "string" && comparison.reason.trim() && !containsRawUrl(comparison.reason)
      ? sliceCodePoints(comparison.reason.trim(), 990)
      : reasons[code];
    return { verdict: serverVerdict, reason: reasonText, reasonCode: code, evidenceIds: eligible.map(item => item.id), policyVersion: ASSESSMENT_POLICY };
  }
  return outcome(serverVerdict, code, eligible.map(item => item.id));
}
