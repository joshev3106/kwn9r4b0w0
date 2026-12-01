"use client";

import { useState } from "react";
import { DownloadIcon, ShareIcon } from "./icons";

export function ReportActions({ claim }: { claim: string }) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Detect-In: ${claim}`, url });
        return;
      } catch {
        /* Fallback to clipboard copy if user dismissed share dialog. */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="aside-actions">
      <button type="button" className="button primary" onClick={() => void handleShare()}>
        <ShareIcon size={16} />
        {copied ? "Tautan Disalin" : "Bagikan Laporan"}
      </button>
      <button type="button" className="button subtle" onClick={() => window.print()}>
        <DownloadIcon size={16} />
        Unduh Salinan PDF
      </button>
    </div>
  );
}
