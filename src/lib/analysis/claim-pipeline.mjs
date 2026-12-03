import { assessEvidence } from "./automated-assessment.mjs";
import { codePointLength, sliceCodePoints } from "../text-utils.mjs";

/** Mechanical context flags, never proof of semantic match/contradiction.
 * Negative wording can be relevant rebuttal; flagged candidates are not discarded.
 */
export function inspectCandidateContext(claim, candidate) {
  const years = text => [...new Set(text.match(/\b(?:19|20)\d{2}\b/g) || [])];
  const leftYears = years(claim.text);
  const rightYears = years(candidate.claimText);
  const normalize = text => text.normalize("NFC").toLocaleLowerCase("id-ID");
  const negation = text => /\b(tidak|bukan|belum|tak|tanpa)\b/iu.test(text);
  const flags = [];
  if (leftYears.length && rightYears.length && (leftYears.some(year => !rightYears.includes(year)) || rightYears.some(year => !leftYears.includes(year)))) flags.push("year_difference");
  if (negation(claim.text) !== negation(candidate.claimText)) flags.push("negation_difference");
  for (const key of ["subject", "location"]) {
    if (!claim[key]) flags.push(`${key}_unknown`);
    else if (!normalize(candidate.claimText).includes(normalize(claim[key]))) flags.push(`${key}_not_explicit`);
  }
  if (!claim.time) flags.push("time_unknown");
  else if (!leftYears.length) flags.push("time_requires_interpretation");
  return { evidenceId: candidate.id, flags, contextVerified: false, requiresReview: true };
}

/** Dependency-injected internal flow. No database writes or publication authority.
 * @param {{extract: (...args: any[]) => Promise<any>, search?: (...args: any[]) => Promise<any>, analyze?: (...args: any[]) => Promise<any>, loadDocuments?: (...args: any[]) => Promise<any>, compare?: (...args: any[]) => Promise<any>, webSearch?: (...args: any[]) => Promise<any>}} options */
export function createClaimReviewPipeline({ extract, search = undefined, analyze = undefined, loadDocuments = undefined, compare = undefined, webSearch = undefined }) {
  return async function review(input, context = {}) {
    try {
      const { signal, deadlineAt } = context;
      const runtimeOptions = (signal || Number.isFinite(deadlineAt)) ? { signal, deadlineAt } : undefined;
      if (signal?.aborted) return { status: "model_timeout", stage: "extraction", draft: null };
      const extraction = runtimeOptions ? await extract(input, runtimeOptions) : await extract(input);
      if (extraction.status !== "extracted") return { status: extraction.status, stage: "extraction", draft: null };
      if (webSearch) {
        if (signal?.aborted) return { status: "web_search_unavailable", stage: "retrieval", draft: null };
        const reserved = typeof context.reserveWebSearch === "function" && await context.reserveWebSearch();
        if (!reserved) return { status: "web_search_unavailable", stage: "retrieval", draft: null };
        const result = runtimeOptions
          ? await webSearch(extraction.claim.text, extraction.claim.searchQuery, runtimeOptions)
          : await webSearch(extraction.claim.text, extraction.claim.searchQuery);
        if (!["available", "no_candidates"].includes(result.status)) {
          return { status: "web_search_unavailable", stage: "retrieval", draft: null };
        }
        const fallbackNotes = extraction.claim.wholeTextFallback
          ? ["Klaim utama tidak dapat dipisahkan otomatis, sehingga seluruh teks yang dikirim diperiksa sebagai satu klaim."]
          : [];
        if (result.documents?.length && compare) {
          if (signal?.aborted) return { status: "model_timeout", stage: "comparison", draft: null };
          const comparePayload = { claim: extraction.claim.text, category: extraction.claim.category, sources: result.candidates, documents: result.documents };
          const compared = runtimeOptions ? await compare(comparePayload, runtimeOptions) : await compare(comparePayload);
          if (compared.status !== "compared") return { status: compared.status, stage: "comparison", draft: null };
          const sources = result.candidates.map(source => { const comparison = compared.comparisons.find(item => item.evidenceId === source.id);
            return comparison?.provenance ? { ...source, excerpt: comparison.quote, quoteSpan: comparison.provenance.span } : source; });
          const assessment = assessEvidence({ claim: extraction.claim.text, sources, comparison: compared });
          const relations = { supports: "mendukung klaim menurut usulan model", contradicts: "bertentangan dengan klaim menurut usulan model", unclear: "belum menunjukkan hubungan bukti yang jelas" };
          let summary = compared.summary;
          let reason = compared.reason;
          if (assessment.verdict === "unverified" && compared.verdict && compared.verdict !== "unverified") {
            summary = "Bukti dari sumber terpercaya yang ditemukan belum mencukupi untuk memverifikasi klaim ini secara otomatis.";
            let gateNote;
            if (assessment.reasonCode === "conflicting_evidence") {
              gateNote = "Catatan: Terdapat pertentangan bukti antar sumber terpercaya yang ditemukan, sehingga klaim belum dapat disimpulkan secara otomatis.";
            } else if (assessment.reasonCode === "partial_context") {
              gateNote = "Catatan: Bukti dari sumber terpercaya belum mencakup seluruh klaim dengan kecocokan pelaku, waktu, lokasi, angka, dan konteks yang memadai, sehingga klaim belum dapat disimpulkan secara otomatis.";
            } else {
              gateNote = "Catatan: Meskipun terdapat indikasi awal, penilaian otomatis memerlukan konfirmasi dari setidaknya dua kelompok domain sumber terpercaya yang berbeda.";
            }
            const maxBase = Math.max(0, 7900 - codePointLength(gateNote) - 2);
            const baseReason = compared.reason?.trim() ? sliceCodePoints(compared.reason.trim(), maxBase) : "";
            reason = (baseReason ? `${baseReason}\n\n` : "") + gateNote;
          } else if (!summary?.trim()) {
            summary = assessment.verdict === "valid" ? "Penilaian otomatis: klaim didukung oleh bukti yang ditemukan." : assessment.verdict === "hoax" ? "Penilaian otomatis: klaim bertentangan dengan bukti yang ditemukan." : "Bukti yang tersedia belum cukup untuk menyimpulkan klaim ini.";
          }
          if (!reason?.trim()) {
            reason = assessment.reason + " " + compared.comparisons.map(item => `Sumber ${result.candidates.findIndex(source => source.id === item.evidenceId) + 1}: ${relations[item.relation]}.`).join(" ");
          }
          const limitations = compared.limitations?.length ? [...compared.limitations] : ["Kutipan dicocokkan dengan teks yang dikembalikan penyedia, bukan jaminan kebenaran atau kecocokan konteks.",
            "Teks sumber dibatasi 12.000 karakter; tanggal yang tidak tersedia tidak diperkirakan.",
            ...(result.documents.length < result.candidates.length ? ["Sebagian tautan hanya menyediakan metadata; sumber tanpa isi tidak dipakai untuk pembandingan kutipan."] : [])];
          if (compared.droppedDocumentCount > 0) {
            const dropNote = "Sebagian teks sumber melampaui batas ukuran pembandingan sehingga tidak seluruh dokumen dapat dianalisis sekaligus.";
            if (!limitations.includes(dropNote)) limitations.push(dropNote);
          }
          if (extraction.claim.wholeTextFallback) limitations.unshift(fallbackNotes[0]);
          // Stay inside persistence limits (summary 3000, reasoning 8000, max 8 limitations; one slot reserved).
          if (!summary?.trim()) summary = "Bukti yang tersedia belum cukup untuk menyimpulkan klaim ini.";
          if (!reason?.trim()) reason = assessment.reason || "Bukti yang tersedia belum cukup untuk menyimpulkan klaim ini.";
          summary = sliceCodePoints(summary.trim(), 3000);
          reason = sliceCodePoints(reason.trim(), 7900);
          limitations.splice(7);
          return { status: "draft_ready", analysisAvailable: true, sources, assessment, extractedClaim: extraction.claim, evidenceComparison: compared,
            draft: { claim: extraction.claim.text, category: extraction.claim.category, verdict: "unverified", reviewStatus: "draft",
              summary,
              reason,
              evidenceIds: compared.comparisons.filter(item => item.provenance).map(item => item.evidenceId),
              limitations } };
        }
        if (result.status === "no_candidates" || !result.candidates?.length) {
          const limitations = [...fallbackNotes, "Belum ditemukan sumber yang membahas klaim ini pada saat pemeriksaan."].slice(0, 7);
          const assessment = assessEvidence({ claim: extraction.claim.text, sources: [] });
          return { status: "no_evidence", analysisAvailable: false, sources: [], assessment, extractedClaim: extraction.claim,
            evidenceComparison: { status: "no_evidence_text", comparisons: [] },
            draft: { claim: extraction.claim.text, category: extraction.claim.category, verdict: "unverified", reviewStatus: "draft",
              summary: "Belum ditemukan sumber yang membahas klaim ini.",
              reason: "Pencarian sumber web tidak menemukan dokumen yang membahas klaim ini. Tanpa bukti yang memadai, klaim belum dapat diverifikasi.",
              evidenceIds: [], limitations } };
        }
        const limitations = [...fallbackNotes,
          "Isi teks dari tautan sumber yang ditemukan belum dapat dibaca; hanya metadata tautan yang tersimpan.",
          "Metadata atau judul tautan saja belum cukup untuk memastikan kecocokan klaim, waktu, lokasi, dan konteks."].slice(0, 7);
        const assessment = assessEvidence({ claim: extraction.claim.text, sources: result.candidates });
        return { status: "draft_ready", analysisAvailable: false, sources: result.candidates, assessment, extractedClaim: extraction.claim,
          evidenceComparison: { status: "no_evidence_text", comparisons: [] },
          draft: { claim: extraction.claim.text, category: extraction.claim.category, verdict: "unverified", reviewStatus: "draft",
            summary: "Tautan sumber ditemukan, tetapi isi artikelnya belum dapat dibaca sehingga klaim belum dapat diverifikasi.",
            reason: "Pencarian sumber web menemukan kandidat tautan, namun teks isi dokumen tidak tersedia untuk dibandingkan dengan klaim. Penilaian otomatis tidak dapat menyimpulkan valid atau hoaks hanya dari judul atau metadata.",
            evidenceIds: [], limitations } };
      }
      if (typeof search !== "function") return { status: "evidence_unavailable", stage: "retrieval", draft: null };
      const result = await search(extraction.claim.text);
      if (!["available", "no_candidates"].includes(result.status)) {
        return { status: "evidence_unavailable", stage: "retrieval", draft: null };
      }
      let comparison = { status: "no_evidence_text", comparisons: [] };
      if (result.candidates.length && loadDocuments && compare) {
        const documents = await loadDocuments(result.candidates);
        comparison = await compare({ claim: extraction.claim.text, category: extraction.claim.category, sources: result.candidates, documents });
        if (!["compared", "no_evidence_text"].includes(comparison.status)) return { status: comparison.status, stage: "comparison", draft: null };
      }
      if (typeof analyze !== "function") return { status: "pipeline_unavailable", stage: "analysis", draft: null };
      const analysis = await analyze({ claim: extraction.claim.text, category: extraction.claim.category, sources: result.candidates, evidenceStatus: result.status });
      if (!analysis.draft) return { status: analysis.status, stage: "analysis", draft: null };
      if (comparison.status === "compared") {
        const quotedIds = comparison.comparisons.filter(item => item.provenance).map(item => item.evidenceId);
        analysis.draft = { ...analysis.draft,
          reason: "Isi sumber telah dibandingkan, tetapi hubungan bukti dan kecocokan konteks masih merupakan usulan model yang memerlukan tinjauan admin.",
          evidenceIds: analysis.draft.evidenceIds.filter(id => quotedIds.includes(id)),
          limitations: [...analysis.draft.limitations, "Kutipan yang ada dalam sumber bukan jaminan bahwa konteks dan kesimpulan model sudah benar."],
        };
        analysis.policy = { ...analysis.policy, reason: "editorial_review_required" };
      }
      return { ...analysis, sources: result.candidates, evidenceComparison: comparison, extractedClaim: extraction.claim, contextChecks: result.candidates.map(candidate => inspectCandidateContext(extraction.claim, candidate)) };
    } catch { return { status: "pipeline_unavailable", draft: null }; }
  };
}
