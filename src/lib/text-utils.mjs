// List markers / bullets that users paste from chats or articles ("- ", "• ", "1. ", "2)").
const LIST_MARKER = /^[ \t]*(?:[-*•▪◦·‣–—]+|\(?\d{1,2}[.)])[ \t]+/gmu;

export const RAW_URL_PATTERN = /https?:\/\/|www\./i;

/** Remove leading list markers per line and surrounding whitespace. Content is never rewritten. */
export function normalizeClaimText(text) {
  if (typeof text !== "string") return text;
  return text.replace(/\r\n?/g, "\n").replace(LIST_MARKER, "").trim();
}

export function containsRawUrl(text) {
  return typeof text === "string" && RAW_URL_PATTERN.test(text);
}

export function codePointLength(text) {
  return typeof text === "string" ? Array.from(text).length : 0;
}

export function sliceCodePoints(text, max) {
  if (typeof text !== "string") return "";
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join("");
}
