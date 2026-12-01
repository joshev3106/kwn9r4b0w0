import test from "node:test";
import assert from "node:assert/strict";
import { isTrustedHost, isTrustedUrl, SEARCH_INCLUDE_DOMAINS } from "../src/lib/evidence/trusted-domains.mjs";

test("isTrustedHost and isTrustedUrl accept Indonesian/international trusted domains and reject blogs or lookalikes", () => {
  for (const host of ["kemdikbud.go.id", "ugm.ac.id", "news.detik.com", "turnbackhoax.id", "who.int"]) {
    assert.equal(isTrustedHost(host), true);
    assert.equal(isTrustedUrl(`https://${host}/artikel`), true);
  }
  for (const host of ["blogspot.com", "catatan.blogspot.com", "evil-go.id.com", "kompas.com.evil.org", "example.org", ""]) {
    assert.equal(isTrustedHost(host), false);
  }
  for (const bad of ["https://blogspot.com/post", "https://evil-go.id.com/news", "https://kompas.com.evil.org/", "not-a-url", null]) {
    assert.equal(isTrustedUrl(bad), false);
  }
});

test("SEARCH_INCLUDE_DOMAINS fits Tavily limit and includes official suffixes", () => {
  assert.ok(SEARCH_INCLUDE_DOMAINS.length > 0 && SEARCH_INCLUDE_DOMAINS.length <= 300);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("*.go.id"), true);
  assert.equal(SEARCH_INCLUDE_DOMAINS.includes("kompas.com"), true);
});
