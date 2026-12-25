"use client";

import React, { useState } from "react";
import { Info } from "lucide-react";

export function ChartInfoBadge({
  formula,
  scope,
}: {
  formula: string;
  scope: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label="Chart calculation info"
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/20 bg-white/5 text-slate-400 transition hover:border-hextech-gold/60 hover:text-hextech-gold"
      >
        <Info className="h-2.5 w-2.5" />
      </button>

      {open && (
        <div className="absolute left-0 top-6 z-40 w-64 rounded-xl border border-hextech-gold/45 bg-hextech-bg/95 p-3 text-left text-[11px] leading-relaxed text-slate-200 shadow-2xl backdrop-blur-xl">
          <div>
            <span className="font-semibold text-hextech-goldLight">How it&apos;s calculated:</span>{" "}
            <span className="text-slate-300">{formula}</span>
          </div>
          <div className="mt-1.5 border-t border-white/10 pt-1.5">
            <span className="font-semibold text-hextech-blue">Games used:</span>{" "}
            <span className="text-slate-300">{scope}</span>
          </div>
        </div>
      )}
    </span>
  );
}

