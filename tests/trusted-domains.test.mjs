import test from "node:test";
import assert from "node:assert/strict";
import { domainGroup, isTrustedHost, isTrustedUrl, SEARCH_INCLUDE_DOMAINS } from "../src/lib/evidence/trusted-domains.mjs";

test("isTrustedHost and isTrustedUrl accept Indonesian/international trusted domains and reject blogs or lookalikes", () => {
  for (const host of ["kemdikbud.go.id", "komdigi.go.id", "tvri.go.id", "ugm.ac.id", "news.detik.com", "turnbackhoax.id", "who.int"]) {
    assert.equal(isTrustedHost(host), true);
    assert.equal(isTrustedUrl(`https://${host}/artikel`), true);
  }
  for (const host of ["blogspot.com", "catatan.blogspot.com", "evil-go.id.com", "kompas.com.evil.org", "example.org", "sman1.sch.id", "sukamaju.desa.id", "kumparan.com", ""]) {
    assert.equal(isTrustedHost(host), false);
  }
  for (const bad of ["https://blogspot.com/post", "https://evil-go.id.com/news", "https://kompas.com.evil.org/", "https://sman1.sch.id/info", "https://sukamaju.desa.id/berita", "https://kumparan.com/news", "not-a-url", null]) {
    assert.equal(isTrustedUrl(bad), false);
  }
});

test("SEARCH_INCLUDE_DOMAINS fits Tavily limit without redundant/removed entries and domainGroup handles Indonesian SLDs + kompas alias", () => {
  assert.ok(SEARCH_INCLUDE_DOMAINS.length > 0 && SEARCH_INCLUDE_DOMAINS.length <= 300);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("*.go.id"), true);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("kompas.com"), true);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("komdigi.go.id"), false);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("tvri.go.id"), false);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("*.sch.id"), false);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("*.desa.id"), false);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("kumparan.com"), false);
  assert.equal(domainGroup("https://news.kompas.com/a"), "kompas.com");
  assert.equal(domainGroup("https://www.kompas.id/b"), "kompas.com");
  assert.equal(domainGroup("https://kemdikbud.go.id/a"), "kemdikbud.go.id");
  assert.equal(domainGroup("https://pusdatin.kemdikbud.go.id/b"), "kemdikbud.go.id");
  assert.equal(domainGroup("https://kemenkes.go.id/c"), "kemenkes.go.id");
  assert.equal(domainGroup("https://republika.co.id/a"), "republika.co.id");
  assert.equal(domainGroup("https://news.republika.co.id/b"), "republika.co.id");
  assert.equal(domainGroup("https://katadata.co.id/c"), "katadata.co.id");
  assert.equal(domainGroup("https://ugm.ac.id/a"), "ugm.ac.id");
  assert.equal(domainGroup("https://ui.ac.id/b"), "ui.ac.id");
  assert.equal(domainGroup("invalid"), null);
});
