/** Server-side allowlist of source domains that may count toward an automated
 * valid/hoax assessment. Membership is a MINIMUM requirement for evidence, never
 * proof that a claim is true (AGENTS.md: no verdict from domain reputation alone).
 * Review with the editorial team before changing; keep lowercase, no scheme.
 */
export const TRUSTED_DOMAINS = Object.freeze([
  // Pemeriksa fakta (IFCN / kolaborasi cekfakta.com)
  "turnbackhoax.id", "cekfakta.com", "mafindo.or.id", "komdigi.go.id",
  // Kantor berita & media nasional terverifikasi Dewan Pers
  "antaranews.com", "kompas.com", "kompas.id", "tempo.co", "detik.com", "cnnindonesia.com", "bbc.com",
  "tirto.id", "liputan6.com", "kumparan.com", "republika.co.id", "mediaindonesia.com", "katadata.co.id",
  "cnbcindonesia.com", "jawapos.com", "suara.com", "idntimes.com", "okezone.com", "sindonews.com",
  "beritasatu.com", "tribunnews.com", "inews.id", "metrotvnews.com", "voaindonesia.com", "theconversation.com",
  "thejakartapost.com", "dewanpers.or.id", "bisnis.com", "kontan.co.id", "medcom.id", "rri.co.id", "tvri.go.id",
  // Organisasi internasional
  "who.int", "un.org", "unesco.org", "unicef.org", "worldbank.org", "oecd.org", "undp.org", "imf.org", "iucn.org", "unep.org",
]);
// Whole public suffixes: pemerintah, perguruan tinggi, sekolah, lembaga resmi.
export const TRUSTED_SUFFIXES = Object.freeze(["go.id", "ac.id", "sch.id", "mil.id", "desa.id", "edu", "gov"]);

export function isTrustedHost(hostname) {
  if (typeof hostname !== "string" || !hostname) return false;
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return TRUSTED_SUFFIXES.some(suffix => host === suffix || host.endsWith(`.${suffix}`))
    || TRUSTED_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`));
}

export function isTrustedUrl(url) {
  try { return isTrustedHost(new URL(url).hostname); } catch { return false; }
}

/** Search-provider include_domains (Tavily: root domain matches its subdomains; suffixes use `*.` wildcard; max 300). */
export const SEARCH_INCLUDE_DOMAINS = Object.freeze([...TRUSTED_DOMAINS, ...TRUSTED_SUFFIXES.map(suffix => `*.${suffix}`)]);
