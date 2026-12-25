"use client";

import React, { useEffect, useMemo, useState } from "react";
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
import { ArrowLeftRight, GitCompareArrows, Swords } from "lucide-react";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { LeaderboardDataset, PlayerLeaderboardStats } from "@/lib/types";

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function pct(val: number, digits = 1): string {
  return `${(val * 100).toFixed(digits)}%`;
}

function kda(p: PlayerLeaderboardStats): string {
  return ((p.totalKills + p.totalAssists) / Math.max(1, p.totalDeaths)).toFixed(2);
}

export function HeadToHeadView({
  data,
  focusedPlayerId,
}: {
  data: LeaderboardDataset;
  focusedPlayerId?: string | null;
}) {
  const [playerAId, setPlayerAId] = useState<string>(
    focusedPlayerId ?? data.players[0]?.riotId ?? ""
  );
  const [playerBId, setPlayerBId] = useState<string>(
    data.players[1]?.riotId ?? data.players[0]?.riotId ?? ""
  );

  useEffect(() => {
    if (focusedPlayerId && data.players.some((p) => p.riotId === focusedPlayerId)) {
      setPlayerAId(focusedPlayerId);
    }
  }, [focusedPlayerId, data.players]);

  useEffect(() => {
    if (!data.players.some((p) => p.riotId === playerAId)) {
      setPlayerAId(data.players[0]?.riotId ?? "");
    }
    if (!data.players.some((p) => p.riotId === playerBId)) {
      setPlayerBId(data.players[1]?.riotId ?? data.players[0]?.riotId ?? "");
    }
  }, [data.players, playerAId, playerBId]);

  const playerA = useMemo(
    () => data.players.find((p) => p.riotId === playerAId) ?? data.players[0],
    [data.players, playerAId]
  );
  const playerB = useMemo(
    () => data.players.find((p) => p.riotId === playerBId) ?? data.players[1] ?? data.players[0],
    [data.players, playerBId]
  );

  const duoStats = useMemo(() => {
    if (!playerA || !playerB) return null;
    const duo = data.duos.find(
      (d) =>
        (d.playerA === playerA.riotId && d.playerB === playerB.riotId) ||
        (d.playerA === playerB.riotId && d.playerB === playerA.riotId)
    );
    if (!duo) {
      return {
        gamesTogether: 0,
        winsTogether: 0,
        winRate: 0,
        aStoleFromB: 0,
        bStoleFromA: 0,
      };
    }
    const isAFirst = duo.playerA === playerA.riotId;
    return {
      gamesTogether: duo.gamesTogether,
      winsTogether: duo.winsTogether,
      winRate: duo.winRate,
      aStoleFromB: isAFirst ? duo.ksByAFromB : duo.ksByBFromA,
      bStoleFromA: isAFirst ? duo.ksByBFromA : duo.ksByAFromB,
    };
  }, [data.duos, playerA, playerB]);

  const directSteals = useMemo(() => {
    if (!playerA || !playerB) return [];
    return data.recentSteals.filter(
      (ev) =>
        (ev.killer === playerA.riotId && ev.victimFrom === playerB.riotId) ||
        (ev.killer === playerB.riotId && ev.victimFrom === playerA.riotId)
    );
  }, [data.recentSteals, playerA, playerB]);

  if (!playerA || !playerB) {
    return (
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-8 text-center text-sm text-slate-400">
        Add at least 2 players to compare Head-to-Head stats.
      </div>
    );
  }

  const nameA = shortName(playerA.riotId);
  const nameB = shortName(playerB.riotId);

  const chartData = [
    {
      metric: "Winrate %",
      [nameA]: +((playerA.winsTogether / Math.max(1, playerA.gamesPlayedTogether)) * 100).toFixed(1),
      [nameB]: +((playerB.winsTogether / Math.max(1, playerB.gamesPlayedTogether)) * 100).toFixed(1),
    },
    {
      metric: "KS % (Kills)",
      [nameA]: +(playerA.ksRate * 100).toFixed(1),
      [nameB]: +(playerB.ksRate * 100).toFixed(1),
    },
    {
      metric: "KS % (K+A)",
      [nameA]: +(playerA.ksTakedownRate * 100).toFixed(1),
      [nameB]: +(playerB.ksTakedownRate * 100).toFixed(1),
    },
    {
      metric: "Damage Share %",
      [nameA]: +(playerA.avgDamageShare * 100).toFixed(1),
      [nameB]: +(playerB.avgDamageShare * 100).toFixed(1),
    },
    {
      metric: "Gold Share %",
      [nameA]: +(playerA.avgGoldShare * 100).toFixed(1),
      [nameB]: +(playerB.avgGoldShare * 100).toFixed(1),
    },
  ];

  const rows: Array<{
    label: string;
    valA: string;
    valB: string;
    numA: number;
    numB: number;
    lowerIsBetter?: boolean;
  }> = [
      {
        label: "Games Together (Group)",
        valA: `${playerA.gamesPlayedTogether} (${playerA.winsTogether}W)`,
        valB: `${playerB.gamesPlayedTogether} (${playerB.winsTogether}W)`,
        numA: playerA.gamesPlayedTogether,
        numB: playerB.gamesPlayedTogether,
      },
      {
        label: "Group Winrate",
        valA: pct(playerA.winsTogether / Math.max(1, playerA.gamesPlayedTogether)),
        valB: pct(playerB.winsTogether / Math.max(1, playerB.gamesPlayedTogether)),
        numA: playerA.winsTogether / Math.max(1, playerA.gamesPlayedTogether),
        numB: playerB.winsTogether / Math.max(1, playerB.gamesPlayedTogether),
      },
      {
        label: "K / D / A (KDA)",
        valA: `${playerA.totalKills}/${playerA.totalDeaths}/${playerA.totalAssists} (${kda(playerA)})`,
        valB: `${playerB.totalKills}/${playerB.totalDeaths}/${playerB.totalAssists} (${kda(playerB)})`,
        numA: Number(kda(playerA)),
        numB: Number(kda(playerB)),
      },
      {
        label: "Kill Steals (Even-Share Rule)",
        valA: String(playerA.killSteals),
        valB: String(playerB.killSteals),
        numA: playerA.killSteals,
        numB: playerB.killSteals,
      },
      {
        label: "KS Rate (% of Kills)",
        valA: pct(playerA.ksRate),
        valB: pct(playerB.ksRate),
        numA: playerA.ksRate,
        numB: playerB.ksRate,
      },
      {
        label: "KS % of Kills + Assists",
        valA: pct(playerA.ksTakedownRate),
        valB: pct(playerB.ksTakedownRate),
        numA: playerA.ksTakedownRate,
        numB: playerB.ksTakedownRate,
      },
      {
        label: "KS / Game",
        valA: playerA.ksPerGame.toFixed(2),
        valB: playerB.ksPerGame.toFixed(2),
        numA: playerA.ksPerGame,
        numB: playerB.ksPerGame,
      },
      {
        label: "Avg KS Damage Share",
        valA: playerA.killSteals > 0 ? pct(playerA.avgKsDamageShare) : "—",
        valB: playerB.killSteals > 0 ? pct(playerB.avgKsDamageShare) : "—",
        numA: playerA.avgKsDamageShare,
        numB: playerB.avgKsDamageShare,
        lowerIsBetter: true,
      },
      {
        label: "Kills Stolen From Me",
        valA: String(playerA.killsStolenFromMe),
        valB: String(playerB.killsStolenFromMe),
        numA: playerA.killsStolenFromMe,
        numB: playerB.killsStolenFromMe,
      },
      {
        label: "Avg Team Damage Share",
        valA: pct(playerA.avgDamageShare),
        valB: pct(playerB.avgDamageShare),
        numA: playerA.avgDamageShare,
        numB: playerB.avgDamageShare,
      },
      {
        label: "Avg Team Gold Share",
        valA: pct(playerA.avgGoldShare),
        valB: pct(playerB.avgGoldShare),
        numA: playerA.avgGoldShare,
        numB: playerB.avgGoldShare,
      },
      {
        label: "Vision Score / Min",
        valA: playerA.avgVisionPerMin.toFixed(2),
        valB: playerB.avgVisionPerMin.toFixed(2),
        numA: playerA.avgVisionPerMin,
        numB: playerB.avgVisionPerMin,
      },
      {
        label: "Control Wards / Game",
        valA: playerA.controlWardsPerGame.toFixed(1),
        valB: playerB.controlWardsPerGame.toFixed(1),
        numA: playerA.controlWardsPerGame,
        numB: playerB.controlWardsPerGame,
      },
      {
        label: "Solo Kills",
        valA: String(playerA.soloKills),
        valB: String(playerB.soloKills),
        numA: playerA.soloKills,
        numB: playerB.soloKills,
      },
      {
        label: "Time Spent Dead",
        valA: `${playerA.timeDeadMinutes} min`,
        valB: `${playerB.timeDeadMinutes} min`,
        numA: playerA.timeDeadMinutes,
        numB: playerB.timeDeadMinutes,
        lowerIsBetter: true,
      },
    ];

  const handleSwap = () => {
    setPlayerAId(playerB.riotId);
    setPlayerBId(playerA.riotId);
  };

  return (
    <div className="space-y-6">
      {/* Selector Bar */}
      <div className="flex flex-col items-stretch justify-between gap-4 rounded-xl border border-hextech-border bg-hextech-card p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <GitCompareArrows className="h-5 w-5 text-hextech-gold" />
          <div>
            <h2 className="text-lg font-semibold text-hextech-goldLight">Head-to-Head</h2>
            <p className="text-xs text-slate-400">
              Compare any two friends side-by-side across KS rates, K+A share, and duo history.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={playerA.riotId}
            onChange={(e) => setPlayerAId(e.target.value)}
            className="rounded-lg border border-hextech-blue/50 bg-hextech-bg px-3 py-2 text-sm font-medium text-hextech-blue focus:border-hextech-gold focus:outline-none"
          >
            {data.players.map((p) => (
              <option key={p.riotId} value={p.riotId}>
                {p.riotId}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSwap}
            title="Swap players"
            className="rounded-lg border border-hextech-border bg-hextech-bg p-2 text-slate-300 transition hover:border-hextech-gold hover:text-hextech-gold"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>

          <select
            value={playerB.riotId}
            onChange={(e) => setPlayerBId(e.target.value)}
            className="rounded-lg border border-hextech-red/50 bg-hextech-bg px-3 py-2 text-sm font-medium text-hextech-red focus:border-hextech-gold focus:outline-none"
          >
            {data.players.map((p) => (
              <option key={p.riotId} value={p.riotId}>
                {p.riotId}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Direct Duo & Rivalry Summary */}
      {duoStats && playerA.riotId !== playerB.riotId && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-hextech-border bg-hextech-card p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              Direct Duo Games
            </div>
            <div className="mt-1 text-2xl font-bold text-hextech-goldLight">
              {duoStats.gamesTogether} games
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              {duoStats.winsTogether}W - {duoStats.gamesTogether - duoStats.winsTogether}L (
              {pct(duoStats.winRate, 0)} WR together)
            </div>
          </div>

          <div className="rounded-xl border border-hextech-border bg-hextech-card p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              {nameA} Stole From {nameB}
            </div>
            <div className="mt-1 text-2xl font-bold text-hextech-blue">
              {duoStats.aStoleFromB} kills
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              {pct(duoStats.aStoleFromB / Math.max(1, playerA.totalKills))} of {nameA}&apos;s kills
              &bull;{" "}
              {pct(
                duoStats.aStoleFromB / Math.max(1, playerA.totalKills + playerA.totalAssists)
              )}{" "}
              of K+A
            </div>
          </div>

          <div className="rounded-xl border border-hextech-border bg-hextech-card p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              {nameB} Stole From {nameA}
            </div>
            <div className="mt-1 text-2xl font-bold text-hextech-red">
              {duoStats.bStoleFromA} kills
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              {pct(duoStats.bStoleFromA / Math.max(1, playerB.totalKills))} of {nameB}&apos;s kills
              &bull;{" "}
              {pct(
                duoStats.bStoleFromA / Math.max(1, playerB.totalKills + playerB.totalAssists)
              )}{" "}
              of K+A
            </div>
          </div>
        </div>
      )}

      {/* Chart + Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg lg:col-span-3">
          <h3 className="mb-4 text-base font-semibold text-hextech-goldLight">
            Detailed Stat Comparison
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 text-left">Metric</th>
                  <th className="py-2.5 text-right text-hextech-blue">{nameA}</th>
                  <th className="py-2.5 text-right text-hextech-red">{nameB}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hextech-border/60">
                {rows.map((r) => {
                  const aWins = r.lowerIsBetter ? r.numA < r.numB : r.numA > r.numB;
                  const bWins = r.lowerIsBetter ? r.numB < r.numA : r.numB > r.numA;
                  return (
                    <tr key={r.label} className="hover:bg-hextech-bg/60">
                      <td className="py-2.5 pr-4 text-slate-300">{r.label}</td>
                      <td
                        className={`py-2.5 text-right font-mono ${aWins ? "font-bold text-hextech-blue" : "text-slate-300"
                          }`}
                      >
                        {r.valA}
                      </td>
                      <td
                        className={`py-2.5 text-right font-mono ${bWins ? "font-bold text-hextech-red" : "text-slate-300"
                          }`}
                      >
                        {r.valB}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg lg:col-span-2">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
            <span>Key Rates (%)</span>
            <ChartInfoBadge
              formula="Compares KS Rate, Takedown KS Rate, Group Winrate, Damage Share, and Gold Share between the two selected players."
              scope="Shared group games only (2+ Leaguerboard friends on the same team)."
            />
          </h3>
          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2D45" />
                <XAxis type="number" stroke="#94A3B8" unit="%" tick={{ fill: "#CBD5E1", fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="metric"
                  width={105}
                  stroke="#94A3B8"
                  tick={{ fill: "#CBD5E1", fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#091428",
                    borderColor: "#C8AA6E",
                    borderRadius: "0.5rem",
                    color: "#F0E6D2",
                  }}
                />
                <Legend />
                <Bar dataKey={nameA} fill="#0AC8B9" radius={[0, 4, 4, 0]} />
                <Bar dataKey={nameB} fill="#E84057" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Direct KS History between A & B */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-3 flex items-center gap-2">
          <Swords className="h-5 w-5 text-hextech-gold" />
          <h3 className="text-base font-semibold text-hextech-goldLight">
            Direct Kill Steals Between {nameA} &amp; {nameB}
          </h3>
        </div>
        {directSteals.length === 0 ? (
          <p className="text-sm text-slate-400">
            No direct kill steals logged between these two players in the analyzed matches.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {directSteals.map((ev, idx) => (
              <div
                key={`${ev.matchId}-${ev.timestampMs}-${idx}`}
                className="flex items-center justify-between rounded-lg border border-hextech-border/80 bg-hextech-bg/70 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <span
                    className={`font-semibold ${ev.killer === playerA.riotId ? "text-hextech-blue" : "text-hextech-red"
                      }`}
                  >
                    {shortName(ev.killer)}
                  </span>{" "}
                  <span className="text-xs text-slate-400">({ev.killerChampion})</span> stole{" "}
                  <span className="font-medium text-slate-200">{ev.enemyChampion}</span> from{" "}
                  <span className="font-medium text-hextech-goldLight">
                    {shortName(ev.victimFrom)}
                  </span>{" "}
                  <span className="text-xs text-slate-400">({ev.victimFromChampion})</span>
                </div>
                <div className="ml-3 shrink-0 font-mono text-xs font-bold text-hextech-gold">
                  {pct(ev.killerDamageShare)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

