import { verdicts } from "@/lib/reports/validation.mjs";
import { AlertCircleIcon, CheckCircleIcon, XCircleIcon } from "./icons";

export function VerdictBadge({ value }: { value: string }) {
  const kind = value === "valid" ? "valid" : value === "hoax" ? "hoax" : "unverified";
  return (
    <span className={`badge verdict-${kind}`}>
      {kind === "valid" ? (
        <CheckCircleIcon size={15} />
      ) : kind === "hoax" ? (
        <XCircleIcon size={15} />
      ) : (
        <AlertCircleIcon size={15} />
      )}
      {verdicts[kind]}
    </span>
  );
}
