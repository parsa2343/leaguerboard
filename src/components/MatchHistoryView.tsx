"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Clock, ExternalLink, History, Skull, X } from "lucide-react";
import { ChampionIcon } from "@/components/ChampionIcon";
import { displayChampionName } from "@/lib/champions";
import { queueLabel } from "@/lib/queues";
import { LaneRole, LeaderboardDataset, SharedMatchSummary } from "@/lib/types";

const LANE_FILTERS: Array<{ id: "ALL" | LaneRole; label: string; short: string }> = [
  { id: "ALL", label: "All Lanes", short: "ALL" },
  { id: "TOP", label: "Top", short: "TOP" },
  { id: "JUNGLE", label: "Jungle", short: "JGL" },
  { id: "MIDDLE", label: "Mid", short: "MID" },
  { id: "BOTTOM", label: "ADC", short: "ADC" },
  { id: "UTILITY", label: "Support", short: "SUP" },
];

function roleBadge(role?: LaneRole): string | null {
  if (!role) return null;
  return LANE_FILTERS.find((l) => l.id === role)?.short ?? role;
}

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function formatTimestamp(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function opggRegionSlug(region: string): string {
  switch (region.toUpperCase()) {
    case "NA1":
      return "na";
    case "EUW1":
      return "euw";
    case "EUN1":
      return "eune";
    case "KR":
      return "kr";
    case "BR1":
      return "br";
    case "LA1":
      return "lan";
    case "LA2":
      return "las";
    case "OC1":
      return "oce";
    case "JP1":
      return "jp";
    case "TR1":
      return "tr";
    case "RU":
      return "ru";
    default:
      return "na";
  }
}

function buildOpggSummonerUrl(region: string, riotId: string): string {
  const [gameName, tagLine = "NA1"] = riotId.split("#");
  const slug = opggRegionSlug(region);
  return `https://op.gg/lol/summoners/${slug}/${encodeURIComponent(
    gameName.trim()
  )}-${encodeURIComponent(tagLine.trim())}`;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MatchHistoryView({
  data,
  focusedPlayerId,
}: {
  data: LeaderboardDataset;
  focusedPlayerId?: string | null;
}) {
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>(
    focusedPlayerId ? [focusedPlayerId] : []
  );

  useEffect(() => {
    if (focusedPlayerId) {
      setSelectedPlayers([focusedPlayerId]);
    }
  }, [focusedPlayerId]);
  const [queueFilter, setQueueFilter] = useState<string>("ALL");
  const [laneFilter, setLaneFilter] = useState<"ALL" | LaneRole>("ALL");
  const [resultFilter, setResultFilter] = useState<"ALL" | "WIN" | "LOSS">("ALL");
  const [expandedMatches, setExpandedMatches] = useState<Record<string, boolean>>({});

  const togglePlayer = (riotId: string) => {
    setSelectedPlayers((prev) =>
      prev.includes(riotId) ? prev.filter((id) => id !== riotId) : [...prev, riotId]
    );
  };

  const toggleExpand = (matchId: string) => {
    setExpandedMatches((prev) => ({ ...prev, [matchId]: !prev[matchId] }));
  };

  const availableQueueLabels = useMemo(() => {
    const set = new Set<string>();
    for (const m of data.sharedMatches) {
      set.add(queueLabel(m.queueId));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data.sharedMatches]);

  const filteredMatches = useMemo(() => {
    return data.sharedMatches.filter((m: SharedMatchSummary) => {
      if (queueFilter !== "ALL" && queueLabel(m.queueId) !== queueFilter) return false;
      if (resultFilter === "WIN" && !m.win) return false;
      if (resultFilter === "LOSS" && m.win) return false;
      if (selectedPlayers.length > 0) {
        const inMatch = new Set(m.players.map((p) => p.riotId));
        for (const reqPlayer of selectedPlayers) {
          if (!inMatch.has(reqPlayer)) return false;
        }
        if (laneFilter !== "ALL") {
          const anySelectedInLane = selectedPlayers.some((reqPlayer) =>
            m.players.some((p) => p.riotId === reqPlayer && p.teamPosition === laneFilter)
          );
          if (!anySelectedInLane) return false;
        }
      } else if (laneFilter !== "ALL") {
        if (!m.players.some((p) => p.teamPosition === laneFilter)) return false;
      }
      return true;
    });
  }, [data.sharedMatches, queueFilter, laneFilter, resultFilter, selectedPlayers]);

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <div className="space-y-4 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <History className="h-5 w-5 text-hextech-gold" />
              Shared Match History
            </h2>
            <p className="text-sm text-slate-400">
              Select one or more players to filter to matches where all selected friends played together.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={queueFilter}
              onChange={(e) => setQueueFilter(e.target.value)}
              className="rounded-lg border border-hextech-border bg-hextech-bg px-3 py-1.5 text-xs text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
            >
              <option value="ALL">All Queues</option>
              {availableQueueLabels.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={laneFilter}
              onChange={(e) => setLaneFilter(e.target.value as "ALL" | LaneRole)}
              className="rounded-lg border border-hextech-border bg-hextech-bg px-3 py-1.5 text-xs text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
            >
              {LANE_FILTERS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>

            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value as "ALL" | "WIN" | "LOSS")}
              className="rounded-lg border border-hextech-border bg-hextech-bg px-3 py-1.5 text-xs text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
            >
              <option value="ALL">All Results</option>
              <option value="WIN">Wins Only</option>
              <option value="LOSS">Losses Only</option>
            </select>
          </div>
        </div>

        {/* Multi-player pill selector */}
        <div className="flex flex-wrap items-center gap-2">
          {data.players.map((p) => {
            const active = selectedPlayers.includes(p.riotId);
            return (
              <button
                key={p.riotId}
                type="button"
                onClick={() => togglePlayer(p.riotId)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${active
                    ? "border-hextech-gold bg-hextech-gold text-hextech-bg"
                    : "border-hextech-border bg-hextech-bg text-slate-300 hover:border-hextech-gold/60"
                  }`}
              >
                {shortName(p.riotId)}
              </button>
            );
          })}

          {selectedPlayers.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedPlayers([])}
              className="inline-flex items-center gap-1 rounded-full border border-hextech-red/40 bg-hextech-red/10 px-2.5 py-1 text-xs text-hextech-red hover:bg-hextech-red/20"
            >
              <X className="h-3 w-3" />
              Clear ({selectedPlayers.length})
            </button>
          )}
        </div>

        <div className="text-xs text-slate-400">
          Showing <span className="font-semibold text-hextech-goldLight">{filteredMatches.length}</span> of{" "}
          {data.sharedMatches.length} shared matches
          {selectedPlayers.length > 0 && (
            <span>
              {" "}
              with{" "}
              <span className="text-hextech-blue">
                {selectedPlayers.map(shortName).join(" + ")}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Match List */}
      {filteredMatches.length === 0 ? (
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-8 text-center text-sm text-slate-400">
          No shared matches match the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredMatches.map((m, idx) => {
            const matchKey = `${m.matchId}-${idx}`;
            const isExpanded = !!expandedMatches[matchKey];
            return (
              <div
                key={matchKey}
                className={`rounded-xl border bg-hextech-card p-4 shadow transition-colors ${m.win ? "border-emerald-500/30" : "border-hextech-red/30"
                  }`}
              >
                {/* Match Header */}
                <div className="flex flex-col justify-between gap-2 border-b border-hextech-border/70 pb-3 sm:flex-row sm:items-center">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`rounded-md px-2.5 py-0.5 text-xs font-bold uppercase ${m.win
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-hextech-red/15 text-hextech-red"
                        }`}
                    >
                      {m.win ? "Victory" : "Defeat"}
                    </span>
                    <span className="text-sm font-semibold text-hextech-goldLight">
                      {queueLabel(m.queueId)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDuration(m.gameDuration)}
                    </span>
                    <span className="text-xs text-slate-500">{formatDate(m.gameCreation)}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    {m.steals.length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(matchKey)}
                        className="inline-flex items-center gap-1 rounded-md border border-hextech-red/40 bg-hextech-red/10 px-2.5 py-1 text-xs font-semibold text-hextech-red hover:bg-hextech-red/20"
                      >
                        <Skull className="h-3.5 w-3.5" />
                        {m.steals.length} Kill {m.steals.length === 1 ? "Steal" : "Steals"}
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    {m.players[0] && (
                      <a
                        href={buildOpggSummonerUrl(
                          data.region,
                          selectedPlayers[0] && m.players.some((p) => p.riotId === selectedPlayers[0])
                            ? selectedPlayers[0]
                            : m.players[0].riotId
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-hextech-blue/40 bg-hextech-blue/10 px-2.5 py-1 text-xs font-medium text-hextech-blue transition hover:bg-hextech-blue/20"
                      >
                        OP.GG
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <span className="font-mono text-[11px] text-slate-500">{m.matchId}</span>
                  </div>
                </div>

                {/* Squad Players Grid */}
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {m.players.map((p) => {
                    const ksTimes = m.steals
                      .filter((ev) => ev.killer === p.riotId)
                      .map((ev) => formatTimestamp(ev.timestampMs));
                    const robbedTimes = m.steals
                      .filter((ev) => ev.victimFrom === p.riotId)
                      .map((ev) => formatTimestamp(ev.timestampMs));
                    return (
                      <div
                        key={p.riotId}
                        className={`rounded-lg border px-3 py-2 text-xs ${selectedPlayers.includes(p.riotId)
                            ? "border-hextech-gold/60 bg-hextech-gold/10"
                            : "border-hextech-border/70 bg-hextech-bg/60"
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <ChampionIcon championName={p.championName} size={28} />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-hextech-goldLight">
                                {shortName(p.riotId)}
                              </div>
                              <div className="truncate text-[11px] text-hextech-blue">
                                {displayChampionName(p.championName)}
                                {roleBadge(p.teamPosition) && (
                                  <span className="ml-1.5 rounded bg-white/10 px-1 py-0.5 text-[9px] font-semibold text-slate-300">
                                    {roleBadge(p.teamPosition)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-slate-300">
                          <span className="font-mono">
                            {p.kills}/{p.deaths}/{p.assists}
                          </span>
                          <span className="text-slate-400">
                            {(p.damageShare * 100).toFixed(0)}% dmg
                          </span>
                        </div>
                        {(p.killSteals > 0 || p.stolenFromMe > 0) && (
                          <div className="mt-1 flex flex-col gap-0.5 text-[11px]">
                            {p.killSteals > 0 && (
                              <span className="text-hextech-red">
                                KS: {p.killSteals}
                                {ksTimes.length > 0 && (
                                  <span className="ml-1 font-mono text-slate-400">
                                    ({ksTimes.join(", ")})
                                  </span>
                                )}
                              </span>
                            )}
                            {p.stolenFromMe > 0 && (
                              <span className="text-hextech-blue">
                                Robbed: {p.stolenFromMe}
                                {robbedTimes.length > 0 && (
                                  <span className="ml-1 font-mono text-slate-400">
                                    ({robbedTimes.join(", ")})
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Expanded Kill Steals in this Match */}
                {isExpanded && m.steals.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-hextech-border/70 pt-3">
                    {m.steals.map((ev, idx) => (
                      <div
                        key={`${ev.timestampMs}-${idx}`}
                        className="flex items-center justify-between rounded-md bg-hextech-bg/80 px-3 py-1.5 text-xs"
                      >
                        <div>
                          <span className="mr-2 font-mono text-slate-400">
                            [{formatTimestamp(ev.timestampMs)}]
                          </span>
                          <span className="font-semibold text-hextech-red">
                            {shortName(ev.killer)}
                          </span>{" "}
                          ({ev.killerChampion}) stole {ev.enemyChampion}
                          {ev.stealAbility && (
                            <span
                              title={ev.stealSpellName}
                              className="mx-1 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-hextech-goldLight"
                            >
                              {ev.stealAbility}
                            </span>
                          )}
                          {ev.igniteUsed && ev.stealAbility !== "Ignite" && (
                            <span className="mr-1 rounded bg-orange-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-orange-300">
                              Ignite
                            </span>
                          )}{" "}
                          from{" "}
                          <span className="font-medium text-hextech-blue">
                            {shortName(ev.victimFrom)}
                          </span>{" "}
                          ({ev.victimFromChampion})
                        </div>
                        <div className="font-mono text-hextech-gold">
                          {(ev.killerDamageShare * 100).toFixed(1)}% dmg ({ev.killerDamage}/
                          {ev.totalTeammateDamage})
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

