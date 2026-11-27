
"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

interface WalletAddressProps {
  address: string;
  visibleChars?: number;
  showCopy?: boolean;
  className?: string;
}

export function WalletAddress({
  address,
  visibleChars = 4,
  showCopy = true,
  className,
}: WalletAddressProps) {
  const [copied, setCopied] = useState(false);

  const shortenedAddress =
    address.length > visibleChars * 2 + 3
      ? `${address.slice(0, visibleChars)}...${address.slice(-visibleChars)}`
      : address;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-2",
        className
      )}
    >
      <span
        title={address}
        className="truncate font-data text-[11px] tracking-[-0.04em] text-foreground-secondary"
      >
        {shortenedAddress}
      </span>

      {showCopy && (
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? "Address copied" : "Copy wallet address"}
          title={copied ? "Copied" : "Copy address"}
          className={cn(
            "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded",
            "text-foreground-faint transition-colors",
            "hover:bg-surface-active hover:text-foreground"
          )}
        >
          {copied ? (
            <Check size={12} className="text-success" />
          ) : (
            <Copy size={12} />
          )}
        </button>
      )}
    </span>
  );
}
