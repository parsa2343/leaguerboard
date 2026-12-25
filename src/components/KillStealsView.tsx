"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpDown, Flame, Layers, ShieldAlert, Skull, Trophy, Users } from "lucide-react";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { queueLabel } from "@/lib/queues";
import { LeaderboardDataset, PlayerLeaderboardStats } from "@/lib/types";

const PALETTE = [
  "#0AC8B9",
  "#C8AA6E",
  "#E84057",
  "#60A5FA",
  "#A78BFA",
  "#34D399",
  "#FBBF24",
  "#F472B6",
  "#FB923C",
  "#94A3B8",
];

type SortKey =
  | "killSteals"
  | "ksRate"
  | "ksTakedownRate"
  | "ksPerGame"
  | "gamesPlayedTogether"
  | "totalKills"
  | "killsStolenFromMe"
  | "avgKsDamageShare";

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function pct(val: number, digits = 1): string {
  return `${(val * 100).toFixed(digits)}%`;
}

export function KillStealsView({
  data,
  ksThresholdPct,
  onKsThresholdChange,
  isReanalyzing,
}: {
  data: LeaderboardDataset;
  ksThresholdPct?: number;
  onKsThresholdChange?: (nextPct: number) => void;
  isReanalyzing?: boolean;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("killSteals");
  const [sortDesc, setSortDesc] = useState<boolean>(true);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDesc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortDesc(true);
    }
  };

  const sortedPlayers = useMemo(() => {
    const copy = [...data.players];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      return sortDesc ? bv - av : av - bv;
    });
    return copy;
  }, [data.players, sortKey, sortDesc]);

  const sortedVictims = useMemo(
    () => [...data.players].sort((a, b) => b.killsStolenFromMe - a.killsStolenFromMe),
    [data.players]
  );

  const topThief = useMemo(
    () => [...data.players].sort((a, b) => b.killSteals - a.killSteals)[0],
    [data.players]
  );

  const topKsRate = useMemo(
    () =>
      [...data.players]
        .filter((p) => p.totalKills > 0)
        .sort((a, b) => b.ksRate - a.ksRate)[0],
    [data.players]
  );

  const topVictim = useMemo(
    () => [...data.players].sort((a, b) => b.killsStolenFromMe - a.killsStolenFromMe)[0],
    [data.players]
  );

  const mostGames = useMemo(
    () => [...data.players].sort((a, b) => b.gamesPlayedTogether - a.gamesPlayedTogether)[0],
    [data.players]
  );

  // Build stacked bar chart data: X-axis = victim (most kills stolen from), stacks = each thief
  const { victimChartData, thiefKeys } = useMemo(() => {
    const thievesSet = new Set<string>();
    for (const p of data.players) {
      for (const thief of Object.keys(p.stolenByBreakdown)) {
        if ((p.stolenByBreakdown[thief] ?? 0) > 0) {
          thievesSet.add(thief);
        }
      }
    }
    const thiefKeys = Array.from(thievesSet);

    const rows = [...data.players]
      .sort((a, b) => b.killsStolenFromMe - a.killsStolenFromMe)
      .map((p) => {
        const row: Record<string, string | number> = {
          name: shortName(p.riotId),
          fullRiotId: p.riotId,
          totalStolen: p.killsStolenFromMe,
        };
        for (const thief of thiefKeys) {
          row[thief] = p.stolenByBreakdown[thief] ?? 0;
        }
        return row;
      });

    return { victimChartData: rows, thiefKeys };
  }, [data.players]);

  // Build stacked bar chart data for Criminals: X-axis = criminal, stacks = each victim they stole from
  const { criminalChartData, victimKeys } = useMemo(() => {
    const victimsSet = new Set<string>();
    const stoleFromMap = new Map<string, Record<string, number>>();

    for (const victim of data.players) {
      for (const [thief, count] of Object.entries(victim.stolenByBreakdown)) {
        if (count > 0) {
          victimsSet.add(victim.riotId);
          const entry = stoleFromMap.get(thief) ?? {};
          entry[victim.riotId] = (entry[victim.riotId] ?? 0) + count;
          stoleFromMap.set(thief, entry);
        }
      }
    }

    const victimKeys = Array.from(victimsSet);
    const rows = [...data.players]
      .sort((a, b) => b.killSteals - a.killSteals)
      .map((p) => {
        const breakdown = stoleFromMap.get(p.riotId) ?? {};
        const row: Record<string, string | number> = {
          name: shortName(p.riotId),
          fullRiotId: p.riotId,
          totalKS: p.killSteals,
        };
        for (const v of victimKeys) {
          row[v] = breakdown[v] ?? 0;
        }
        return row;
      });

    return { criminalChartData: rows, victimKeys };
  }, [data.players]);

  const { queueChartData, queueLabels } = useMemo(() => {
    const labelSet = new Set<string>();
    const playerLabelCounts = new Map<string, Record<string, number>>();

    for (const p of data.players) {
      const counts: Record<string, number> = {};
      for (const [qStr, count] of Object.entries(p.stealsByQueue)) {
        if (count > 0) {
          const label = queueLabel(Number(qStr));
          labelSet.add(label);
          counts[label] = (counts[label] ?? 0) + count;
        }
      }
      playerLabelCounts.set(p.riotId, counts);
    }

    const queueLabels = Array.from(labelSet).sort((a, b) => a.localeCompare(b));

    const rows = [...data.players]
      .sort((a, b) => b.killSteals - a.killSteals)
      .map((p) => {
        const counts = playerLabelCounts.get(p.riotId) ?? {};
        const row: Record<string, string | number> = {
          name: shortName(p.riotId),
          totalKS: p.killSteals,
        };
        for (const label of queueLabels) {
          row[label] = counts[label] ?? 0;
        }
        return row;
      });

    return { queueChartData: rows, queueLabels, playerLabelCounts };
  }, [data.players]);

  const thresholdPct = ksThresholdPct ?? Math.round(data.ksThreshold * 100);

  return (
    <div className="space-y-6">
      {/* KS % of Even Share Control (Kill Steals Page Only) */}
      {onKsThresholdChange && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hextech-border bg-hextech-card px-4 py-3 shadow-lg">
          <div className="text-xs text-slate-300">
            <span className="font-semibold text-hextech-goldLight">Kill Steal Threshold:</span>{" "}
            Counts a kill as stolen when the killer dealt &le;{" "}
            <span className="font-mono font-semibold text-hextech-gold">{thresholdPct}%</span> of
            an even team damage share ({Math.round(thresholdPct / 2)}% for 2,{" "}
            {(thresholdPct / 3).toFixed(1)}% for 3, {(thresholdPct / 4).toFixed(1)}% for 4,{" "}
            {Math.round(thresholdPct / 5)}% for 5).
          </div>
          <div
            onWheel={(e) => {
              e.preventDefault();
              onKsThresholdChange(thresholdPct + (e.deltaY < 0 ? 5 : -5));
            }}
            className="flex items-center gap-2.5 rounded-lg border border-white/15 bg-black/25 px-3 py-1.5"
          >
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              KS &le; Even Share
            </span>
            <input
              type="range"
              min={20}
              max={80}
              step={5}
              value={thresholdPct}
              onChange={(e) => onKsThresholdChange(Number(e.target.value))}
              className="h-1.5 w-28 cursor-pointer accent-hextech-gold"
            />
            <span className="w-9 text-right font-mono font-bold text-hextech-gold">
              {thresholdPct}%
            </span>
            {isReanalyzing && (
              <span className="text-[11px] text-hextech-blue">Updating...</span>
            )}
          </div>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icon={<Skull className="h-5 w-5 text-hextech-red" />}
          label="Top Kill Stealer"
          value={topThief ? shortName(topThief.riotId) : "—"}
          sub={
            topThief
              ? `${topThief.killSteals} KS (${pct(topThief.ksRate)} KS rate)`
              : "No data"
          }
        />
        <KpiCard
          icon={<Flame className="h-5 w-5 text-amber-400" />}
          label="Highest KS Rate"
          value={topKsRate ? shortName(topKsRate.riotId) : "—"}
          sub={
            topKsRate
              ? `${pct(topKsRate.ksRate)} of ${topKsRate.totalKills} kills`
              : "No data"
          }
        />
        <KpiCard
          icon={<ShieldAlert className="h-5 w-5 text-hextech-blue" />}
          label="Most Kills Stolen From"
          value={topVictim ? shortName(topVictim.riotId) : "—"}
          sub={
            topVictim
              ? `${topVictim.killsStolenFromMe} kills robbed by friends`
              : "No data"
          }
        />
        <KpiCard
          icon={<Users className="h-5 w-5 text-hextech-gold" />}
          label="Most Games Together"
          value={mostGames ? shortName(mostGames.riotId) : "—"}
          sub={
            mostGames
              ? `${mostGames.gamesPlayedTogether} shared games (${mostGames.winsTogether}W)`
              : "No data"
          }
        />
      </div>

      {/* Section 1: The Criminals (Kill Stealers) */}
      <div className="space-y-6 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <Skull className="h-5 w-5 text-hextech-red" />
              The Criminals — Kill Stealers Leaderboard
              <ChartInfoBadge
                formula="Kills where the killer dealt ≤ threshold% of an even team damage share (excluding kills taken from Supports) and the teammate dealt damage within 5s."
                scope="Shared group games only (2+ Leaguerboard friends on the same team)."
              />
            </h2>
            <p className="text-sm text-slate-400">
              Ranked by kills stolen (&le; {thresholdPct}% of even team share: {Math.round(thresholdPct / 2)}% for 2, {(thresholdPct / 5).toFixed(0)}% for 5), stacked by who they stole from.
            </p>
          </div>
          <span className="inline-flex w-fit items-center rounded-full border border-hextech-border bg-hextech-bg px-3 py-1 text-xs text-hextech-gold">
            {data.sharedMatchesCount} shared matches analyzed
          </span>
        </div>

        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={criminalChartData}
              margin={{ top: 10, right: 20, left: 10, bottom: 24 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1E2D45" />
              <XAxis
                dataKey="name"
                stroke="#94A3B8"
                interval={0}
                tick={{ fill: "#CBD5E1", fontSize: 11 }}
                angle={-30}
                textAnchor="end"
                height={72}
              />
              <YAxis
                stroke="#94A3B8"
                tick={{ fill: "#CBD5E1", fontSize: 12 }}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#091428",
                  borderColor: "#C8AA6E",
                  borderRadius: "0.5rem",
                  color: "#F0E6D2",
                }}
                formatter={(value: number, name: string) => [
                  `${value} stolen`,
                  `from ${shortName(name)}`,
                ]}
                labelFormatter={(label, payload) => {
                  const total = payload?.[0]?.payload?.totalKS ?? 0;
                  return `${label} — ${total} total kills stolen`;
                }}
              />
              <Legend
                formatter={(value) => (
                  <span className="text-xs text-slate-300">from {shortName(String(value))}</span>
                )}
              />
              {victimKeys.map((victim, idx) => (
                <Bar
                  key={victim}
                  dataKey={victim}
                  stackId="criminals"
                  fill={PALETTE[idx % PALETTE.length]}
                  radius={idx === victimKeys.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto border-t border-hextech-border/70 pt-4">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">#</th>
                <th className="py-3 pr-4">Criminal</th>
                <SortableTh
                  label="Games Together"
                  active={sortKey === "gamesPlayedTogether"}
                  desc={sortDesc}
                  onClick={() => handleSort("gamesPlayedTogether")}
                />
                <SortableTh
                  label="Total Kills"
                  active={sortKey === "totalKills"}
                  desc={sortDesc}
                  onClick={() => handleSort("totalKills")}
                />
                <SortableTh
                  label="Kills Stolen"
                  active={sortKey === "killSteals"}
                  desc={sortDesc}
                  onClick={() => handleSort("killSteals")}
                />
                <SortableTh
                  label="KS Rate"
                  active={sortKey === "ksRate"}
                  desc={sortDesc}
                  onClick={() => handleSort("ksRate")}
                />
                <SortableTh
                  label="KS % of K+A"
                  active={sortKey === "ksTakedownRate"}
                  desc={sortDesc}
                  onClick={() => handleSort("ksTakedownRate")}
                />
                <SortableTh
                  label="KS / Game"
                  active={sortKey === "ksPerGame"}
                  desc={sortDesc}
                  onClick={() => handleSort("ksPerGame")}
                />
                <SortableTh
                  label="Avg KS Dmg %"
                  active={sortKey === "avgKsDamageShare"}
                  desc={sortDesc}
                  onClick={() => handleSort("avgKsDamageShare")}
                />
                <th className="py-3 pl-4">Most Shameless Steal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {sortedPlayers.map((p: PlayerLeaderboardStats, idx: number) => (
                <tr key={p.riotId} className="hover:bg-hextech-bg/60 transition-colors">
                  <td className="py-3 pr-4 font-mono text-slate-400">{idx + 1}</td>
                  <td className="py-3 pr-4 font-medium text-hextech-goldLight">
                    <div>{shortName(p.riotId)}</div>
                    <div className="text-xs text-slate-500">#{p.riotId.split("#")[1]}</div>
                  </td>
                  <td className="py-3 pr-4">
                    <span className="font-medium text-slate-200">{p.gamesPlayedTogether}</span>
                    <span className="ml-1.5 text-xs text-slate-400">
                      ({p.winsTogether}W-{p.gamesPlayedTogether - p.winsTogether}L)
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-slate-300">
                    {p.totalKills}
                    <span className="ml-1 text-xs text-slate-500">({p.totalAssists}A)</span>
                  </td>
                  <td className="py-3 pr-4">
                    <span className="inline-flex items-center rounded-md bg-hextech-red/15 px-2 py-0.5 font-semibold text-hextech-red">
                      {p.killSteals}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-mono text-amber-300">{pct(p.ksRate)}</td>
                  <td className="py-3 pr-4 font-mono text-purple-300">
                    {pct(p.ksTakedownRate)}
                  </td>
                  <td className="py-3 pr-4 font-mono text-slate-300">{p.ksPerGame.toFixed(2)}</td>
                  <td className="py-3 pr-4 font-mono text-slate-300">
                    {p.killSteals > 0 ? pct(p.avgKsDamageShare) : "—"}
                  </td>
                  <td className="py-3 pl-4 text-xs text-slate-300">
                    {p.mostShamelessSteal ? (
                      <div>
                        <span className="font-semibold text-hextech-gold">
                          {pct(p.mostShamelessSteal.killerDamageShare)}
                        </span>{" "}
                        dmg on {p.mostShamelessSteal.enemyChampion}
                        {p.mostShamelessSteal.stealAbility && (
                          <span
                            title={p.mostShamelessSteal.stealSpellName}
                            className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-hextech-goldLight"
                          >
                            {p.mostShamelessSteal.stealAbility}
                          </span>
                        )}{" "}
                        (from {shortName(p.mostShamelessSteal.victimFrom)})
                      </div>
                    ) : (
                      <span className="text-slate-500">None yet</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: The Victims (Most Kills Stolen From) */}
      <div className="space-y-6 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <ShieldAlert className="h-5 w-5 text-hextech-blue" />
              The Victims — Most Kills Stolen From
              <ChartInfoBadge
                formula="Counts how many times each player was the top-damaging non-Support teammate when a friend took the kill below the KS threshold."
                scope="Shared group games only (2+ Leaguerboard friends on the same team)."
              />
            </h2>
            <p className="text-sm text-slate-400">
              Who had the most kills stolen from them, stacked and broken down by which friend stole them.
            </p>
          </div>
        </div>

        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={victimChartData}
              margin={{ top: 10, right: 20, left: 10, bottom: 24 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1E2D45" />
              <XAxis
                dataKey="name"
                stroke="#94A3B8"
                interval={0}
                tick={{ fill: "#CBD5E1", fontSize: 11 }}
                angle={-30}
                textAnchor="end"
                height={72}
              />
              <YAxis
                stroke="#94A3B8"
                tick={{ fill: "#CBD5E1", fontSize: 12 }}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#091428",
                  borderColor: "#C8AA6E",
                  borderRadius: "0.5rem",
                  color: "#F0E6D2",
                }}
                formatter={(value: number, name: string) => [
                  `${value} stolen`,
                  shortName(name),
                ]}
                labelFormatter={(label, payload) => {
                  const total = payload?.[0]?.payload?.totalStolen ?? 0;
                  return `${label} — ${total} total kills stolen from them`;
                }}
              />
              <Legend
                formatter={(value) => (
                  <span className="text-xs text-slate-300">{shortName(String(value))}</span>
                )}
              />
              {thiefKeys.map((thief, idx) => (
                <Bar
                  key={thief}
                  dataKey={thief}
                  stackId="ks"
                  fill={PALETTE[idx % PALETTE.length]}
                  radius={idx === thiefKeys.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Biggest Victims Table */}
        <div className="overflow-x-auto border-t border-hextech-border/70 pt-4">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">#</th>
                <th className="py-3 pr-4">Victim</th>
                <th className="py-3 pr-4">Games Together</th>
                <th className="py-3 pr-4">Kills Stolen From Them</th>
                <th className="py-3 pr-4">Biggest Culprit</th>
                <th className="py-3 pl-4">Who Stole From Them</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {sortedVictims.map((p, idx) => {
                const thieves = Object.entries(p.stolenByBreakdown).sort((a, b) => b[1] - a[1]);
                const topCulprit = thieves[0];
                return (
                  <tr key={p.riotId} className="hover:bg-hextech-bg/60 transition-colors">
                    <td className="py-3 pr-4 font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-3 pr-4 font-medium text-hextech-goldLight">
                      <div>{shortName(p.riotId)}</div>
                      <div className="text-xs text-slate-500">#{p.riotId.split("#")[1]}</div>
                    </td>
                    <td className="py-3 pr-4 text-slate-300">{p.gamesPlayedTogether}</td>
                    <td className="py-3 pr-4">
                      <span className="inline-flex items-center rounded-md bg-hextech-blue/15 px-2 py-0.5 font-semibold text-hextech-blue">
                        {p.killsStolenFromMe}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {topCulprit ? (
                        <span className="font-semibold text-hextech-red">
                          {shortName(topCulprit[0])} ({topCulprit[1]})
                        </span>
                      ) : (
                        <span className="text-slate-500">None</span>
                      )}
                    </td>
                    <td className="py-3 pl-4">
                      {thieves.length === 0 ? (
                        <span className="text-xs text-slate-500">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {thieves.map(([thief, count]) => (
                            <span
                              key={thief}
                              className="rounded-full border border-hextech-border bg-hextech-bg px-2 py-0.5 text-xs text-slate-300"
                            >
                              {shortName(thief)}: <span className="font-semibold text-hextech-gold">{count}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 3: Kill Steals by Queue Type */}
      {queueLabels.length > 0 && (
        <div className="space-y-6 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <Layers className="h-5 w-5 text-hextech-gold" />
              Kill Steals by Queue Type
              <ChartInfoBadge
                formula="Total kill steals per player grouped by Riot queue ID (Solo/Duo, Flex, Draft, ARAM, etc.)."
                scope="Shared group games only (2+ Leaguerboard friends on the same team)."
              />
            </h2>
            <p className="text-sm text-slate-400">
              Number of kills stolen per player broken down by game mode / queue.
            </p>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={queueChartData}
                margin={{ top: 10, right: 20, left: 10, bottom: 24 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2D45" />
                <XAxis
                  dataKey="name"
                  stroke="#94A3B8"
                  interval={0}
                  tick={{ fill: "#CBD5E1", fontSize: 11 }}
                  angle={-30}
                  textAnchor="end"
                  height={72}
                />
                <YAxis
                  stroke="#94A3B8"
                  tick={{ fill: "#CBD5E1", fontSize: 12 }}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#091428",
                    borderColor: "#C8AA6E",
                    borderRadius: "0.5rem",
                    color: "#F0E6D2",
                  }}
                  formatter={(value: number, name: string) => [`${value} stolen`, name]}
                  labelFormatter={(label, payload) => {
                    const total = payload?.[0]?.payload?.totalKS ?? 0;
                    return `${label} — ${total} total kills stolen`;
                  }}
                />
                <Legend
                  formatter={(value) => (
                    <span className="text-xs text-slate-300">{String(value)}</span>
                  )}
                />
                {queueLabels.map((label, idx) => (
                  <Bar
                    key={label}
                    dataKey={label}
                    stackId="queueKs"
                    fill={PALETTE[idx % PALETTE.length]}
                    radius={idx === queueLabels.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto border-t border-hextech-border/70 pt-4">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-4">Player</th>
                  {queueLabels.map((label) => (
                    <th key={label} className="py-3 pr-4">
                      {label}
                    </th>
                  ))}
                  <th className="py-3 pl-4">Total KS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hextech-border/60">
                {[...data.players]
                  .sort((a, b) => b.killSteals - a.killSteals)
                  .map((p) => {
                    const counts: Record<string, number> = {};
                    for (const [qStr, count] of Object.entries(p.stealsByQueue)) {
                      if (count > 0) {
                        const label = queueLabel(Number(qStr));
                        counts[label] = (counts[label] ?? 0) + count;
                      }
                    }
                    return (
                      <tr key={p.riotId} className="hover:bg-hextech-bg/60 transition-colors">
                        <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                          {shortName(p.riotId)}
                        </td>
                        {queueLabels.map((label) => (
                          <td key={label} className="py-2.5 pr-4 font-mono text-slate-300">
                            {counts[label] ?? 0}
                          </td>
                        ))}
                        <td className="py-2.5 pl-4 font-mono font-bold text-hextech-red">
                          {p.killSteals}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Kill Steals Feed */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-3 flex items-center gap-2">
          <Trophy className="h-5 w-5 text-hextech-gold" />
          <h2 className="text-lg font-semibold text-hextech-goldLight">
            Recent Kill Steal Highlights
          </h2>
        </div>
        {data.recentSteals.length === 0 ? (
          <p className="text-sm text-slate-400">No kill steals recorded in the analyzed matches.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {data.recentSteals.slice(0, 12).map((ev, idx) => (
              <div
                key={`${ev.matchId}-${ev.timestampMs}-${idx}`}
                className="flex items-center justify-between rounded-lg border border-hextech-border/80 bg-hextech-bg/70 px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="truncate">
                    <span className="font-semibold text-hextech-red">{shortName(ev.killer)}</span>{" "}
                    <span className="text-xs text-slate-400">({ev.killerChampion})</span>{" "}
                    <span className="text-slate-300">yoinked</span>{" "}
                    <span className="font-medium text-slate-200">{ev.enemyChampion}</span>
                    {ev.stealAbility && (
                      <span
                        title={ev.stealSpellName}
                        className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-hextech-goldLight"
                      >
                        {ev.stealAbility}
                      </span>
                    )}
                    {ev.igniteUsed && ev.stealAbility !== "Ignite" && (
                      <span className="ml-1 rounded bg-orange-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-orange-300">
                        Ignite
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    Stolen from{" "}
                    <span className="text-hextech-blue">{shortName(ev.victimFrom)}</span> (
                    {ev.victimFromChampion}) &bull; {Math.floor(ev.timestampMs / 60000)}:
                    {String(Math.floor((ev.timestampMs % 60000) / 1000)).padStart(2, "0")}
                  </div>
                </div>
                <div className="ml-3 shrink-0 text-right">
                  <div className="font-mono text-sm font-bold text-hextech-gold">
                    {pct(ev.killerDamageShare)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {ev.killerDamage}/{ev.totalTeammateDamage} dmg
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-hextech-border bg-hextech-card p-4 shadow">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
          {label}
        </span>
        {icon}
      </div>
      <div className="mt-2 truncate text-xl font-bold text-hextech-goldLight">{value}</div>
      <div className="mt-0.5 text-xs text-slate-400">{sub}</div>
    </div>
  );
}

function SortableTh({
  label,
  active,
  desc,
  onClick,
}: {
  label: string;
  active: boolean;
  desc: boolean;
  onClick: () => void;
}) {
  return (
    <th className="py-3 pr-4">
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 hover:text-hextech-goldLight ${
          active ? "text-hextech-gold" : ""
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="h-3.5 w-3.5" />
        {active && <span className="text-[10px]">{desc ? "▼" : "▲"}</span>}
      </button>
    </th>
  );
}

