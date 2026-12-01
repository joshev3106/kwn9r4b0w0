import { verdicts } from "@/lib/reports/validation.mjs";

export function VerdictBadge({ value }: { value: string }) {
  const kind = value === "valid" ? "valid" : value === "hoax" ? "hoax" : "unverified";
  return <span className={`badge verdict-${kind}`}><span aria-hidden="true">{kind === "valid" ? "✓" : kind === "hoax" ? "×" : "?"}</span>{verdicts[kind]}</span>;
}
