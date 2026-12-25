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
import {
  AlertOctagon,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Map as MapIcon,
  ShieldAlert,
  Swords,
  Trophy,
} from "lucide-react";
import { ChampionIcon } from "@/components/ChampionIcon";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { Rift3DMap, RiftLanePin } from "@/components/Rift3DMap";
import { computeRoleCarryScore } from "@/lib/carryScore";
import { displayChampionName } from "@/lib/champions";
import { queueLabel } from "@/lib/queues";
import { JungleGankLaneBucket, LaneRole, LeaderboardDataset, RoleStats } from "@/lib/types";

const LANES: Array<{
  role: LaneRole;
  label: string;
  short: string;
  xPct: number;
  yPct: number;
}> = [
  { role: "TOP", label: "Top Lane", short: "TOP", xPct: 18, yPct: 18 },
  { role: "JUNGLE", label: "Jungle", short: "JGL", xPct: 34, yPct: 40 },
  { role: "MIDDLE", label: "Mid Lane", short: "MID", xPct: 50, yPct: 50 },
  { role: "BOTTOM", label: "Bot / ADC", short: "ADC", xPct: 79, yPct: 77 },
  { role: "UTILITY", label: "Support", short: "SUP", xPct: 68, yPct: 86 },
];

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function pct(val: number): string {
  return `${(val * 100).toFixed(0)}%`;
}

export function MapLanesView({ data }: { data: LeaderboardDataset }) {
  const [selectedRole, setSelectedRole] = useState<LaneRole>("MIDDLE");
  const [expandedPlayer, setExpandedPlayer] = useState<string | null>(null);
  const [expandedJungler, setExpandedJungler] = useState<string | null>(null);
  const [expandedGankMatch, setExpandedGankMatch] = useState<string | null>(null);
  const [expandedSoloPlayer, setExpandedSoloPlayer] = useState<string | null>(null);
  const [expandedSoloMatch, setExpandedSoloMatch] = useState<string | null>(null);
  const [expandedSoloKillPlayer, setExpandedSoloKillPlayer] = useState<string | null>(null);
  const [expandedSoloKillMatch, setExpandedSoloKillMatch] = useState<string | null>(null);

  const soloKillRows = useMemo(() => {
    return data.players
      .filter((p) => p.gamesPlayedTogether > 0)
      .map((p) => {
        const sk = p.soloKillsData ?? {
          total: 0,
          lane0to14: 0,
          late14plus: 0,
          junglerVsJungler: 0,
          events: [],
        };
        const perGame = sk.total / Math.max(1, p.gamesPlayedTogether);
        return {
          riotId: p.riotId,
          games: p.gamesPlayedTogether,
          sk,
          perGame,
        };
      })
      .sort((a, b) => b.sk.total - a.sk.total || b.perGame - a.perGame);
  }, [data.players]);

  const vulnerabilityRows = useMemo(() => {
    return data.players
      .filter((p) => (p.vulnerability?.lanerGames ?? 0) > 0)
      .map((p) => {
        const v = p.vulnerability!;
        const gankedPerGame = v.gankedDeaths0to14 / Math.max(1, v.lanerGames);
        const caughtPerGame = v.multiEnemyDeaths / Math.max(1, v.lanerGames);
        return {
          riotId: p.riotId,
          v,
          gankedPerGame,
          caughtPerGame,
        };
      })
      .sort((a, b) => b.gankedPerGame - a.gankedPerGame || b.caughtPerGame - a.caughtPerGame);
  }, [data.players]);

  const soloDeathRows = useMemo(() => {
    return data.players
      .filter((p) => p.gamesPlayedTogether > 0)
      .map((p) => {
        const sd = p.soloDeaths ?? {
          total: 0,
          lane0to14: 0,
          late14plus: 0,
          junglerVsJungler: 0,
          events: [],
        };
        const perGame = sd.total / Math.max(1, p.gamesPlayedTogether);
        return {
          riotId: p.riotId,
          games: p.gamesPlayedTogether,
          sd,
          perGame,
        };
      })
      .sort((a, b) => b.sd.total - a.sd.total || b.perGame - a.perGame);
  }, [data.players]);

  const matchMetaById = useMemo(() => {
    const map = new Map<string, { gameCreation: number; win: boolean }>();
    for (const m of data.sharedMatches) {
      map.set(m.matchId, { gameCreation: m.gameCreation, win: m.win });
    }
    return map;
  }, [data.sharedMatches]);

  const gankRate = (b: JungleGankLaneBucket) => {
    const tot = b.success + b.deaths;
    return tot > 0 ? Math.round((b.success / tot) * 100) : 0;
  };

  const junglerGankRows = useMemo(() => {
    return data.players
      .filter((p) => (p.jungleGanks?.jungleGames ?? 0) > 0)
      .map((p) => {
        const jg = p.jungleGanks!;
        const totalSuccess = jg.TOP.success + jg.MIDDLE.success + jg.BOTTOM.success;
        const totalDeaths = jg.TOP.deaths + jg.MIDDLE.deaths + jg.BOTTOM.deaths;
        const totalAttempts = totalSuccess + totalDeaths;
        const overallRate =
          totalAttempts > 0 ? Math.round((totalSuccess / totalAttempts) * 100) : 0;
        return {
          riotId: p.riotId,
          jg,
          totalSuccess,
          totalDeaths,
          overallRate,
          topRate: gankRate(jg.TOP),
          midRate: gankRate(jg.MIDDLE),
          botRate: gankRate(jg.BOTTOM),
        };
      })
      .sort((a, b) => b.overallRate - a.overallRate || b.totalSuccess - a.totalSuccess);
  }, [data.players]);

  const gankChartData = useMemo(
    () =>
      junglerGankRows.map((r) => ({
        name: shortName(r.riotId),
        "Top %": r.topRate,
        "Mid %": r.midRate,
        "Bot %": r.botRate,
      })),
    [junglerGankRows]
  );

  const intGamesByPlayerInRole = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        matchId: string;
        gameCreation: number;
        queueId: number;
        win: boolean;
        championName: string;
        kills: number;
        deaths: number;
        assists: number;
        damageShare: number;
        goldShare?: number;
        visionScore?: number;
      }>
    >();

    for (const m of data.sharedMatches) {
      for (const mp of m.players) {
        if (mp.teamPosition !== selectedRole) continue;
        const kda = (mp.kills + mp.assists) / Math.max(1, mp.deaths);
        const isInt =
          mp.isInt ??
          ((mp.deaths >= 7 && kda < 1.35) ||
            (mp.deaths >= 5 && kda < 0.85) ||
            (mp.damageShare < 0.1 && mp.deaths >= 5 && kda < 1.5));
        if (!isInt) continue;

        const list = map.get(mp.riotId) ?? [];
        list.push({
          matchId: m.matchId,
          gameCreation: m.gameCreation,
          queueId: m.queueId,
          win: m.win,
          championName: mp.championName,
          kills: mp.kills,
          deaths: mp.deaths,
          assists: mp.assists,
          damageShare: mp.damageShare,
          goldShare: mp.goldShare,
          visionScore: mp.visionScore,
        });
        map.set(mp.riotId, list);
      }
    }

    return map;
  }, [data.sharedMatches, selectedRole]);

  const laneLeaderboards = useMemo(() => {
    const out: Record<
      LaneRole,
      Array<{ riotId: string; stats: RoleStats; kda: number; winRate: number }>
    > = {
      TOP: [],
      JUNGLE: [],
      MIDDLE: [],
      BOTTOM: [],
      UTILITY: [],
    };

    for (const p of data.players) {
      if (!p.roleStats) continue;
      for (const lane of LANES) {
        const rs = p.roleStats[lane.role];
        if (rs && rs.games > 0) {
          out[lane.role].push({
            riotId: p.riotId,
            stats: {
              ...rs,
              carryScore: computeRoleCarryScore(lane.role, rs),
            },
            kda: (rs.kills + rs.assists) / Math.max(1, rs.deaths),
            winRate: rs.wins / rs.games,
          });
        }
      }
    }

    for (const lane of LANES) {
      out[lane.role].sort((a, b) => b.stats.carryScore - a.stats.carryScore);
    }

    return out;
  }, [data.players]);

  const hasAnyRoles = LANES.some((l) => laneLeaderboards[l.role].length > 0);
  const selectedRows = laneLeaderboards[selectedRole];
  const selectedMeta = LANES.find((l) => l.role === selectedRole)!;

  return (
    <div className="space-y-6">
      {!hasAnyRoles && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          Lane role stats aren&apos;t in your current cache yet—click{" "}
          <strong>Sync Live Data</strong> in the header once to populate per-lane Carry &amp; Int
          scores from your Summoner&apos;s Rift matches.
        </div>
      )}

      {/* Map + Selected Lane Leaderboard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Interactive Summoner's Rift Map */}
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg lg:col-span-6">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
                <MapIcon className="h-5 w-5 text-hextech-gold" />
                Summoner&apos;s Rift Lane Map
              </h2>
              <p className="text-xs text-slate-400">
                Click any lane on the map to inspect Carry &amp; Int rankings for that role.
              </p>
            </div>
          </div>

          <Rift3DMap
            selectedRole={selectedRole}
            onSelectRole={setSelectedRole}
            lanes={LANES.map((lane): RiftLanePin => {
              const rows = laneLeaderboards[lane.role];
              const topCarry = rows[0];
              const worstInt = [...rows].sort(
                (a, b) =>
                  b.stats.intGames / Math.max(1, b.stats.games) -
                    a.stats.intGames / Math.max(1, a.stats.games) ||
                  b.stats.intGames - a.stats.intGames ||
                  a.stats.carryScore - b.stats.carryScore
              )[0];
              return {
                role: lane.role,
                short: lane.short,
                label: lane.label,
                playerCount: rows.length,
                topCarry: topCarry
                  ? {
                      riotId: topCarry.riotId,
                      carryScore: topCarry.stats.carryScore,
                      games: topCarry.stats.games,
                      winRate: topCarry.winRate,
                      kda: topCarry.kda,
                    }
                  : undefined,
                worstInt: worstInt
                  ? {
                      riotId: worstInt.riotId,
                      intGames: worstInt.stats.intGames,
                      games: worstInt.stats.games,
                    }
                  : undefined,
              };
            })}
          />
        </div>

        {/* Selected Lane Detailed Leaderboard */}
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg lg:relative lg:col-span-6 lg:p-0">
          <div className="flex flex-col lg:absolute lg:inset-0 lg:p-5">
            <div className="mb-4 flex shrink-0 items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-hextech-goldLight">
                {selectedMeta.label} — Carry &amp; Int Rankings
              </h3>
              <p className="text-xs text-slate-400">
                Role-adjusted 30% Gold, 30% KDA, 25% Damage, 15% Vision + #1-on-team Carry bonus &minus; Int penalty.
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full border border-hextech-gold/40 bg-hextech-gold/10 px-3 py-1 text-xs font-semibold text-hextech-gold">
              {selectedRows.length} players
            </span>
          </div>

          {selectedRows.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">
              No shared games recorded in {selectedMeta.label} yet.
            </p>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto pr-1">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-hextech-card/95 backdrop-blur-md">
                  <tr className="border-b border-hextech-border text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-2">#</th>
                    <th className="py-2.5 pr-2.5">Player</th>
                    <th className="py-2.5 pr-2.5">Games</th>
                    <th className="py-2.5 pr-2.5">KDA</th>
                    <th className="py-2.5 pr-2.5">Dmg / Gold</th>
                    <th className="py-2.5 pr-2.5">Carry</th>
                    <th className="py-2.5 pl-2">Ints</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hextech-border/60">
                  {selectedRows.map((row, idx) => {
                    const isOpen = expandedPlayer === row.riotId;
                    const intList = intGamesByPlayerInRole.get(row.riotId) ?? [];
                    return (
                      <React.Fragment key={row.riotId}>
                        <tr
                          onClick={() =>
                            setExpandedPlayer((prev) =>
                              prev === row.riotId ? null : row.riotId
                            )
                          }
                          className="cursor-pointer hover:bg-white/5"
                        >
                          <td className="py-2.5 pr-3 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 pr-3 font-medium text-hextech-goldLight">
                            <span className="inline-flex items-center gap-1.5">
                              {shortName(row.riotId)}
                              {isOpen ? (
                                <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                              )}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300">
                            {row.stats.games}G{" "}
                            <span className="text-xs text-slate-400">
                              ({Math.round(row.winRate * 100)}%)
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-amber-300">
                            {row.kda.toFixed(2)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-slate-300">
                            {pct(row.stats.avgDamageShare)} / {pct(row.stats.avgGoldShare)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono font-bold text-hextech-blue">
                            {row.stats.carryScore.toFixed(1)}
                            {(row.stats.carryGames ?? 0) > 0 && (
                              <span
                                className="ml-1.5 rounded bg-hextech-gold/15 px-1 py-0.5 text-[10px] font-semibold text-hextech-gold"
                                title="#1 player on team in this role"
                              >
                                {row.stats.carryGames}★
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pl-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${
                                row.stats.intGames > 0
                                  ? "bg-hextech-red/15 text-hextech-red"
                                  : "bg-white/5 text-slate-400"
                              }`}
                            >
                              {row.stats.intGames} (
                              {Math.round((row.stats.intGames / Math.max(1, row.stats.games)) * 100)}
                              %)
                            </span>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={7} className="bg-black/25 px-3 py-3">
                              {intList.length === 0 ? (
                                <div className="text-xs text-slate-400">
                                  {row.stats.intGames > 0
                                    ? "Click Sync Live Data once to load per-game lane breakdown for cached matches."
                                    : `No int games recorded for ${shortName(row.riotId)} in ${selectedMeta.label}.`}
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  <div className="text-[11px] font-semibold uppercase tracking-wider text-hextech-red">
                                    Int Games in {selectedMeta.label} ({intList.length})
                                  </div>
                                  {intList.map((g, gi) => (
                                    <div
                                      key={`${g.matchId}-${gi}`}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hextech-red/25 bg-white/5 px-3 py-2 text-xs"
                                    >
                                      <div className="flex items-center gap-2.5">
                                        <ChampionIcon championName={g.championName} size={26} />
                                        <div>
                                          <span className="font-semibold text-hextech-goldLight">
                                            {displayChampionName(g.championName)}
                                          </span>{" "}
                                          <span className="text-slate-400">
                                            &bull; {queueLabel(g.queueId)} &bull;{" "}
                                            {new Date(g.gameCreation).toLocaleDateString()}
                                          </span>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-3 font-mono">
                                        <span className="font-bold text-hextech-red">
                                          {g.kills}/{g.deaths}/{g.assists}
                                        </span>
                                        <span className="text-slate-300">
                                          {pct(g.damageShare)} dmg
                                        </span>
                                        {g.goldShare !== undefined && (
                                          <span className="text-slate-400">
                                            {pct(g.goldShare)} gold
                                          </span>
                                        )}
                                        {g.visionScore !== undefined && (
                                          <span className="text-hextech-blue">
                                            {g.visionScore} vis
                                          </span>
                                        )}
                                        <span
                                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                            g.win
                                              ? "bg-emerald-500/15 text-emerald-300"
                                              : "bg-hextech-red/20 text-hextech-red"
                                          }`}
                                        >
                                          {g.win ? "Win" : "Loss"}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* All-Lanes Carry / Int Matrix */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
              <Trophy className="h-4 w-4 text-hextech-gold" />
              All Lanes — Carry Score &amp; Int Matrix
            </h3>
            <p className="text-xs text-slate-400">
              Each cell shows Carry Score (0–100), games played in that role, and Int game count.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">Player</th>
                {LANES.map((l) => (
                  <th key={l.role} className="py-3 pr-4">
                    {l.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {data.players.map((p) => (
                <tr key={p.riotId} className="hover:bg-white/5">
                  <td className="py-3 pr-4 font-medium text-hextech-goldLight">
                    {shortName(p.riotId)}
                  </td>
                  {LANES.map((l) => {
                    const rs = p.roleStats?.[l.role];
                    if (!rs || rs.games === 0) {
                      return (
                        <td key={l.role} className="py-3 pr-4 text-slate-500">
                          —
                        </td>
                      );
                    }
                    return (
                      <td key={l.role} className="py-2.5 pr-3 font-mono text-xs">
                        <span className="font-bold text-hextech-blue">
                          {computeRoleCarryScore(l.role, rs).toFixed(1)}
                        </span>{" "}
                        <span className="text-slate-400">({rs.games}G)</span>
                        {rs.intGames > 0 && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] text-hextech-red">
                            &bull; {rs.intGames} int (
                            {Math.round((rs.intGames / Math.max(1, rs.games)) * 100)}%)
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Jungler Gank Success Rate by Lane (0-14m) */}
      <div className="space-y-5 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Swords className="h-5 w-5 text-hextech-blue" />
            Jungler Gank Success Rate by Lane (0–14m)
            <ChartInfoBadge
              formula="Kill/Assist gank events in Top/Mid/Bot during 0–14m divided by (Successful ganks + Gank deaths in that lane)."
              scope="Shared group games only (2+ Leaguerboard friends on the same team)."
            />
          </h3>
          <p className="text-xs text-slate-400">
            Success rate = Kill/Assist ganks &divide; (Successful ganks + Deaths in that lane during 0–14m). Click any member to expand their gank &amp; gank-death log.
          </p>
        </div>

        {junglerGankRows.length === 0 ? (
          <p className="text-xs text-slate-400">
            No jungler gank data in current cache—click <strong>Sync Live Data</strong> once to compute 0–14m gank success rates.
          </p>
        ) : (
          <>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gankChartData} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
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
                    domain={[0, 100]}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(9, 20, 40, 0.92)",
                      borderColor: "#C8AA6E",
                      borderRadius: "0.75rem",
                      color: "#F0E6D2",
                    }}
                  />
                  <Legend />
                  <Bar dataKey="Top %" fill="#E84057" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Mid %" fill="#C8AA6E" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Bot %" fill="#0AC8B9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto border-t border-white/10 pt-4">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-3">#</th>
                    <th className="py-2.5 pr-4">Jungler</th>
                    <th className="py-2.5 pr-4">JGL Games</th>
                    <th className="py-2.5 pr-4">Top (Ganks / Deaths)</th>
                    <th className="py-2.5 pr-4">Mid (Ganks / Deaths)</th>
                    <th className="py-2.5 pr-4">Bot (Ganks / Deaths)</th>
                    <th className="py-2.5 pl-2">Overall (Ganks / Deaths)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hextech-border/60">
                  {junglerGankRows.map((row, idx) => {
                    const isOpen = expandedJungler === row.riotId;
                    return (
                      <React.Fragment key={row.riotId}>
                        <tr
                          onClick={() =>
                            setExpandedJungler((prev) =>
                              prev === row.riotId ? null : row.riotId
                            )
                          }
                          className="cursor-pointer hover:bg-white/5"
                        >
                          <td className="py-2.5 pr-3 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                            <span className="inline-flex items-center gap-1.5">
                              {shortName(row.riotId)}
                              {isOpen ? (
                                <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                              )}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 text-slate-300">{row.jg.jungleGames}G</td>
                          <td className="py-2.5 pr-4 font-mono">
                            <span className="text-emerald-300">{row.topRate}%</span>{" "}
                            <span className="text-[11px] text-slate-400">
                              ({row.jg.TOP.success}✓ / {row.jg.TOP.deaths}✗)
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 font-mono">
                            <span className="text-hextech-gold">{row.midRate}%</span>{" "}
                            <span className="text-[11px] text-slate-400">
                              ({row.jg.MIDDLE.success}✓ / {row.jg.MIDDLE.deaths}✗)
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 font-mono">
                            <span className="text-hextech-blue">{row.botRate}%</span>{" "}
                            <span className="text-[11px] text-slate-400">
                              ({row.jg.BOTTOM.success}✓ / {row.jg.BOTTOM.deaths}✗)
                            </span>
                          </td>
                          <td className="py-2.5 pl-2 font-mono font-bold text-hextech-goldLight">
                            {row.overallRate}%{" "}
                            <span className="text-[11px] font-normal text-slate-400">
                              ({row.totalSuccess} Ganks / {row.totalDeaths} Deaths)
                            </span>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={7} className="bg-black/25 px-3 py-3">
                              {row.jg.events.length === 0 ? (
                                <div className="text-xs text-slate-400">
                                  No 0–14m lane gank events recorded.
                                </div>
                              ) : (
                                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                                  {(() => {
                                    const byMatch = new Map<
                                      string,
                                      {
                                        matchId: string;
                                        queueId: number;
                                        championName: string;
                                        events: typeof row.jg.events;
                                      }
                                    >();
                                    for (const ev of row.jg.events) {
                                      const entry = byMatch.get(ev.matchId) ?? {
                                        matchId: ev.matchId,
                                        queueId: ev.queueId,
                                        championName: ev.championName,
                                        events: [],
                                      };
                                      entry.events.push(ev);
                                      byMatch.set(ev.matchId, entry);
                                    }
                                    const matchGroups = Array.from(byMatch.values()).sort((a, b) => {
                                      const ta = matchMetaById.get(a.matchId)?.gameCreation ?? 0;
                                      const tb = matchMetaById.get(b.matchId)?.gameCreation ?? 0;
                                      return tb - ta;
                                    });

                                    return matchGroups.map((mg) => {
                                      const matchKey = `${row.riotId}-${mg.matchId}`;
                                      const isMatchOpen = expandedGankMatch === matchKey;
                                      const successes = mg.events.filter(
                                        (e) => e.outcome === "success"
                                      ).length;
                                      const deaths = mg.events.length - successes;
                                      const meta = matchMetaById.get(mg.matchId);
                                      return (
                                        <div
                                          key={matchKey}
                                          className="rounded-lg border border-white/10 bg-white/5"
                                        >
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedGankMatch((prev) =>
                                                prev === matchKey ? null : matchKey
                                              )
                                            }
                                            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-white/5"
                                          >
                                            <div className="flex items-center gap-2.5">
                                              <ChampionIcon championName={mg.championName} size={24} />
                                              <div>
                                                <span className="font-semibold text-hextech-goldLight">
                                                  {displayChampionName(mg.championName)}
                                                </span>{" "}
                                                <span className="text-slate-400">
                                                  &bull; {queueLabel(mg.queueId)}
                                                  {meta
                                                    ? ` • ${new Date(
                                                        meta.gameCreation
                                                      ).toLocaleDateString()}`
                                                    : ""}
                                                </span>
                                              </div>
                                            </div>
                                            <div className="flex items-center gap-2.5 font-mono">
                                              <span className="text-emerald-300">
                                                {successes} Ganks
                                              </span>
                                              <span className="text-slate-500">/</span>
                                              <span className="text-hextech-red">
                                                {deaths} Deaths
                                              </span>
                                              {isMatchOpen ? (
                                                <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                                              ) : (
                                                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                                              )}
                                            </div>
                                          </button>

                                          {isMatchOpen && (
                                            <div className="space-y-1.5 border-t border-white/10 px-3 py-2">
                                              {mg.events.map((ev, ei) => {
                                                const mins = Math.floor(ev.timestampMs / 60000);
                                                const secs = String(
                                                  Math.floor((ev.timestampMs % 60000) / 1000)
                                                ).padStart(2, "0");
                                                return (
                                                  <div
                                                    key={`${ev.timestampMs}-${ei}`}
                                                    className="flex items-center justify-between text-xs"
                                                  >
                                                    <div>
                                                      <span className="mr-2 font-mono text-slate-400">
                                                        [{mins}:{secs}]
                                                      </span>
                                                      <span className="mr-2 font-semibold text-hextech-gold">
                                                        {ev.lane === "MIDDLE" ? "MID" : ev.lane}
                                                      </span>
                                                      <span
                                                        className={
                                                          ev.outcome === "success"
                                                            ? "text-emerald-300"
                                                            : "text-hextech-red"
                                                        }
                                                      >
                                                        {ev.outcome === "success"
                                                          ? `Gank Kill/Assist (${ev.targetChampion})`
                                                          : `Died on Gank (to ${ev.targetChampion})`}
                                                      </span>
                                                    </div>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    });
                                  })()}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Laner Vulnerability (Ganked & Caught) */}
      <div className="space-y-4 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <ShieldAlert className="h-5 w-5 text-hextech-red" />
            Laner Vulnerability (Ganked &amp; Caught)
          </h3>
          <p className="text-xs text-slate-400">
            How often each player gets caught while playing a lane (0–14m deaths involving the enemy Jungler, and outnumbered deaths to 2+ enemies).
          </p>
        </div>

        {vulnerabilityRows.length === 0 ? (
          <p className="text-xs text-slate-400">
            No vulnerability data in current cache—click <strong>Sync Live Data</strong> once to compute.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">#</th>
                  <th className="py-2.5 pr-4">Player</th>
                  <th className="py-2.5 pr-4">Laner Games</th>
                  <th className="py-2.5 pr-4">Ganked (0–14m)</th>
                  <th className="py-2.5 pr-4">Ganked / Game</th>
                  <th className="py-2.5 pr-4">Caught (2+ Enemies)</th>
                  <th className="py-2.5 pl-2">Caught / Game</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hextech-border/60">
                {vulnerabilityRows.map((row, idx) => (
                  <tr key={row.riotId} className="hover:bg-white/5">
                    <td className="py-2.5 pr-3 font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                      {shortName(row.riotId)}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">{row.v.lanerGames}G</td>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-hextech-red">
                      {row.v.gankedDeaths0to14}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-amber-300">
                      {row.gankedPerGame.toFixed(2)}/G
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-200">
                      {row.v.multiEnemyDeaths}
                    </td>
                    <td className="py-2.5 pl-2 font-mono text-hextech-blue">
                      {row.caughtPerGame.toFixed(2)}/G
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 1v1 Solo Deaths (Laners & JGL vs JGL) */}
      <div className="space-y-4 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Crosshair className="h-5 w-5 text-amber-400" />
            1v1 Solo Deaths (Lane &amp; Jungle Diff)
          </h3>
          <p className="text-xs text-slate-400">
            Deaths with 0 enemy assists (pure 1v1), including when a Jungler gets solo-killed by the enemy Jungler. Click a player to inspect their solo deaths.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3">#</th>
                <th className="py-2.5 pr-4">Player</th>
                <th className="py-2.5 pr-4">Games</th>
                <th className="py-2.5 pr-4">Total Solo Deaths</th>
                <th className="py-2.5 pr-4">Solo / Game</th>
                <th className="py-2.5 pr-4">0–14m (Laning)</th>
                <th className="py-2.5 pr-4">14m+ (Late)</th>
                <th className="py-2.5 pl-2">JGL vs JGL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {soloDeathRows.map((row, idx) => {
                const isOpen = expandedSoloPlayer === row.riotId;
                return (
                  <React.Fragment key={row.riotId}>
                    <tr
                      onClick={() =>
                        setExpandedSoloPlayer((prev) =>
                          prev === row.riotId ? null : row.riotId
                        )
                      }
                      className="cursor-pointer hover:bg-white/5"
                    >
                      <td className="py-2.5 pr-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                        <span className="inline-flex items-center gap-1.5">
                          {shortName(row.riotId)}
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300">{row.games}G</td>
                      <td className="py-2.5 pr-4 font-mono font-bold text-hextech-red">
                        {row.sd.total}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-amber-300">
                        {row.perGame.toFixed(2)}/G
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-200">{row.sd.lane0to14}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-300">{row.sd.late14plus}</td>
                      <td className="py-2.5 pl-2">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 font-mono text-xs font-semibold ${
                            row.sd.junglerVsJungler > 0
                              ? "bg-purple-500/20 text-purple-300"
                              : "bg-white/5 text-slate-500"
                          }`}
                        >
                          {row.sd.junglerVsJungler}
                        </span>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={8} className="bg-black/25 px-3 py-3">
                          {row.sd.events.length === 0 ? (
                            <div className="text-xs text-slate-400">
                              No 1v1 solo deaths recorded (or click Sync Live Data once to populate).
                            </div>
                          ) : (
                            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                              {(() => {
                                const byMatch = new Map<
                                  string,
                                  {
                                    matchId: string;
                                    queueId: number;
                                    victimChampion: string;
                                    events: typeof row.sd.events;
                                  }
                                >();
                                for (const ev of row.sd.events) {
                                  const entry = byMatch.get(ev.matchId) ?? {
                                    matchId: ev.matchId,
                                    queueId: ev.queueId,
                                    victimChampion: ev.victimChampion,
                                    events: [],
                                  };
                                  entry.events.push(ev);
                                  byMatch.set(ev.matchId, entry);
                                }
                                const matchGroups = Array.from(byMatch.values()).sort((a, b) => {
                                  const ta = matchMetaById.get(a.matchId)?.gameCreation ?? 0;
                                  const tb = matchMetaById.get(b.matchId)?.gameCreation ?? 0;
                                  return tb - ta;
                                });

                                return matchGroups.map((mg) => {
                                  const matchKey = `${row.riotId}-solo-${mg.matchId}`;
                                  const isMatchOpen = expandedSoloMatch === matchKey;
                                  const hasJglDiff = mg.events.some((e) => e.isJungleVsJungle);
                                  const meta = matchMetaById.get(mg.matchId);
                                  return (
                                    <div
                                      key={matchKey}
                                      className="rounded-lg border border-white/10 bg-white/5"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSoloMatch((prev) =>
                                            prev === matchKey ? null : matchKey
                                          )
                                        }
                                        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-white/5"
                                      >
                                        <div className="flex items-center gap-2.5">
                                          <ChampionIcon championName={mg.victimChampion} size={24} />
                                          <div>
                                            <span className="font-semibold text-hextech-goldLight">
                                              {displayChampionName(mg.victimChampion)}
                                            </span>{" "}
                                            <span className="text-slate-400">
                                              &bull; {queueLabel(mg.queueId)}
                                              {meta
                                                ? ` • ${new Date(
                                                    meta.gameCreation
                                                  ).toLocaleDateString()}`
                                                : ""}
                                            </span>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-2 font-mono">
                                          {hasJglDiff && (
                                            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
                                              JGL vs JGL
                                            </span>
                                          )}
                                          <span className="text-hextech-red">
                                            {mg.events.length} Solo{" "}
                                            {mg.events.length === 1 ? "Death" : "Deaths"}
                                          </span>
                                          {isMatchOpen ? (
                                            <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                                          ) : (
                                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                                          )}
                                        </div>
                                      </button>

                                      {isMatchOpen && (
                                        <div className="space-y-1.5 border-t border-white/10 px-3 py-2">
                                          {mg.events.map((ev, ei) => {
                                            const mins = Math.floor(ev.timestampMs / 60000);
                                            const secs = String(
                                              Math.floor((ev.timestampMs % 60000) / 1000)
                                            ).padStart(2, "0");
                                            return (
                                              <div
                                                key={`${ev.timestampMs}-${ei}`}
                                                className="flex items-center justify-between text-xs"
                                              >
                                                <div>
                                                  <span className="mr-2 font-mono text-slate-400">
                                                    [{mins}:{secs}]
                                                  </span>
                                                  <span className="font-semibold text-hextech-goldLight">
                                                    {displayChampionName(ev.victimChampion)}
                                                  </span>{" "}
                                                  <span className="text-slate-400">soloed by</span>{" "}
                                                  <span className="font-semibold text-hextech-red">
                                                    {displayChampionName(ev.killerChampion)}
                                                  </span>
                                                </div>
                                                {ev.isJungleVsJungle && (
                                                  <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
                                                    JGL vs JGL
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {/* 1v1 Solo Kills (Lane & Jungle Diff) */}
      <div className="space-y-4 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Swords className="h-5 w-5 text-emerald-400" />
            1v1 Solo Kills (Lane &amp; Jungle Diff)
          </h3>
          <p className="text-xs text-slate-400">
            Pure 1v1 solo kills (0 allied assists), including Jungler solo-killing the enemy Jungler. Click a player to inspect individual games.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3">#</th>
                <th className="py-2.5 pr-4">Player</th>
                <th className="py-2.5 pr-4">Games</th>
                <th className="py-2.5 pr-4">Total Solo Kills</th>
                <th className="py-2.5 pr-4">Solo / Game</th>
                <th className="py-2.5 pr-4">0–14m (Laning)</th>
                <th className="py-2.5 pr-4">14m+ (Late)</th>
                <th className="py-2.5 pl-2">JGL vs JGL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {soloKillRows.map((row, idx) => {
                const isOpen = expandedSoloKillPlayer === row.riotId;
                return (
                  <React.Fragment key={row.riotId}>
                    <tr
                      onClick={() =>
                        setExpandedSoloKillPlayer((prev) =>
                          prev === row.riotId ? null : row.riotId
                        )
                      }
                      className="cursor-pointer hover:bg-white/5"
                    >
                      <td className="py-2.5 pr-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                        <span className="inline-flex items-center gap-1.5">
                          {shortName(row.riotId)}
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300">{row.games}G</td>
                      <td className="py-2.5 pr-4 font-mono font-bold text-emerald-300">
                        {row.sk.total}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-hextech-gold">
                        {row.perGame.toFixed(2)}/G
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-200">{row.sk.lane0to14}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-300">{row.sk.late14plus}</td>
                      <td className="py-2.5 pl-2">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 font-mono text-xs font-semibold ${
                            row.sk.junglerVsJungler > 0
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-white/5 text-slate-500"
                          }`}
                        >
                          {row.sk.junglerVsJungler}
                        </span>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={8} className="bg-black/25 px-3 py-3">
                          {row.sk.events.length === 0 ? (
                            <div className="text-xs text-slate-400">
                              No 1v1 solo kills recorded (or click Sync Live Data once to populate).
                            </div>
                          ) : (
                            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                              {(() => {
                                const byMatch = new Map<
                                  string,
                                  {
                                    matchId: string;
                                    queueId: number;
                                    killerChampion: string;
                                    events: typeof row.sk.events;
                                  }
                                >();
                                for (const ev of row.sk.events) {
                                  const entry = byMatch.get(ev.matchId) ?? {
                                    matchId: ev.matchId,
                                    queueId: ev.queueId,
                                    killerChampion: ev.killerChampion,
                                    events: [],
                                  };
                                  entry.events.push(ev);
                                  byMatch.set(ev.matchId, entry);
                                }
                                const matchGroups = Array.from(byMatch.values()).sort((a, b) => {
                                  const ta = matchMetaById.get(a.matchId)?.gameCreation ?? 0;
                                  const tb = matchMetaById.get(b.matchId)?.gameCreation ?? 0;
                                  return tb - ta;
                                });

                                return matchGroups.map((mg) => {
                                  const matchKey = `${row.riotId}-sk-${mg.matchId}`;
                                  const isMatchOpen = expandedSoloKillMatch === matchKey;
                                  const hasJglDiff = mg.events.some((e) => e.isJungleVsJungle);
                                  const meta = matchMetaById.get(mg.matchId);
                                  return (
                                    <div
                                      key={matchKey}
                                      className="rounded-lg border border-white/10 bg-white/5"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSoloKillMatch((prev) =>
                                            prev === matchKey ? null : matchKey
                                          )
                                        }
                                        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-white/5"
                                      >
                                        <div className="flex items-center gap-2.5">
                                          <ChampionIcon championName={mg.killerChampion} size={24} />
                                          <div>
                                            <span className="font-semibold text-hextech-goldLight">
                                              {displayChampionName(mg.killerChampion)}
                                            </span>{" "}
                                            <span className="text-slate-400">
                                              &bull; {queueLabel(mg.queueId)}
                                              {meta
                                                ? ` • ${new Date(
                                                    meta.gameCreation
                                                  ).toLocaleDateString()}`
                                                : ""}
                                            </span>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-2 font-mono">
                                          {hasJglDiff && (
                                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                              JGL vs JGL
                                            </span>
                                          )}
                                          <span className="text-emerald-300">
                                            {mg.events.length} Solo{" "}
                                            {mg.events.length === 1 ? "Kill" : "Kills"}
                                          </span>
                                          {isMatchOpen ? (
                                            <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                                          ) : (
                                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                                          )}
                                        </div>
                                      </button>

                                      {isMatchOpen && (
                                        <div className="space-y-1.5 border-t border-white/10 px-3 py-2">
                                          {mg.events.map((ev, ei) => {
                                            const mins = Math.floor(ev.timestampMs / 60000);
                                            const secs = String(
                                              Math.floor((ev.timestampMs % 60000) / 1000)
                                            ).padStart(2, "0");
                                            return (
                                              <div
                                                key={`${ev.timestampMs}-${ei}`}
                                                className="flex items-center justify-between text-xs"
                                              >
                                                <div>
                                                  <span className="mr-2 font-mono text-slate-400">
                                                    [{mins}:{secs}]
                                                  </span>
                                                  <span className="font-semibold text-hextech-goldLight">
                                                    {displayChampionName(ev.killerChampion)}
                                                  </span>{" "}
                                                  <span className="text-slate-400">soloed</span>{" "}
                                                  <span className="font-semibold text-emerald-300">
                                                    {displayChampionName(ev.victimChampion)}
                                                  </span>
                                                </div>
                                                {ev.isJungleVsJungle && (
                                                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                                    JGL vs JGL
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

