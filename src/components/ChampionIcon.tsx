"use client";

import React, { useEffect, useState } from "react";
import { championIconUrl, getLatestDdragonVersion } from "@/lib/champions";

export function ChampionIcon({
  championName,
  size = 28,
  className = "",
}: {
  championName: string;
  size?: number;
  className?: string;
}) {
  const [version, setVersion] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void getLatestDdragonVersion().then((v) => {
      if (active) {
        setVersion(v);
        setFailed(false);
      }
    });
    return () => {
      active = false;
    };
  }, [championName]);

  const url = championIconUrl(championName, version);

  if (!url || failed) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-[10px] font-bold text-hextech-goldLight ${className}`}
      >
        {championName.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={url}
      alt={championName}
      width={size}
      height={size}
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-lg border border-white/15 object-cover shadow-md ${className}`}
    />
  );
}
