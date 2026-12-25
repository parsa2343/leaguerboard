"use client";

import React, { useState } from "react";
import { AlertOctagon, Trophy } from "lucide-react";
import { LaneRole } from "@/lib/types";

export interface RiftLanePin {
  role: LaneRole;
  short: string;
  label: string;
  playerCount?: number;
  topCarry?: {
    riotId: string;
    carryScore: number;
    games?: number;
    winRate?: number;
    kda?: number;
  };
  worstInt?: {
    riotId: string;
    intGames: number;
    games: number;
  };
}

interface Rift3DMapProps {
  lanes: RiftLanePin[];
  selectedRole: LaneRole;
  onSelectRole: (role: LaneRole) => void;
}

const LANE_PIN_POSITIONS: Record<
  LaneRole,
  { xPct: number; yPct: number; cardPos: "bottom" | "top" }
> = {
  TOP: { xPct: 24, yPct: 19, cardPos: "bottom" },
  JUNGLE: { xPct: 33, yPct: 47, cardPos: "top" },
  MIDDLE: { xPct: 50, yPct: 43, cardPos: "top" },
  BOTTOM: { xPct: 79, yPct: 68, cardPos: "top" },
  UTILITY: { xPct: 61, yPct: 80, cardPos: "top" },
};

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function RoleLogo({ role, active }: { role: LaneRole; active: boolean }) {
  const accent = active ? "#F0E6D2" : "#C8AA6E";
  const muted = "rgba(255,255,255,0.22)";

  switch (role) {
    case "TOP":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path d="M4 17V4H17L14 7H7V14L4 17Z" fill={accent} />
          <path d="M20 7V20H7L10 17H17V10L20 7Z" fill={muted} />
          <rect x="10" y="10" width="4" height="4" fill={muted} />
        </svg>
      );
    case "JUNGLE":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="M12 3C9.5 6.5 8 9.5 8 13C8 15.5 9.5 18 12 20.5C14.5 18 16 15.5 16 13C16 9.5 14.5 6.5 12 3Z"
            fill={accent}
          />
          <path d="M4 9C6 10.5 7 13 7 16.5C5 15 4 12.5 4 9Z" fill={accent} opacity="0.85" />
          <path d="M20 9C18 10.5 17 13 17 16.5C19 15 20 12.5 20 9Z" fill={accent} opacity="0.85" />
        </svg>
      );
    case "MIDDLE":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path d="M4 17L17 4H20V7L7 20H4V17Z" fill={accent} />
          <path d="M4 11V4H11L8.5 6.5H6.5V8.5L4 11Z" fill={muted} />
          <path d="M20 13V20H13L15.5 17.5H17.5V15.5L20 13Z" fill={muted} />
        </svg>
      );
    case "BOTTOM":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path d="M20 7V20H7L10 17H17V10L20 7Z" fill={accent} />
          <path d="M4 17V4H17L14 7H7V14L4 17Z" fill={muted} />
          <rect x="10" y="10" width="4" height="4" fill={muted} />
        </svg>
      );
    case "UTILITY":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="M12 4L14.8 8.5L20 7.5L17 13L12 20L7 13L4 7.5L9.2 8.5L12 4Z"
            fill={accent}
          />
          <circle cx="12" cy="11.5" r="2" fill="#060d1c" />
        </svg>
      );
  }
}

export function Rift3DMap({ lanes, selectedRole, onSelectRole }: Rift3DMapProps) {
  const [hoveredRole, setHoveredRole] = useState<LaneRole | null>(null);

  return (
    <div className="relative aspect-[3/2] w-full select-none rounded-xl border border-white/15 bg-[#060d1c] shadow-inner">
      <div className="absolute inset-0 overflow-hidden rounded-xl">
        <img
          src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/summoners-rift-3d.jpg`}
          alt="Summoner's Rift 3D Map"
          draggable={false}
          className="h-full w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060d1c]/45 via-transparent to-[#060d1c]/20" />
      </div>

      {/* Interactive Role Logos + Hover Info Popover */}
      {lanes.map((lane) => {
        const pos = LANE_PIN_POSITIONS[lane.role];
        const active = selectedRole === lane.role;
        const isHovered = hoveredRole === lane.role;
        const worstInt = lane.worstInt;
        const topCarry = lane.topCarry;

        return (
          <div
            key={lane.role}
            style={{ left: `${pos.xPct}%`, top: `${pos.yPct}%` }}
            onMouseEnter={() => setHoveredRole(lane.role)}
            onMouseLeave={() => setHoveredRole((prev) => (prev === lane.role ? null : prev))}
            className={`absolute -translate-x-1/2 -translate-y-1/2 ${
              isHovered ? "z-30" : active ? "z-20" : "z-10"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectRole(lane.role)}
              aria-label={`Select ${lane.label}`}
              className={`group flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition-all ${
                active
                  ? "scale-110 border-hextech-gold bg-hextech-bg/90 shadow-[0_0_20px_rgba(200,170,110,0.65)]"
                  : "border-white/30 bg-hextech-bg/80 hover:scale-110 hover:border-hextech-gold/80"
              }`}
            >
              <RoleLogo role={lane.role} active={active} />
            </button>

            {isHovered && (
              <div
                className={`pointer-events-none absolute left-1/2 w-56 -translate-x-1/2 rounded-xl border border-hextech-gold/45 bg-hextech-bg/95 p-3 text-left shadow-2xl backdrop-blur-xl ${
                  pos.cardPos === "bottom" ? "top-12" : "bottom-12"
                }`}
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-hextech-gold">
                    {lane.label}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {lane.playerCount ?? 0} players
                  </span>
                </div>

                {topCarry ? (
                  <div className="mt-2 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <Trophy className="h-3 w-3 text-hextech-gold" />
                        #1 Carry
                      </span>
                      <span className="font-mono font-bold text-hextech-blue">
                        {topCarry.carryScore.toFixed(1)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-hextech-goldLight">
                        {shortName(topCarry.riotId)}
                      </span>
                      <span className="font-mono text-[11px] text-slate-300">
                        {topCarry.games ?? 0}G
                        {topCarry.winRate !== undefined
                          ? ` · ${Math.round(topCarry.winRate * 100)}% WR`
                          : ""}
                        {topCarry.kda !== undefined ? ` · ${topCarry.kda.toFixed(2)} KDA` : ""}
                      </span>
                    </div>

                    {worstInt && worstInt.intGames > 0 && (
                      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 text-hextech-red">
                          <AlertOctagon className="h-3 w-3" />
                          {shortName(worstInt.riotId)}
                        </span>
                        <span className="font-mono text-hextech-red">
                          {Math.round((worstInt.intGames / Math.max(1, worstInt.games)) * 100)}% (
                          {worstInt.intGames}/{worstInt.games}G)
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-2 text-xs text-slate-400">No games recorded yet.</div>
                )}

                <div className="mt-2 text-[10px] text-slate-500">Click logo to filter table</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
