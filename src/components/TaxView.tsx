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
import { ArrowUpDown, ChevronDown, ChevronUp, Trees, Wheat } from "lucide-react";
import { ChampionIcon } from "@/components/ChampionIcon";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { displayChampionName } from "@/lib/champions";
import {
  LaneJungleTaxStats,
  LeaderboardDataset,
  PlayerLeaderboardStats,
  TaxBucketStats,
  TaxGameEntry,
} from "@/lib/types";

const EMPTY_BUCKET: TaxBucketStats = {
  at5m: 0,
  at10m: 0,
  at15m: 0,
  at25m: 0,
  after25m: 0,
  after15m: 0,
  total: 0,
  gamesInRole: 0,
  alliedJungle: 0,
  enemyJungle: 0,
};

function bucketVal(b: TaxBucketStats, key: BucketSortKey, perGame = false): number {
  const raw =
    key === "at25m"
      ? b.at25m ?? b.after15m
      : key === "after25m"
      ? b.after25m ?? 0
      : key === "alliedJungle"
      ? b.alliedJungle ?? 0
      : key === "enemyJungle"
      ? b.enemyJungle ?? 0
      : b[key] ?? 0;
  if (!perGame || key === "gamesInRole") return raw;
  return b.gamesInRole > 0 ? +(raw / b.gamesInRole).toFixed(2) : 0;
}

function getTax(p: PlayerLeaderboardStats): LaneJungleTaxStats {
  return (
    p.tax ?? {
      lanerJungleCamps: EMPTY_BUCKET,
      junglerLaneMinions: EMPTY_BUCKET,
    }
  );
}

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

type BucketSortKey =
  | "at5m"
  | "at10m"
  | "at15m"
  | "at25m"
  | "after25m"
  | "alliedJungle"
  | "enemyJungle"
  | "total"
  | "gamesInRole";

export function TaxView({ data }: { data: LeaderboardDataset }) {
  const [viewMode, setViewMode] = useState<"total" | "avg">("avg");
  const [lanerSort, setLanerSort] = useState<BucketSortKey>("total");
  const [lanerDesc, setLanerDesc] = useState(true);
  const [junglerSort, setJunglerSort] = useState<BucketSortKey>("total");
  const [junglerDesc, setJunglerDesc] = useState(true);
  const [expandedLaner, setExpandedLaner] = useState<string | null>(null);
  const [expandedJungler, setExpandedJungler] = useState<string | null>(null);

  const isAvg = viewMode === "avg";

  const lanerRows = useMemo(() => {
    const copy = [...data.players];
    copy.sort((a, b) => {
      const av = bucketVal(getTax(a).lanerJungleCamps, lanerSort, isAvg);
      const bv = bucketVal(getTax(b).lanerJungleCamps, lanerSort, isAvg);
      return lanerDesc ? bv - av : av - bv;
    });
    return copy;
  }, [data.players, lanerSort, lanerDesc, isAvg]);

  const junglerRows = useMemo(() => {
    const copy = [...data.players];
    copy.sort((a, b) => {
      const av = bucketVal(getTax(a).junglerLaneMinions, junglerSort, isAvg);
      const bv = bucketVal(getTax(b).junglerLaneMinions, junglerSort, isAvg);
      return junglerDesc ? bv - av : av - bv;
    });
    return copy;
  }, [data.players, junglerSort, junglerDesc, isAvg]);

  const lanerChartData = useMemo(
    () =>
      [...data.players]
        .sort(
          (a, b) =>
            bucketVal(getTax(b).lanerJungleCamps, "total", isAvg) -
            bucketVal(getTax(a).lanerJungleCamps, "total", isAvg)
        )
        .map((p) => {
          const b = getTax(p).lanerJungleCamps;
          return {
            name: shortName(p.riotId),
            "0-5m": bucketVal(b, "at5m", isAvg),
            "5-10m": bucketVal(b, "at10m", isAvg),
            "10-15m": bucketVal(b, "at15m", isAvg),
            "15-25m": bucketVal(b, "at25m", isAvg),
            "25m+": bucketVal(b, "after25m", isAvg),
          };
        }),
    [data.players, isAvg]
  );

  const junglerChartData = useMemo(
    () =>
      [...data.players]
        .sort(
          (a, b) =>
            bucketVal(getTax(b).junglerLaneMinions, "total", isAvg) -
            bucketVal(getTax(a).junglerLaneMinions, "total", isAvg)
        )
        .map((p) => {
          const b = getTax(p).junglerLaneMinions;
          return {
            name: shortName(p.riotId),
            "0-5m": bucketVal(b, "at5m", isAvg),
            "5-10m": bucketVal(b, "at10m", isAvg),
            "10-15m": bucketVal(b, "at15m", isAvg),
            "15-25m": bucketVal(b, "at25m", isAvg),
            "25m+": bucketVal(b, "after25m", isAvg),
          };
        }),
    [data.players, isAvg]
  );

  const hasTaxData = data.players.some(
    (p) =>
      getTax(p).lanerJungleCamps.gamesInRole > 0 ||
      getTax(p).junglerLaneMinions.gamesInRole > 0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-hextech-border bg-hextech-card p-4 text-xs text-slate-300 sm:flex-row sm:items-center">
        <div>
          Tracks Summoner&apos;s Rift CS snapshots at <strong>0–5m</strong>,{" "}
          <strong>5–10m</strong>, <strong>10–15m</strong>, <strong>15–25m</strong>, and{" "}
          <strong>25m+</strong> using Riot&apos;s timeline{" "}
          <code className="text-hextech-blue">minionsKilled</code> &amp;{" "}
          <code className="text-hextech-blue">jungleMinionsKilled</code> by role.{" "}
          <span className="text-slate-400">
            (Riot&apos;s API does not emit individual minion kill events or Smite-on-minion casts.)
          </span>
        </div>

        <div className="inline-flex shrink-0 rounded-lg border border-white/15 bg-black/30 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("avg")}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              isAvg
                ? "bg-hextech-gold text-hextech-bg"
                : "text-slate-300 hover:text-hextech-goldLight"
            }`}
          >
            Avg / Game
          </button>
          <button
            type="button"
            onClick={() => setViewMode("total")}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              !isAvg
                ? "bg-hextech-gold text-hextech-bg"
                : "text-slate-300 hover:text-hextech-goldLight"
            }`}
          >
            Total CS
          </button>
        </div>
      </div>

      {!hasTaxData && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          No role-based CS tax data in your current cache yet—click{" "}
          <strong>Sync Riot API</strong> &rarr; <strong>Sync Live Riot Data</strong> to compute
          5m / 10m / 15m+ stats from your cached matches.
        </div>
      )}

      {/* Section 1: Laners Taking Jungle Camps */}
      <div className="space-y-5 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Trees className="h-5 w-5 text-emerald-400" />
            Laner Jungle Tax (Jungle CS Taken by Laners)
            <ChartInfoBadge
              formula="Timeline jungleMinionsKilled deltas across 0–5m, 5–10m, 10–15m, 15–25m, and 25m+ while playing a laner role."
              scope="Shared group games only (2+ Leaguerboard friends on the same team)."
            />
          </h2>
          <p className="text-sm text-slate-400">
            Total jungle monsters killed while playing Top, Mid, ADC, or Support, split by time window.
          </p>
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={lanerChartData} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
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
              <YAxis stroke="#94A3B8" tick={{ fill: "#CBD5E1", fontSize: 12 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(9, 20, 40, 0.92)",
                  borderColor: "#C8AA6E",
                  borderRadius: "0.75rem",
                  color: "#F0E6D2",
                }}
              />
              <Legend />
              <Bar dataKey="0-5m" stackId="lanerJg" fill="#E84057" />
              <Bar dataKey="5-10m" stackId="lanerJg" fill="#FBBF24" />
              <Bar dataKey="10-15m" stackId="lanerJg" fill="#0AC8B9" />
              <Bar dataKey="15-25m" stackId="lanerJg" fill="#34D399" />
              <Bar dataKey="25m+" stackId="lanerJg" fill="#60A5FA" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto border-t border-white/10 pt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hextech-border text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3">#</th>
                <th className="py-2.5 pr-3">Player</th>
                <SortableTh
                  label="G"
                  active={lanerSort === "gamesInRole"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "gamesInRole") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("gamesInRole");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="0-5m"
                  active={lanerSort === "at5m"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "at5m") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("at5m");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="5-10m"
                  active={lanerSort === "at10m"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "at10m") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("at10m");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="10-15m"
                  active={lanerSort === "at15m"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "at15m") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("at15m");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="15-25m"
                  active={lanerSort === "at25m"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "at25m") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("at25m");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="25m+"
                  active={lanerSort === "after25m"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "after25m") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("after25m");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="Ally JG"
                  active={lanerSort === "alliedJungle"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "alliedJungle") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("alliedJungle");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="Enemy JG"
                  active={lanerSort === "enemyJungle"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "enemyJungle") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("enemyJungle");
                      setLanerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="Total"
                  active={lanerSort === "total"}
                  desc={lanerDesc}
                  onClick={() => {
                    if (lanerSort === "total") setLanerDesc((d) => !d);
                    else {
                      setLanerSort("total");
                      setLanerDesc(true);
                    }
                  }}
                />
                <th className="py-2.5 pl-3">Avg/G</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {lanerRows.map((p, idx) => {
                const b = getTax(p).lanerJungleCamps;
                const isOpen = expandedLaner === p.riotId;
                return (
                  <React.Fragment key={p.riotId}>
                    <tr
                      onClick={() => setExpandedLaner(isOpen ? null : p.riotId)}
                      className="cursor-pointer transition-colors hover:bg-white/5"
                    >
                      <td className="py-2.5 pr-4 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                        <span className="inline-flex items-center gap-1.5">
                          {shortName(p.riotId)}
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300">{b.gamesInRole}</td>
                      <td className="py-2.5 pr-4 font-mono text-hextech-red">
                        {isAvg ? bucketVal(b, "at5m", true).toFixed(1) : b.at5m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-amber-300">
                        {isAvg ? bucketVal(b, "at10m", true).toFixed(1) : b.at10m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-hextech-blue">
                        {isAvg ? bucketVal(b, "at15m", true).toFixed(1) : b.at15m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-emerald-300">
                        {isAvg ? bucketVal(b, "at25m", true).toFixed(1) : b.at25m ?? b.after15m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-sky-300">
                        {isAvg ? bucketVal(b, "after25m", true).toFixed(1) : b.after25m ?? 0}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-emerald-300">
                        {isAvg ? bucketVal(b, "alliedJungle", true).toFixed(1) : b.alliedJungle ?? 0}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-hextech-red">
                        {isAvg ? bucketVal(b, "enemyJungle", true).toFixed(1) : b.enemyJungle ?? 0}
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-bold text-hextech-gold">
                        {b.total}
                      </td>
                      <td className="py-2.5 pl-4 font-mono text-slate-300">
                        {b.gamesInRole > 0 ? (b.total / b.gamesInRole).toFixed(1) : "—"}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={12} className="bg-black/25 px-3 py-3">
                          <TopTaxGamesList
                            playerName={shortName(p.riotId)}
                            bucket={b}
                            kind="laner"
                          />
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

      {/* Section 2: Junglers Taking Lane Minions */}
      <div className="space-y-5 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Wheat className="h-5 w-5 text-hextech-gold" />
            Jungler Lane Tax (Lane Minions Taken by Junglers)
            <ChartInfoBadge
              formula="Timeline minionsKilled deltas across 0–5m, 5–10m, 10–15m, 15–25m, and 25m+ while queued as Jungle."
              scope="Shared group games only (2+ Leaguerboard friends on the same team)."
            />
          </h2>
          <p className="text-sm text-slate-400">
            Total lane minions killed while queued as Jungle, split into 0–5m, 5–10m, 10–15m, 15–25m, and 25m+.
          </p>
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={junglerChartData} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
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
              <YAxis stroke="#94A3B8" tick={{ fill: "#CBD5E1", fontSize: 12 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(9, 20, 40, 0.92)",
                  borderColor: "#C8AA6E",
                  borderRadius: "0.75rem",
                  color: "#F0E6D2",
                }}
              />
              <Legend />
              <Bar dataKey="0-5m" stackId="jgLane" fill="#E84057" />
              <Bar dataKey="5-10m" stackId="jgLane" fill="#FBBF24" />
              <Bar dataKey="10-15m" stackId="jgLane" fill="#0AC8B9" />
              <Bar dataKey="15-25m" stackId="jgLane" fill="#A78BFA" />
              <Bar dataKey="25m+" stackId="jgLane" fill="#60A5FA" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto border-t border-white/10 pt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hextech-border text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3">#</th>
                <th className="py-2.5 pr-3">Player</th>
                <SortableTh
                  label="G"
                  active={junglerSort === "gamesInRole"}
                  desc={junglerDesc}
                  onClick={() => {
                    if (junglerSort === "gamesInRole") setJunglerDesc((d) => !d);
                    else {
                      setJunglerSort("gamesInRole");
                      setJunglerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="0-5m"
                  active={junglerSort === "at5m"}
                  desc={junglerDesc}
                  onClick={() => {
                    if (junglerSort === "at5m") setJunglerDesc((d) => !d);
                    else {
                      setJunglerSort("at5m");
                      setJunglerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="5-10m"
                  active={junglerSort === "at10m"}
                  desc={junglerDesc}
                  onClick={() => {
                    if (junglerSort === "at10m") setJunglerDesc((d) => !d);
                    else {
                      setJunglerSort("at10m");
                      setJunglerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="10-15m"
                  active={junglerSort === "at15m"}
                  desc={junglerDesc}
                  onClick={() => {
                    if (junglerSort === "at15m") setJunglerDesc((d) => !d);
                    else {
                      setJunglerSort("at15m");
                      setJunglerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="15-25m"
                  active={junglerSort === "at25m"}
                  desc={junglerDesc}
                  onClick={() => {
                    if (junglerSort === "at25m") setJunglerDesc((d) => !d);
                    else {
                      setJunglerSort("at25m");
                      setJunglerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="25m+"
                  active={junglerSort === "after25m"}
                  desc={junglerDesc}
                  onClick={() => {
                    if (junglerSort === "after25m") setJunglerDesc((d) => !d);
                    else {
                      setJunglerSort("after25m");
                      setJunglerDesc(true);
                    }
                  }}
                />
                <SortableTh
                  label="Total"
                  active={junglerSort === "total"}
                  desc={junglerDesc}
                  onClick={() => {
                    if (junglerSort === "total") setJunglerDesc((d) => !d);
                    else {
                      setJunglerSort("total");
                      setJunglerDesc(true);
                    }
                  }}
                />
                <th className="py-2.5 pl-3">Avg/G</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {junglerRows.map((p, idx) => {
                const b = getTax(p).junglerLaneMinions;
                const isOpen = expandedJungler === p.riotId;
                return (
                  <React.Fragment key={p.riotId}>
                    <tr
                      onClick={() => setExpandedJungler(isOpen ? null : p.riotId)}
                      className="cursor-pointer transition-colors hover:bg-white/5"
                    >
                      <td className="py-2.5 pr-4 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                        <span className="inline-flex items-center gap-1.5">
                          {shortName(p.riotId)}
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 text-hextech-gold" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300">{b.gamesInRole}</td>
                      <td className="py-2.5 pr-4 font-mono text-hextech-red">
                        {isAvg ? bucketVal(b, "at5m", true).toFixed(1) : b.at5m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-amber-300">
                        {isAvg ? bucketVal(b, "at10m", true).toFixed(1) : b.at10m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-hextech-blue">
                        {isAvg ? bucketVal(b, "at15m", true).toFixed(1) : b.at15m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-purple-300">
                        {isAvg ? bucketVal(b, "at25m", true).toFixed(1) : b.at25m ?? b.after15m}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-sky-300">
                        {isAvg ? bucketVal(b, "after25m", true).toFixed(1) : b.after25m ?? 0}
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-bold text-hextech-gold">
                        {b.total}
                      </td>
                      <td className="py-2.5 pl-4 font-mono text-slate-300">
                        {b.gamesInRole > 0 ? (b.total / b.gamesInRole).toFixed(1) : "—"}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={10} className="bg-black/25 px-3 py-3">
                          <TopTaxGamesList
                            playerName={shortName(p.riotId)}
                            bucket={b}
                            kind="jungler"
                          />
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

function TopTaxGamesList({
  playerName,
  bucket,
  kind,
}: {
  playerName: string;
  bucket: TaxBucketStats;
  kind: "laner" | "jungler";
}) {
  const games: TaxGameEntry[] = bucket.topGames ?? [];
  const label = kind === "laner" ? "Jungle Tax" : "Lane Tax";
  const unit = kind === "laner" ? "JG CS" : "Lane CS";

  if (games.length === 0) {
    return (
      <div className="text-xs text-slate-400">
        {bucket.total > 0
          ? "Click Sync Live Data once to load top 5 tax games for cached matches."
          : `No ${label.toLowerCase()} games recorded for ${playerName}.`}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-hextech-gold">
        Top {games.length} {label} Games — {playerName}
      </div>
      {games.map((g, gi) => {
        const mins = Math.round(g.gameDuration / 60);
        const dateStr = new Date(g.gameCreation).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        });
        return (
          <div
            key={`${g.matchId}-${gi}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hextech-border/60 bg-white/5 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[11px] text-slate-400">#{gi + 1}</span>
              <ChampionIcon championName={g.championName} size={24} />
              <div>
                <span className="font-semibold text-hextech-goldLight">
                  {displayChampionName(g.championName)}
                </span>
                <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                  {g.role}
                </span>
                <span
                  className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    g.win ? "bg-emerald-500/15 text-emerald-300" : "bg-hextech-red/15 text-hextech-red"
                  }`}
                >
                  {g.win ? "W" : "L"}
                </span>
                <span className="ml-2 text-[11px] text-slate-400">
                  {mins}m · {dateStr}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span className="text-hextech-red">0-5m: {g.at5m}</span>
              <span className="text-amber-300">5-10m: {g.at10m}</span>
              <span className="text-hextech-blue">10-15m: {g.at15m}</span>
              <span className="text-emerald-300">15-25m: {g.at25m}</span>
              <span className="text-sky-300">25m+: {g.after25m}</span>
              {kind === "laner" && (
                <>
                  <span className="text-emerald-300">Ally: {g.alliedJungle ?? 0}</span>
                  <span className="text-hextech-red">Enemy: {g.enemyJungle ?? 0}</span>
                </>
              )}
              <span className="font-bold text-hextech-gold">
                {g.total} {unit}
              </span>
            </div>
          </div>
        );
      })}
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

