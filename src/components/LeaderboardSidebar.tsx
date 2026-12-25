"use client";

import React, { useMemo, useState } from "react";
import { Clock, Info, Plus, RefreshCw, Trophy, UserPlus } from "lucide-react";
import { PlayerLeaderboardStats, RankedInfo, SharedMatchSummary } from "@/lib/types";

const TIER_ORDER: Record<string, number> = {
  IRON: 1,
  BRONZE: 2,
  SILVER: 3,
  GOLD: 4,
  PLATINUM: 5,
  EMERALD: 6,
  DIAMOND: 7,
  MASTER: 8,
  GRANDMASTER: 9,
  CHALLENGER: 10,
};

const DIVISION_ORDER: Record<string, number> = {
  IV: 1,
  III: 2,
  II: 3,
  I: 4,
};

const APEX_TIERS = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"]);

function rankScore(info?: RankedInfo): number {
  if (!info) return -1;
  const tier = TIER_ORDER[info.tier.toUpperCase()] ?? 0;
  if (tier === 0) return -1;
  const div = APEX_TIERS.has(info.tier.toUpperCase())
    ? 4
    : DIVISION_ORDER[info.rank.toUpperCase()] ?? 0;
  return tier * 1000 + div * 200 + info.lp;
}

function tierColor(tier?: string): string {
  switch ((tier ?? "").toUpperCase()) {
    case "CHALLENGER":
      return "text-amber-300";
    case "GRANDMASTER":
      return "text-hextech-red";
    case "MASTER":
      return "text-purple-300";
    case "DIAMOND":
      return "text-sky-300";
    case "EMERALD":
      return "text-emerald-300";
    case "PLATINUM":
      return "text-teal-300";
    case "GOLD":
      return "text-hextech-gold";
    case "SILVER":
      return "text-slate-300";
    case "BRONZE":
      return "text-amber-600";
    case "IRON":
      return "text-stone-400";
    default:
      return "text-slate-500";
  }
}

function formatTier(info?: RankedInfo): string {
  if (!info) return "Unranked";
  const t = info.tier.charAt(0).toUpperCase() + info.tier.slice(1).toLowerCase();
  if (APEX_TIERS.has(info.tier.toUpperCase())) return t;
  return `${t} ${info.rank}`;
}

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

export function LeaderboardSidebar({
  players,
  sharedMatches,
  excludedQueueIds = [],
  focusedPlayerId,
  isSyncing,
  onSelectPlayer,
  onAddPlayer,
}: {
  players: PlayerLeaderboardStats[];
  sharedMatches: SharedMatchSummary[];
  excludedQueueIds?: number[];
  totalHoursPlayed?: number;
  focusedPlayerId: string | null;
  isSyncing: boolean;
  onSelectPlayer: (riotId: string) => void;
  onAddPlayer: (riotId: string) => Promise<void>;
}) {
  const [queueMode, setQueueMode] = useState<"all" | "solo" | "flex">("all");
  const [showAdd, setShowAdd] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [newRiotId, setNewRiotId] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);

  const groupTotals = useMemo(() => {
    const totalGames = sharedMatches.length;
    const wins = sharedMatches.filter((m) => m.win).length;
    const losses = totalGames - wins;
    const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;
    const hours = +(
      sharedMatches.reduce((s, m) => s + m.gameDuration, 0) / 3600
    ).toFixed(1);

    const byStackSize = [2, 3, 4, 5].map((size) => {
      const subset = sharedMatches.filter((m) => m.players.length === size);
      const w = subset.filter((m) => m.win).length;
      const l = subset.length - w;
      const wr = subset.length > 0 ? Math.round((w / subset.length) * 100) : 0;
      return { size, total: subset.length, wins: w, losses: l, winRate: wr };
    });

    return { totalGames, wins, losses, winRate, hours, byStackSize };
  }, [sharedMatches]);

  const playerStatsMap = useMemo(() => {
    const map = new Map<string, { games: number; wins: number; hours: number }>();
    for (const m of sharedMatches) {
      for (const mp of m.players) {
        const cur = map.get(mp.riotId) ?? { games: 0, wins: 0, hours: 0 };
        cur.games += 1;
        if (m.win) cur.wins += 1;
        cur.hours += m.gameDuration / 3600;
        map.set(mp.riotId, cur);
      }
    }
    return map;
  }, [sharedMatches]);

  const ranked = useMemo(() => {
    return [...players].sort((a, b) => {
      const ra = queueMode === "flex" ? a.rankedFlex : a.rankedSolo;
      const rb = queueMode === "flex" ? b.rankedFlex : b.rankedSolo;
      const diff = rankScore(rb) - rankScore(ra);
      if (diff !== 0) return diff;
      const ga = playerStatsMap.get(a.riotId)?.games ?? 0;
      const gb = playerStatsMap.get(b.riotId)?.games ?? 0;
      return gb - ga;
    });
  }, [players, queueMode, playerStatsMap]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRiotId.trim();
    const hashIdx = trimmed.lastIndexOf("#");
    if (hashIdx <= 0 || hashIdx === trimmed.length - 1) {
      setInputError("Use Name#TAG format");
      return;
    }
    setInputError(null);
    setNewRiotId("");
    setShowAdd(false);
    await onAddPlayer(trimmed);
  };

  return (
    <aside className="w-full shrink-0 lg:w-64 xl:w-72">
      <div className="space-y-3 rounded-xl border border-hextech-border bg-hextech-card p-4 shadow-lg lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-hextech-gold" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-hextech-goldLight">
              Ranked Ladder
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowAdd((prev) => !prev);
              setInputError(null);
            }}
            disabled={isSyncing}
            className="inline-flex items-center gap-1 rounded-lg border border-hextech-gold/50 bg-hextech-gold/15 px-2.5 py-1 text-xs font-semibold text-hextech-gold transition hover:bg-hextech-gold hover:text-hextech-bg disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Player
          </button>
        </div>

        {/* Queue Mode Toggle: All / Solo/Duo / Flex */}
        <div className="grid grid-cols-3 rounded-lg border border-white/10 bg-black/25 p-0.5 text-[11px]">
          {(
            [
              { id: "all", label: "All" },
              { id: "solo", label: "Solo/Duo" },
              { id: "flex", label: "Flex" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setQueueMode(opt.id)}
              className={`rounded-md py-1 font-medium transition ${
                queueMode === opt.id
                  ? "bg-hextech-gold/20 text-hextech-goldLight"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {showAdd && (
          <form onSubmit={handleSubmit} className="space-y-2 rounded-lg bg-white/5 p-3">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Riot ID (Name#TAG)
            </label>
            <input
              type="text"
              value={newRiotId}
              onChange={(e) => setNewRiotId(e.target.value)}
              placeholder="PlayerName#NA1"
              autoFocus
              className="w-full rounded-md border border-hextech-border bg-hextech-bg px-2.5 py-1.5 text-xs text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
            />
            {inputError && <p className="text-[11px] text-hextech-red">{inputError}</p>}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isSyncing || !newRiotId.trim()}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-hextech-gold px-2.5 py-1.5 text-xs font-semibold text-hextech-bg transition hover:bg-hextech-goldLight disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add &amp; Sync
              </button>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {isSyncing && (
          <div className="flex items-center gap-2 rounded-lg border border-hextech-blue/30 bg-hextech-blue/10 px-3 py-2 text-xs text-hextech-blue">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            <span>Syncing Riot matches...</span>
          </div>
        )}

        {ranked.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            No players loaded yet.
          </p>
        ) : (
          <div className="space-y-1.5">
            {ranked.map((p, idx) => {
              const isFocused = focusedPlayerId === p.riotId;
              const info = queueMode === "flex" ? p.rankedFlex : p.rankedSolo;
              const qStats = playerStatsMap.get(p.riotId) ?? { games: 0, wins: 0, hours: 0 };
              const fallbackQueueMatches =
                queueMode === "all"
                  ? sharedMatches
                  : sharedMatches.filter((m) => m.queueId === (queueMode === "solo" ? 420 : 440));
              const fallbackPlayerMatches = fallbackQueueMatches.filter((m) =>
                m.players.some((mp) => mp.riotId === p.riotId)
              );
              const indivHours = (() => {
                if (p.allHoursByQueue) {
                  if (queueMode === "solo") return p.allHoursByQueue[420] ?? 0;
                  if (queueMode === "flex") return p.allHoursByQueue[440] ?? 0;
                  return Object.entries(p.allHoursByQueue)
                    .filter(([q]) => !excludedQueueIds.includes(Number(q)))
                    .reduce((s, [, h]) => s + h, 0);
                }
                return fallbackPlayerMatches.reduce((s, m) => s + m.gameDuration / 3600, 0);
              })();
              const indivGames = (() => {
                if (p.allGamesByQueue) {
                  if (queueMode === "solo") return p.allGamesByQueue[420] ?? 0;
                  if (queueMode === "flex") return p.allGamesByQueue[440] ?? 0;
                  return Object.entries(p.allGamesByQueue)
                    .filter(([q]) => !excludedQueueIds.includes(Number(q)))
                    .reduce((s, [, g]) => s + g, 0);
                }
                return fallbackPlayerMatches.length || (queueMode === "all" ? qStats.games : 0);
              })();
              return (
                <button
                  key={p.riotId}
                  type="button"
                  onClick={() => onSelectPlayer(p.riotId)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                    isFocused
                      ? "border-hextech-gold/60 bg-hextech-gold/15"
                      : "border-white/5 bg-white/5 hover:border-white/15 hover:bg-white/10"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`w-5 shrink-0 font-mono font-bold ${
                        idx === 0
                          ? "text-hextech-gold"
                          : idx === 1
                          ? "text-slate-200"
                          : idx === 2
                          ? "text-amber-600"
                          : "text-slate-500"
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-hextech-goldLight">
                        {shortName(p.riotId)}
                      </div>
                      <div className={`text-[11px] font-medium ${tierColor(info?.tier)}`}>
                        {formatTier(info)}
                      </div>
                      <div className="text-[10px] text-hextech-gold">
                        {indivHours.toFixed(1)} hrs &bull; {indivGames}G
                      </div>
                    </div>
                  </div>
                  <div className="ml-2 shrink-0 text-right">
                    {info ? (
                      <>
                        <div className="font-mono font-bold text-hextech-goldLight">
                          {info.lp} LP
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {info.wins}W-{info.losses}L
                        </div>
                      </>
                    ) : (
                      <div className="text-[10px] text-slate-500">—</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Group Totals Summary */}
        <div className="space-y-2 border-t border-white/10 pt-3 text-xs">
          <div className="flex items-center justify-between text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span>Shared Games</span>
              <button
                type="button"
                onClick={() => setShowInfo((v) => !v)}
                title="What do Group Games and W - L mean?"
                className="text-slate-400 transition hover:text-hextech-gold"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </span>
            <span className="font-mono font-semibold text-hextech-goldLight">
              {groupTotals.totalGames}
            </span>
          </div>

            {showInfo && (
              <div className="rounded-lg border border-hextech-gold/30 bg-black/40 p-2.5 text-[11px] leading-relaxed text-slate-300">
                <strong className="text-hextech-gold">Group Games &amp; W - L</strong> count any
                match where <strong className="text-hextech-goldLight">at least 2 members</strong>{" "}
                of this Leaguerboard roster played together on the{" "}
                <strong className="text-hextech-goldLight">same team</strong> (solo games are
                excluded).
              </div>
            )}

            <div className="flex items-center justify-between text-slate-300">
              <span>Group W - L</span>
              <span className="font-mono font-semibold text-hextech-blue">
                {groupTotals.wins}W - {groupTotals.losses}L ({groupTotals.winRate}%)
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-hextech-gold" />
                Hours Played
              </span>
              <span className="font-mono font-bold text-hextech-gold">
                {groupTotals.hours} hrs
              </span>
            </div>

            {/* Winrate by Stack Size (2, 3, 4, 5) */}
            <div className="pt-1">
              <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Winrate by Stack Size
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {groupTotals.byStackSize.map((s) => (
                  <div
                    key={s.size}
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-300">{s.size}-Stack</span>
                      <span
                        className={`font-mono font-bold ${
                          s.total === 0
                            ? "text-slate-500"
                            : s.winRate >= 50
                            ? "text-emerald-300"
                            : "text-hextech-red"
                        }`}
                      >
                        {s.total > 0 ? `${s.winRate}%` : "—"}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                      {s.total > 0 ? `${s.wins}W-${s.losses}L (${s.total}G)` : "0 games"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
        </div>
      </div>
    </aside>
  );
}
