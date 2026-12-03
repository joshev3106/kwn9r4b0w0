import test from "node:test";
import assert from "node:assert/strict";
import { assessEvidence } from "../src/lib/analysis/automated-assessment.mjs";
import { normalizeWebResults } from "../src/lib/evidence/tavily-search.mjs";
import { buildAnalysisDocument } from "../src/lib/reports/analysis-draft.mjs";
import { parseCheckResult } from "../src/lib/check-result.mjs";

const claim = "Pada 2025, skor matematika Sekolah Fiktif di Kota Contoh adalah 42.";
const time = "2026-10-31T00:00:00Z";
function fixture(relation = "supports", text = claim, urls = ["https://kompas.com/fixture", "https://tempo.co/fixture"]) {
  const sources = normalizeWebResults({ results: urls.map(url => ({ url, title: "BUKAN FAKTA: fixture pengujian", raw_content: text })) }, claim, time)
    .map(source => ({ ...source, excerpt: text, quoteSpan: { start: 0, end: text.length } }));
  const comparison = { status: "compared", comparisons: sources.map(source => ({ evidenceId: source.id, relation, coverage: "full", quote: text,
    context: { actor: "matches", time: "matches", location: "matches", event: "matches" }, provenance: { documentHash: source.contentHash, span: source.quoteSpan } })) };
  return { claim, sources, comparison };
}
test("full matching quoted evidence produces provisional valid; refuting evidence produces provisional hoax", () => {
  assert.equal(assessEvidence(fixture()).verdict, "valid");
  assert.equal(assessEvidence(fixture("contradicts", claim.replace("42", "41"))).verdict, "hoax");
});
test("metadata, one domain family, partial coverage and unknown/different context remain unverified", () => {
  assert.equal(assessEvidence({ claim }).verdict, "unverified");
  assert.equal(assessEvidence(fixture("supports", claim, ["https://a.kompas.com/fixture", "https://b.kompas.com/fixture"])).verdict, "unverified");
  for (const mutation of [{ coverage: "partial" }, { coverage: "none" }, { context: { actor: "matches", time: "unknown", location: "matches", event: "matches" } }, { context: { actor: "matches", time: "differs", location: "matches", event: "matches" } }]) {
    const data = fixture(); data.comparison.comparisons = data.comparison.comparisons.map(item => ({ ...item, ...mutation }));
    assert.equal(assessEvidence(data).verdict, "unverified");
  }
});
test("conflicting same-context evidence blocks both factual labels", () => {
  const data = fixture(); data.comparison.comparisons[1].relation = "contradicts";
  assert.equal(assessEvidence(data).reasonCode, "conflicting_evidence");
  const partial = fixture("supports", claim, ["https://kompas.com/a", "https://tempo.co/b", "https://antaranews.com/c"]);
  partial.comparison.comparisons[2].relation = "contradicts"; partial.comparison.comparisons[2].coverage = "partial";
  assert.equal(assessEvidence(partial).reasonCode, "conflicting_evidence");
});
test("wrong quantities/year, forged hash/span/quote, duplicate IDs and model confidence cannot authorize a verdict", () => {
  assert.equal(assessEvidence(fixture("supports", claim.replace("42", "420"))).verdict, "unverified");
  assert.equal(assessEvidence(fixture("supports", claim.replace("2025", "2024"))).verdict, "unverified");
  for (const key of ["hash", "span", "quote", "duplicate"]) {
    const data = fixture();
    if (key === "hash") data.comparison.comparisons[0].provenance.documentHash = "f".repeat(64);
    if (key === "span") data.comparison.comparisons[0].provenance.span = { start: 5, end: claim.length };
    if (key === "quote") data.comparison.comparisons[0].quote = "Kutipan palsu tidak boleh diterima.";
    if (key === "duplicate") data.comparison.comparisons[1].evidenceId = data.comparison.comparisons[0].evidenceId;
    data.verdict = "valid"; data.confidence = 1;
    assert.equal(assessEvidence(data).verdict, "unverified");
  }
});
test("persistence recomputes assessment but keeps the editorial report unverified/draft", () => {
  const data = fixture();
  const result = { status: "draft_ready", sources: data.sources, evidenceComparison: data.comparison, assessment: { verdict: "hoax" },
    draft: { claim, category: "education", verdict: "unverified", reviewStatus: "draft", summary: "Fixture.", reason: "Bukan fakta nyata.", limitations: [], evidenceIds: data.sources.map(source => source.id) } };
  const document = buildAnalysisDocument(result);
  assert.equal(document.verdict, "unverified"); assert.equal(document.assessment.verdict, "valid");
  delete result.evidenceComparison;
  assert.equal(buildAnalysisDocument(result).assessment.verdict, "unverified");
});
test("client accepts all three automated labels with quotes, rejects fabricated publication and metadata-only factual labels", () => {
  const data = fixture();
  const body = { mode: "analysis", id: "11111111-1111-4111-8111-111111111111", claim, category: "education", verdict: "valid", reviewStatus: "draft", assessmentType: "automated", analysisAvailable: true,
    cached: false, summary: "Fixture.", reason: "Bukan fakta nyata.", notice: "Belum ditinjau admin.", limitations: [],
    sources: data.sources.map(source => ({ url: source.url, title: source.title, publisher: source.publisher, kind: "web_source_content", reviewedAt: null, publishedAt: null, excerpt: source.excerpt })) };
  for (const verdict of ["valid", "hoax", "unverified"]) assert.equal(parseCheckResult({ ...body, verdict }).verdict, verdict);
  for (const mutation of [{ reviewStatus: "published" }, { assessmentType: "approved" }, { analysisAvailable: false }, { sources: [] }, { sources: body.sources.map(source => ({ ...source, kind: "web_search_metadata" })) }]) assert.equal(parseCheckResult({ ...body, ...mutation }), null);
});
test("trusted-domain gate blocks untrusted/curated-out domains and enforces multi-label Indonesian SLD + kompas alias grouping", () => {
  const untrusted = fixture("supports", claim, ["https://a.blogspot.com/1", "https://example.org/2"]);
  assert.equal(assessEvidence(untrusted).verdict, "unverified");
  assert.equal(assessEvidence(untrusted).reasonCode, "insufficient_sources");
  untrusted.comparison.verdict = "valid";
  assert.equal(assessEvidence(untrusted).verdict, "unverified");
  assert.equal(assessEvidence(untrusted).reasonCode, "insufficient_sources");

  const trustedWrapper = fixture("supports", claim, ["https://kompas.com/a", "https://tempo.co/b"]);
  trustedWrapper.comparison.verdict = "valid";
  trustedWrapper.comparison.reason = "Didukung dua media terverifikasi Dewan Pers.";
  assert.equal(assessEvidence(trustedWrapper).verdict, "valid");

  for (const distinctPair of [
    ["https://republika.co.id/a", "https://katadata.co.id/b"],
    ["https://kemdikbud.go.id/a", "https://kemenkes.go.id/b"],
    ["https://ugm.ac.id/a", "https://ui.ac.id/b"],
  ]) {
    const legacy = fixture("supports", claim, distinctPair);
    assert.equal(assessEvidence(legacy).verdict, "valid");
    legacy.comparison.verdict = "valid";
    assert.equal(assessEvidence(legacy).verdict, "valid");
  }

  for (const sameGroupOrRemoved of [
    ["https://kompas.com/a", "https://www.kompas.id/b"],
    ["https://news.republika.co.id/a", "https://republika.co.id/b"],
    ["https://kemdikbud.go.id/a", "https://pusdatin.kemdikbud.go.id/b"],
    ["https://sman1.sch.id/a", "https://desa1.desa.id/b"],
    ["https://kumparan.com/a", "https://kompas.com/b"],
  ]) {
    const legacy = fixture("supports", claim, sameGroupOrRemoved);
    assert.equal(assessEvidence(legacy).verdict, "unverified");
    assert.equal(assessEvidence(legacy).reasonCode, "insufficient_sources");
    legacy.comparison.verdict = "valid";
    assert.equal(assessEvidence(legacy).verdict, "unverified");
    assert.equal(assessEvidence(legacy).reasonCode, "insufficient_sources");
  }
});

test("full wrapper strictly enforces context, coverage, years, quantities, conflicts, forged IDs, and safe reason", () => {
  const partialOne = fixture();
  partialOne.comparison.verdict = "valid";
  partialOne.comparison.comparisons[0].coverage = "partial";
  assert.equal(assessEvidence(partialOne).verdict, "unverified");
  assert.equal(assessEvidence(partialOne).reasonCode, "insufficient_sources");

  const partialAll = fixture();
  partialAll.comparison.verdict = "valid";
  partialAll.comparison.comparisons = partialAll.comparison.comparisons.map(item => ({ ...item, coverage: "partial" }));
  assert.equal(assessEvidence(partialAll).verdict, "unverified");
  assert.equal(assessEvidence(partialAll).reasonCode, "partial_context");

  for (const ctxVal of ["differs", "unknown"]) {
    const badCtx = fixture();
    badCtx.comparison.verdict = "valid";
    badCtx.comparison.comparisons = badCtx.comparison.comparisons.map(item => ({ ...item, context: { ...item.context, time: ctxVal } }));
    assert.equal(assessEvidence(badCtx).verdict, "unverified");
    assert.equal(assessEvidence(badCtx).reasonCode, "partial_context");
  }

  const wrongYear = fixture("supports", claim.replace("2025", "2024"));
  wrongYear.comparison.verdict = "valid";
  assert.equal(assessEvidence(wrongYear).verdict, "unverified");
  assert.equal(assessEvidence(wrongYear).reasonCode, "partial_context");

  const wrongQty = fixture("supports", claim.replace("42", "99"));
  wrongQty.comparison.verdict = "valid";
  assert.equal(assessEvidence(wrongQty).verdict, "unverified");
  assert.equal(assessEvidence(wrongQty).reasonCode, "partial_context");

  const conflict = fixture("supports", claim, ["https://kompas.com/a", "https://tempo.co/b", "https://antaranews.com/c"]);
  conflict.comparison.verdict = "valid";
  conflict.comparison.comparisons[2].relation = "contradicts";
  conflict.comparison.comparisons[2].coverage = "partial";
  assert.equal(assessEvidence(conflict).verdict, "unverified");
  assert.equal(assessEvidence(conflict).reasonCode, "conflicting_evidence");

  const forgedId = fixture();
  forgedId.comparison.verdict = "valid";
  forgedId.comparison.comparisons.push({ ...forgedId.comparison.comparisons[0], evidenceId: "forged-unknown-id" });
  assert.equal(assessEvidence(forgedId).verdict, "unverified");
  assert.equal(assessEvidence(forgedId).reasonCode, "partial_context");

  const dupId = fixture();
  dupId.comparison.verdict = "valid";
  dupId.comparison.comparisons[1].evidenceId = dupId.comparison.comparisons[0].evidenceId;
  assert.equal(assessEvidence(dupId).verdict, "unverified");
  assert.equal(assessEvidence(dupId).reasonCode, "partial_context");

  const modelTightens = fixture();
  modelTightens.comparison.verdict = "unverified";
  assert.equal(assessEvidence(modelTightens).verdict, "unverified");

  const modelDisagrees = fixture();
  modelDisagrees.comparison.verdict = "hoax";
  assert.equal(assessEvidence(modelDisagrees).verdict, "unverified");
  assert.equal(assessEvidence(modelDisagrees).reasonCode, "partial_context");

  const urlInReason = fixture();
  urlInReason.comparison.verdict = "valid";
  urlInReason.comparison.reason = "Lihat https://fake-url.example/laporan untuk bukti.";
  const res = assessEvidence(urlInReason);
  assert.equal(res.verdict, "valid");
  assert.equal(res.reason.includes("https://"), false);
});
