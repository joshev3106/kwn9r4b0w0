import { createHash } from "node:crypto";
import { sourcePayload } from "../evidence/source-repository.mjs";
import { isTrustedUrl } from "../evidence/trusted-domains.mjs";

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
// Conservative grouping: subdomains share a group; co.id/go.id also share one.
// Different groups do not guarantee independent reporting or factual accuracy.
const group = url => new URL(url).hostname.split(".").slice(-2).join(".");
const years = text => text.match(/\b(?:19|20)\d{2}\b/g) || [];
const quantities = text => (text.match(/\b\d+(?:[.,]\d+)*\b/g) || []).filter(value => !/^(?:19|20)\d{2}$/.test(value)).map(value => value.replaceAll(",", "."));

/** Provisional inference from full-text evidence. Never publication authority.
 * Recomputed by the persistence boundary; model verdict/confidence is ignored. */
export function assessEvidence({ claim, sources = [], comparison } = {}) {
  const outcome = (verdict, reason, evidenceIds = []) => ({ verdict, reason: reasons[reason] || reason, reasonCode: Object.hasOwn(reasons, reason) ? reason : "partial_context", evidenceIds, policyVersion: ASSESSMENT_POLICY });
  if (typeof claim !== "string" || comparison?.status !== "compared" || !Array.isArray(comparison.comparisons)) return outcome("unverified", "no_full_text");
  try { sourcePayload(sources); } catch { return outcome("unverified", "partial_context"); }

  if (comparison.verdict && ["valid", "hoax", "unverified"].includes(comparison.verdict)) {
    if (comparison.verdict === "unverified") {
      const code = comparison.reasonCode && Object.hasOwn(reasons, comparison.reasonCode) ? comparison.reasonCode : "partial_context";
      return outcome("unverified", code, []);
    }
    const seen = new Set();
    const eligible = [];
    const opposite = [];
    const targetRelation = comparison.verdict === "valid" ? "supports" : "contradicts";
    for (const item of comparison.comparisons) {
      const source = sources.find(s => s.id === item.evidenceId);
      if (!source || seen.has(item.evidenceId)) continue;
      seen.add(item.evidenceId);
      if (!isTrustedUrl(source.url)) continue;
      if (!["supports", "contradicts"].includes(item.relation) || !["full", "partial"].includes(item.coverage)) continue;
      if (source.evidenceKind !== "web_source_content" || !source.documentText || !item.quote || !item.provenance) continue;
      const { start, end } = item.provenance.span || {};
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > source.documentText.length) continue;
      if (item.quote !== source.documentText.slice(start, end)) continue;
      if (item.provenance.documentHash !== hash(source.documentText)) continue;
      if (source.excerpt !== item.quote || source.quoteSpan?.start !== start || source.quoteSpan?.end !== end) continue;
      const entry = { id: source.id, relation: item.relation, group: group(source.url) };
      if (item.relation === targetRelation) eligible.push(entry);
      else opposite.push(entry);
    }
    if (eligible.length > 0 && opposite.length > 0) {
      return outcome("unverified", "conflicting_evidence", [...eligible, ...opposite].map(item => item.id));
    }
    const distinctGroups = new Set(eligible.map(item => item.group));
    if (distinctGroups.size >= 2) {
      const code = comparison.verdict === "valid" ? "supported" : "contradicted";
      const reasonText = (comparison.reason || reasons[code]).slice(0, 990);
      return { verdict: comparison.verdict, reason: reasonText, reasonCode: code, evidenceIds: eligible.map(item => item.id), policyVersion: ASSESSMENT_POLICY };
    }
    return outcome("unverified", "insufficient_sources", eligible.map(item => item.id));
  }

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
    eligible.push({ id: source.id, relation: item.relation, group: group(source.url) });
  }
  const supporting = eligible.filter(item => item.relation === "supports");
  if (new Set(relevant.map(item => item.relation)).size > 1) return outcome("unverified", "conflicting_evidence", relevant.map(item => item.id));
  if (!eligible.length) return outcome("unverified", hasTrusted ? "partial_context" : "insufficient_sources");
  if (new Set(eligible.map(item => item.group)).size < 2) return outcome("unverified", "insufficient_sources", eligible.map(item => item.id));
  return outcome(supporting.length ? "valid" : "hoax", supporting.length ? "supported" : "contradicted", eligible.map(item => item.id));
}
