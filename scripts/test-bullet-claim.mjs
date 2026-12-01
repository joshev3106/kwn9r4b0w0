import assert from 'node:assert/strict';

const text = "Pengantar artikel fiktif. Dinas X tidak menutup sekolah di Kota Y pada 2025. Penutup artikel fiktif.";
const quote = "Dinas X tidak menutup sekolah di Kota Y pada 2025.";

function checkQuote(t, q) {
  const start = t.indexOf(q);
  if (start < 0 || t.indexOf(q, start + 1) !== -1) return "invalid_quote";
  const end = start + q.length;
  const sentences = [...new Intl.Segmenter("id", { granularity: "sentence" }).segment(t)].map(segment => {
    const raw = segment.segment;
    const match = raw.match(/^[\s\p{P}\p{S}\d.)\]]+/u);
    const leadPunct = match ? match[0].length : 0;
    return {
      start: segment.index + segment.segment.length - segment.segment.trimStart().length,
      contentStart: segment.index + leadPunct,
      end: segment.index + segment.segment.trimEnd().length,
    };
  });
  const first = sentences.findIndex(sentence => sentence.start === start || sentence.contentStart === start);
  if (first === -1 || !sentences.slice(first, first + 3).some(sentence => sentence.end === end)) return "invalid_quote";
  return "OK";
}

console.log("1. Normal quote:", checkQuote(text, quote));
assert.equal(checkQuote(text, quote), "OK");

console.log("2. Clipped quote:", checkQuote(text, "menutup sekolah di Kota Y pada 2025."));
assert.equal(checkQuote(text, "menutup sekolah di Kota Y pada 2025."), "invalid_quote");

const bulletText = "- Sugiono disebut terpilih menjadi Wakil Presiden pada akhir November 2026.";
const bulletQuote = "Sugiono disebut terpilih menjadi Wakil Presiden pada akhir November 2026.";
console.log("3. Bullet quote:", checkQuote(bulletText, bulletQuote));
assert.equal(checkQuote(bulletText, bulletQuote), "OK");

const bulletTextExact = "- Sugiono disebut terpilih menjadi Wakil Presiden pada akhir November 2026.";
console.log("4. Bullet quote with exact dash:", checkQuote(bulletTextExact, bulletTextExact));
assert.equal(checkQuote(bulletTextExact, bulletTextExact), "OK");

console.log("ALL CHECKS PASSED!");
