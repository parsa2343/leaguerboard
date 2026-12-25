"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertOctagon, ArrowUpDown, Award, Eye, Flame, Skull, Swords, Trophy } from "lucide-react";
import { ChampionIcon } from "@/components/ChampionIcon";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { computePlayerCarryScores, computeRoleCarryScore, getPlayerRoleBaseline } from "@/lib/carryScore";
import { queueLabel } from "@/lib/queues";
import { LaneRole, LeaderboardDataset, PlayerLeaderboardStats } from "@/lib/types";

const LANE_OPTIONS: Array<{ id: "ALL" | LaneRole; label: string }> = [
  { id: "ALL", label: "All Lanes" },
  { id: "TOP", label: "Top" },
  { id: "JUNGLE", label: "Jungle" },
  { id: "MIDDLE", label: "Mid" },
  { id: "BOTTOM", label: "ADC" },
  { id: "UTILITY", label: "Support" },
];

const RADAR_COLORS = ["#0AC8B9", "#C8AA6E", "#E84057", "#60A5FA", "#A78BFA"];

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function kdaValue(p: PlayerLeaderboardStats): number {
  return (p.totalKills + p.totalAssists) / Math.max(1, p.totalDeaths);
}

function pct(val: number, digits = 1): string {
  return `${(val * 100).toFixed(digits)}%`;
}

type RankSortKey =
  | "carryScore"
  | "avgRank"
  | "avgDamageShare"
  | "avgGoldShare"
  | "avgVisionPerMin"
  | "killsPerGame"
  | "kda"
  | "intGames"
  | "intRate"
  | "timeDeadMinutes";

export function CarryVisionView({ data }: { data: LeaderboardDataset }) {
  const [sortKey, setSortKey] = useState<RankSortKey>("carryScore");
  const [sortDesc, setSortDesc] = useState(true);
  const [tableLane, setTableLane] = useState<"ALL" | LaneRole>("ALL");
  const [playerLaneOverrides, setPlayerLaneOverrides] = useState<
    Record<string, "ALL" | LaneRole>
  >({});
  const [radarPlayers, setRadarPlayers] = useState<string[]>(() =>
    data.players.slice(0, 4).map((p) => p.riotId)
  );

  // Compute disaster / int games from sharedMatches
  const { disasterGames, intCountByPlayer } = useMemo(() => {
    const intCounts = new Map<string, number>();
    const games: Array<{
      matchId: string;
      queueId: number;
      gameCreation: number;
      win: boolean;
      riotId: string;
      championName: string;
      kills: number;
      deaths: number;
      assists: number;
      kda: number;
      damageShare: number;
      goldShare?: number;
      visionScore?: number;
      badnessScore: number;
    }> = [];

    for (const m of data.sharedMatches) {
      for (const p of m.players) {
        const kda = (p.kills + p.assists) / Math.max(1, p.deaths);
        const isDisaster =
          p.isInt ??
          ((p.deaths >= 7 && kda < 1.35) ||
            (p.deaths >= 5 && kda < 0.85) ||
            (p.damageShare < 0.10 && p.deaths >= 5 && kda < 1.5));

        if (isDisaster) {
          intCounts.set(p.riotId, (intCounts.get(p.riotId) ?? 0) + 1);
          const badnessScore = p.deaths * 2 - kda * 3 + (0.2 - Math.min(0.2, p.damageShare)) * 20;
          games.push({
            matchId: m.matchId,
            queueId: m.queueId,
            gameCreation: m.gameCreation,
            win: m.win,
            riotId: p.riotId,
            championName: p.championName,
            kills: p.kills,
            deaths: p.deaths,
            assists: p.assists,
            kda,
            damageShare: p.damageShare,
            goldShare: p.goldShare,
            visionScore: p.visionScore,
            badnessScore,
          });
        }
      }
    }

    games.sort((a, b) => b.badnessScore - a.badnessScore || b.deaths - a.deaths);
    return { disasterGames: games.slice(0, 24), intCountByPlayer: intCounts };
  }, [data.sharedMatches]);

  // Compute role-adjusted average ranking & composite Carry Score ("Sorest Back")
  const rankedPlayers = useMemo(() => {
    const list = data.players.filter((p) => p.gamesPlayedTogether > 0);
    if (list.length === 0) return [];

    const carryMap = computePlayerCarryScores(list);

    const maxDmgAdj = Math.max(
      ...list.map((p) => p.avgDamageShare / getPlayerRoleBaseline(p).dmg),
      0.01
    );
    const maxGoldAdj = Math.max(
      ...list.map((p) => p.avgGoldShare / getPlayerRoleBaseline(p).gold),
      0.01
    );
    const maxVisAdj = Math.max(
      ...list.map((p) => p.avgVisionPerMin / getPlayerRoleBaseline(p).vis),
      0.01
    );
    const maxKdaAdj = Math.max(
      ...list.map((p) => kdaValue(p) / getPlayerRoleBaseline(p).kda),
      0.01
    );

    return list.map((p) => {
      const base = getPlayerRoleBaseline(p);
      const entry = carryMap.get(p.riotId);
      const kda = entry?.kda ?? kdaValue(p);
      const killsPerGame = entry?.killsPerGame ?? p.totalKills / Math.max(1, p.gamesPlayedTogether);
      const avgRank = entry?.avgRank ?? 1;
      const carryScore = entry?.carryScore ?? 0;
      const intGames = intCountByPlayer.get(p.riotId) ?? 0;
      const intRate = intGames / Math.max(1, p.gamesPlayedTogether);

      const dmgNorm = ((p.avgDamageShare / base.dmg) / maxDmgAdj) * 100;
      const goldNorm = ((p.avgGoldShare / base.gold) / maxGoldAdj) * 100;
      const visNorm = ((p.avgVisionPerMin / base.vis) / maxVisAdj) * 100;
      const kdaNorm = ((kda / base.kda) / maxKdaAdj) * 100;

      return {
        ...p,
        kda,
        killsPerGame,
        avgRank,
        carryScore,
        intGames,
        intRate,
        dmgNorm,
        goldNorm,
        visNorm,
        kdaNorm,
        ranks: entry?.ranks ?? {
          wr: 1,
          kills: 1,
          kda: 1,
          dmg: 1,
          gold: 1,
          vis: 1,
        },
      };
    });
  }, [data.players, intCountByPlayer]);

  const sorestBack = useMemo(
    () => [...rankedPlayers].sort((a, b) => b.carryScore - a.carryScore)[0],
    [rankedPlayers]
  );

  const biggestInter = useMemo(
    () =>
      [...rankedPlayers].sort(
        (a, b) => b.intRate - a.intRate || b.intGames - a.intGames || a.carryScore - b.carryScore
      )[0],
    [rankedPlayers]
  );

  const sortedTable = useMemo(() => {
    // Build lane-scoped rows for the Criteria Rankings table
    const laneScoped = rankedPlayers
      .map((p) => {
        const laneChoice = playerLaneOverrides[p.riotId] ?? tableLane;
        if (laneChoice === "ALL") {
          return {
            ...p,
            activeLane: "ALL" as const,
            laneGames: p.gamesPlayedTogether,
          };
        }
        const rs = p.roleStats?.[laneChoice];
        if (!rs || rs.games === 0) return null;
        const kda = (rs.kills + rs.assists) / Math.max(1, rs.deaths);
        const killsPerGame = rs.kills / Math.max(1, rs.games);
        return {
          ...p,
          activeLane: laneChoice,
          laneGames: rs.games,
          avgDamageShare: rs.avgDamageShare,
          avgGoldShare: rs.avgGoldShare,
          avgVisionPerMin: rs.avgVisionPerMin,
          killsPerGame,
          kda,
          carryScore: computeRoleCarryScore(laneChoice, rs),
          intGames: rs.intGames,
          intRate: rs.intGames / Math.max(1, rs.games),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const rankMap = (getter: (r: (typeof laneScoped)[number]) => number) => {
      const s = [...laneScoped].sort((a, b) => getter(b) - getter(a));
      const m = new Map<string, number>();
      s.forEach((r, i) => m.set(r.riotId, i + 1));
      return m;
    };

    const dmgR = rankMap((r) => r.avgDamageShare);
    const goldR = rankMap((r) => r.avgGoldShare);
    const visR = rankMap((r) => r.avgVisionPerMin);
    const kdaR = rankMap((r) => r.kda);
    const killsR = rankMap((r) => r.killsPerGame);

    const withRanks = laneScoped.map((r) => {
      const dmg = dmgR.get(r.riotId) ?? 1;
      const gold = goldR.get(r.riotId) ?? 1;
      const vis = visR.get(r.riotId) ?? 1;
      const kda = kdaR.get(r.riotId) ?? 1;
      const kills = killsR.get(r.riotId) ?? 1;
      const avgRank = gold * 0.3 + kda * 0.3 + dmg * 0.25 + vis * 0.15;
      return {
        ...r,
        avgRank,
        ranks: {
          ...r.ranks,
          dmg,
          gold,
          vis,
          kda,
          kills,
        },
      };
    });

    withRanks.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      return sortDesc ? bv - av : av - bv;
    });
    return withRanks;
  }, [rankedPlayers, sortKey, sortDesc, tableLane, playerLaneOverrides]);

  const activeRadarIds = useMemo(() => {
    const valid = radarPlayers.filter((id) => rankedPlayers.some((p) => p.riotId === id));
    if (valid.length > 0) return valid;
    return rankedPlayers.slice(0, 4).map((p) => p.riotId);
  }, [radarPlayers, rankedPlayers]);

  const radarData = useMemo(() => {
    const axes = [
      { key: "dmgNorm", label: "Damage Share" },
      { key: "goldNorm", label: "Gold Share" },
      { key: "visNorm", label: "Vision / Min" },
      { key: "kdaNorm", label: "KDA" },
    ] as const;

    return axes.map((axis) => {
      const row: Record<string, string | number> = { metric: axis.label };
      for (const id of activeRadarIds) {
        const player = rankedPlayers.find((p) => p.riotId === id);
        if (player) {
          row[shortName(id)] = Math.round(player[axis.key]);
        }
      }
      return row;
    });
  }, [activeRadarIds, rankedPlayers]);

  const barChartData = [...rankedPlayers]
    .sort((a, b) => b.avgDamageShare - a.avgDamageShare)
    .map((p) => ({
      name: shortName(p.riotId),
      dmgShare: +(p.avgDamageShare * 100).toFixed(1),
      goldShare: +(p.avgGoldShare * 100).toFixed(1),
    }));

  const toggleRadarPlayer = (riotId: string) => {
    setRadarPlayers((prev) => {
      if (prev.includes(riotId)) {
        return prev.length > 1 ? prev.filter((id) => id !== riotId) : prev;
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), riotId];
      }
      return [...prev, riotId];
    });
  };

  const handleSort = (key: RankSortKey) => {
    if (sortKey === key) setSortDesc((d) => !d);
    else {
      setSortKey(key);
      setSortDesc(key !== "avgRank");
    }
  };

  return (
    <div className="space-y-6">
      {/* Sorest Back & Biggest Inter Hero Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-hextech-gold/40 bg-hextech-card p-5 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-hextech-gold">
              Sorest Back (Biggest Carry)
            </span>
            <Trophy className="h-5 w-5 text-hextech-gold" />
          </div>
          <div className="mt-2 text-2xl font-bold text-hextech-goldLight">
            {sorestBack ? shortName(sorestBack.riotId) : "—"}
          </div>
          {sorestBack && (
            <div className="mt-1 text-xs text-slate-300">
              Carry Score:{" "}
              <span className="font-mono font-semibold text-hextech-blue">
                {sorestBack.carryScore.toFixed(1)}
              </span>{" "}
              <span className="text-slate-400">
                (Avg Rank #{sorestBack.avgRank.toFixed(1)})
              </span>{" "}
              &bull; {sorestBack.killsPerGame.toFixed(1)} K/G &bull; {sorestBack.kda.toFixed(2)} KDA
              &bull; {pct(sorestBack.avgDamageShare)} dmg
            </div>
          )}
        </div>

        <div className="rounded-xl border border-hextech-red/40 bg-hextech-card p-5 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-hextech-red">
              Biggest Inter
            </span>
            <AlertOctagon className="h-5 w-5 text-hextech-red" />
          </div>
          <div className="mt-2 text-2xl font-bold text-hextech-goldLight">
            {biggestInter ? shortName(biggestInter.riotId) : "—"}
          </div>
          {biggestInter && (
            <div className="mt-1 text-xs text-slate-300">
              <span className="font-semibold text-hextech-red">
                {pct(biggestInter.intRate)} int rate
              </span>{" "}
              ({biggestInter.intGames}/{biggestInter.gamesPlayedTogether}G) &bull;{" "}
              {biggestInter.timeDeadMinutes} min gray screen &bull;{" "}
              {biggestInter.kda.toFixed(2)} KDA
            </div>
          )}
        </div>
      </div>

      {/* Spiderweb (Radar) Graph + Damage vs Gold Bar Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <div className="mb-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <Award className="h-5 w-5 text-hextech-blue" />
              Carry Spiderweb (Normalized 0–100)
              <ChartInfoBadge
                formula="Each player's role-adjusted Damage Share, Gold Share, Vision/Min, and KDA normalized to 0–100 against the group max."
                scope="Shared group games only (2+ Leaguerboard friends on the same team)."
              />
            </h2>
            <p className="text-xs text-slate-400">
              Select up to 5 players to compare across Damage Share, Gold Share, Vision/Min, and KDA.
            </p>
          </div>

          <div className="mb-3 flex flex-wrap gap-1.5">
            {rankedPlayers.map((p) => {
              const selected = activeRadarIds.includes(p.riotId);
              return (
                <button
                  key={p.riotId}
                  type="button"
                  onClick={() => toggleRadarPlayer(p.riotId)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                    selected
                      ? "border-hextech-gold bg-hextech-gold/20 text-hextech-goldLight"
                      : "border-white/10 bg-white/5 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {shortName(p.riotId)}
                </button>
              );
            })}
          </div>

          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(255,255,255,0.12)" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: "#CBD5E1", fontSize: 12 }} />
                <PolarRadiusAxis
                  angle={30}
                  domain={[0, 100]}
                  tick={{ fill: "#64748B", fontSize: 10 }}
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
                {activeRadarIds.map((id, idx) => (
                  <Radar
                    key={id}
                    name={shortName(id)}
                    dataKey={shortName(id)}
                    stroke={RADAR_COLORS[idx % RADAR_COLORS.length]}
                    fill={RADAR_COLORS[idx % RADAR_COLORS.length]}
                    fillOpacity={0.18}
                  />
                ))}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <Flame className="h-5 w-5 text-hextech-red" />
              Team Damage Share % vs Gold Share %
              <ChartInfoBadge
                formula="Damage Share = sum(player damage) / sum(team damage) weighted by total team damage; Gold Share = avg(player gold / team gold)."
                scope="Shared group games only (2+ Leaguerboard friends on the same team)."
              />
            </h2>
            <p className="text-xs text-slate-400">
              Who pumps damage with their gold vs. taking resources and coasting.
            </p>
          </div>

          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barChartData} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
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
                <YAxis stroke="#94A3B8" tick={{ fill: "#CBD5E1", fontSize: 12 }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(9, 20, 40, 0.92)",
                    borderColor: "#C8AA6E",
                    borderRadius: "0.75rem",
                    color: "#F0E6D2",
                  }}
                />
                <Legend />
                <Bar dataKey="dmgShare" name="Damage Share %" fill="#E84057" radius={[4, 4, 0, 0]} />
                <Bar dataKey="goldShare" name="Gold Share %" fill="#C8AA6E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Criteria Rankings Table */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <Eye className="h-5 w-5 text-hextech-blue" />
              Carry &amp; Int Rankings by Criteria
            </h2>
            <p className="text-sm text-slate-400">
              Ranks every player on Total Damage Share, Gold Share, Vision/Min, KDA, and Disaster Games.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {LANE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTableLane(opt.id);
                  setPlayerLaneOverrides({});
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  tableLane === opt.id
                    ? "border-hextech-gold bg-hextech-gold text-hextech-bg"
                    : "border-white/15 bg-white/5 text-slate-300 hover:border-hextech-gold/60"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hextech-border text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-2.5">#</th>
                <th className="py-2.5 pr-3">Player</th>
                <th className="py-2.5 pr-3">Lane</th>
                <SortableTh
                  label="Carry"
                  active={sortKey === "carryScore"}
                  desc={sortDesc}
                  onClick={() => handleSort("carryScore")}
                />
                <SortableTh
                  label="Avg #"
                  active={sortKey === "avgRank"}
                  desc={sortDesc}
                  onClick={() => handleSort("avgRank")}
                />
                <SortableTh
                  label="Dmg %"
                  active={sortKey === "avgDamageShare"}
                  desc={sortDesc}
                  onClick={() => handleSort("avgDamageShare")}
                />
                <SortableTh
                  label="Gold %"
                  active={sortKey === "avgGoldShare"}
                  desc={sortDesc}
                  onClick={() => handleSort("avgGoldShare")}
                />
                <SortableTh
                  label="Vis/m"
                  active={sortKey === "avgVisionPerMin"}
                  desc={sortDesc}
                  onClick={() => handleSort("avgVisionPerMin")}
                />
                <SortableTh
                  label="K/G"
                  active={sortKey === "killsPerGame"}
                  desc={sortDesc}
                  onClick={() => handleSort("killsPerGame")}
                />
                <SortableTh
                  label="KDA"
                  active={sortKey === "kda"}
                  desc={sortDesc}
                  onClick={() => handleSort("kda")}
                />
                <SortableTh
                  label="Int Rate"
                  active={sortKey === "intRate"}
                  desc={sortDesc}
                  onClick={() => handleSort("intRate")}
                />
                <SortableTh
                  label="Dead"
                  active={sortKey === "timeDeadMinutes"}
                  desc={sortDesc}
                  onClick={() => handleSort("timeDeadMinutes")}
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {sortedTable.map((p, idx) => (
                <tr key={p.riotId} className="hover:bg-white/5 transition-colors">
                  <td className="py-2.5 pr-2.5 font-mono text-slate-400">{idx + 1}</td>
                  <td className="py-2.5 pr-3 font-medium text-hextech-goldLight">
                    {shortName(p.riotId)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={p.activeLane}
                      onChange={(e) =>
                        setPlayerLaneOverrides((prev) => ({
                          ...prev,
                          [p.riotId]: e.target.value as "ALL" | LaneRole,
                        }))
                      }
                      className="rounded-md border border-white/15 bg-hextech-bg px-2 py-1 text-xs text-slate-200 focus:border-hextech-gold focus:outline-none"
                    >
                      <option value="ALL">All ({p.gamesPlayedTogether}G)</option>
                      {(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as LaneRole[]).map(
                        (role) => {
                          const g = p.roleStats?.[role]?.games ?? 0;
                          if (g === 0) return null;
                          const label = LANE_OPTIONS.find((l) => l.id === role)?.label ?? role;
                          return (
                            <option key={role} value={role}>
                              {label} ({g}G)
                            </option>
                          );
                        }
                      )}
                    </select>
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-bold text-hextech-blue">
                    {p.carryScore.toFixed(1)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-hextech-gold">
                    #{p.avgRank.toFixed(1)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-200">
                    {pct(p.avgDamageShare)}{" "}
                    <span className="text-[11px] text-slate-500">(#{p.ranks.dmg})</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-200">
                    {pct(p.avgGoldShare)}{" "}
                    <span className="text-[11px] text-slate-500">(#{p.ranks.gold})</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-200">
                    {p.avgVisionPerMin.toFixed(2)}{" "}
                    <span className="text-[11px] text-slate-500">(#{p.ranks.vis})</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-emerald-300">
                    {p.killsPerGame.toFixed(1)}{" "}
                    <span className="text-[11px] text-slate-500">(#{p.ranks.kills})</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-amber-300">
                    {p.kda.toFixed(2)}{" "}
                    <span className="text-[11px] text-slate-500">(#{p.ranks.kda})</span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                        p.intGames > 0
                          ? "bg-hextech-red/15 text-hextech-red"
                          : "bg-white/5 text-slate-400"
                      }`}
                    >
                      {p.intGames} ({pct(p.intRate, 0)})
                    </span>
                  </td>
                  <td className="py-2.5 pl-2 font-mono text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Skull className="h-3 w-3 text-slate-500" />
                      {p.timeDeadMinutes}m
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Aggressivity (Turret Dives & Tower Deaths) */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Swords className="h-5 w-5 text-hextech-red" />
            Aggressivity (Turret Dives &amp; Tower Damage)
          </h2>
          <p className="text-sm text-slate-400">
            Kills secured near enemy turrets vs. deaths while taking tower damage (<code className="text-hextech-blue">TOWER</code> in timeline).
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3">#</th>
                <th className="py-3 pr-4">Player</th>
                <th className="py-3 pr-4">Games</th>
                <th className="py-3 pr-4">Dive Kills</th>
                <th className="py-3 pr-4">Tower Deaths</th>
                <th className="py-3 pr-4">Aggressivity / Game</th>
                <th className="py-3 pl-2">Dive Success %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {[...rankedPlayers]
                .sort((a, b) => {
                  const agA =
                    ((a.aggressivity?.diveKills ?? 0) + (a.aggressivity?.turretDeaths ?? 0)) /
                    Math.max(1, a.gamesPlayedTogether);
                  const agB =
                    ((b.aggressivity?.diveKills ?? 0) + (b.aggressivity?.turretDeaths ?? 0)) /
                    Math.max(1, b.gamesPlayedTogether);
                  return agB - agA;
                })
                .map((p, idx) => {
                  const dk = p.aggressivity?.diveKills ?? 0;
                  const td = p.aggressivity?.turretDeaths ?? 0;
                  const perGame = (dk + td) / Math.max(1, p.gamesPlayedTogether);
                  const succRate = dk + td > 0 ? Math.round((dk / (dk + td)) * 100) : 0;
                  return (
                    <tr key={p.riotId} className="hover:bg-white/5 transition-colors">
                      <td className="py-2.5 pr-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                        {shortName(p.riotId)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300">{p.gamesPlayedTogether}G</td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-emerald-300">{dk}</td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-hextech-red">{td}</td>
                      <td className="py-2.5 pr-4 font-mono font-bold text-amber-300">
                        {perGame.toFixed(2)}/G
                      </td>
                      <td className="py-2.5 pl-2 font-mono text-hextech-blue">
                        {dk + td > 0 ? `${succRate}%` : "—"}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Disaster / Int Games Hall of Shame */}
      <div className="rounded-xl border border-hextech-red/30 bg-hextech-card p-5 shadow-lg">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <AlertOctagon className="h-5 w-5 text-hextech-red" />
            The Int Hall of Shame (Worst Individual Performances)
          </h2>
          <p className="text-sm text-slate-400">
            Highlighted shared games with high deaths &amp; low KDA or minimal damage contribution.
          </p>
        </div>

        {disasterGames.length === 0 ? (
          <p className="text-sm text-slate-400">No disaster games detected in the current filter.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {disasterGames.map((g, idx) => (
              <div
                key={`${g.matchId}-${g.riotId}-${idx}`}
                className="rounded-xl border border-hextech-red/25 bg-white/5 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <ChampionIcon championName={g.championName} size={32} />
                    <div>
                      <div className="font-semibold text-hextech-goldLight">
                        {shortName(g.riotId)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {g.championName} &bull; {queueLabel(g.queueId)}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                      g.win
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-hextech-red/20 text-hextech-red"
                    }`}
                  >
                    {g.win ? "Win" : "Loss"}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-1 rounded-lg bg-black/25 p-2 text-center font-mono">
                  <div>
                    <div className="text-[10px] text-slate-400">KDA</div>
                    <div className="font-semibold text-hextech-red">
                      {g.kills}/{g.deaths}/{g.assists}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Dmg %</div>
                    <div className="text-slate-200">{pct(g.damageShare, 0)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Gold %</div>
                    <div className="text-slate-200">
                      {g.goldShare !== undefined ? pct(g.goldShare, 0) : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Vision</div>
                    <div className="text-hextech-blue">{g.visionScore ?? "—"}</div>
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
    <th className="py-2.5 pr-3">
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 hover:text-hextech-goldLight ${
          active ? "text-hextech-gold" : ""
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="h-3 w-3" />
        {active && <span className="text-[10px]">{desc ? "▼" : "▲"}</span>}
      </button>
    </th>
  );
}
