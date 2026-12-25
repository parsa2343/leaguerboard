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
import { AlertTriangle, ArrowUpDown, HelpCircle, Navigation, Radio } from "lucide-react";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { LeaderboardDataset, PingStats, PlayerLeaderboardStats } from "@/lib/types";

const EMPTY_PINGS: PingStats = {
  totalPings: 0,
  pingsPerGame: 0,
  enemyMissing: 0,
  danger: 0,
  onMyWay: 0,
  assistMe: 0,
  allIn: 0,
  getBack: 0,
  push: 0,
  vision: 0,
};

function getPings(p: PlayerLeaderboardStats): PingStats {
  return p.pings ?? EMPTY_PINGS;
}

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

type PingSortKey = keyof PingStats | "gamesPlayedTogether";

export function PingsView({ data }: { data: LeaderboardDataset }) {
  const [sortKey, setSortKey] = useState<PingSortKey>("totalPings");
  const [sortDesc, setSortDesc] = useState(true);

  const handleSort = (key: PingSortKey) => {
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
      const av = sortKey === "gamesPlayedTogether" ? a.gamesPlayedTogether : getPings(a)[sortKey];
      const bv = sortKey === "gamesPlayedTogether" ? b.gamesPlayedTogether : getPings(b)[sortKey];
      return sortDesc ? bv - av : av - bv;
    });
    return copy;
  }, [data.players, sortKey, sortDesc]);

  const topMissing = useMemo(
    () =>
      [...data.players].sort((a, b) => getPings(b).enemyMissing - getPings(a).enemyMissing)[0],
    [data.players]
  );

  const topPerGame = useMemo(
    () =>
      [...data.players].sort((a, b) => getPings(b).pingsPerGame - getPings(a).pingsPerGame)[0],
    [data.players]
  );

  const topShotcaller = useMemo(
    () =>
      [...data.players].sort((a, b) => {
        const pa = getPings(a);
        const pb = getPings(b);
        return pb.onMyWay + pb.allIn + pb.push - (pa.onMyWay + pa.allIn + pa.push);
      })[0],
    [data.players]
  );

  const topBackseat = useMemo(
    () =>
      [...data.players].sort((a, b) => {
        const pa = getPings(a);
        const pb = getPings(b);
        return pb.getBack + pb.danger - (pa.getBack + pa.danger);
      })[0],
    [data.players]
  );

  const chartData = useMemo(() => {
    return [...data.players]
      .sort((a, b) => getPings(b).totalPings - getPings(a).totalPings)
      .map((p) => {
        const pings = getPings(p);
        return {
          name: shortName(p.riotId),
          totalPings: pings.totalPings,
          "? Missing": pings.enemyMissing,
          "On My Way": pings.onMyWay,
          "Danger / Retreat": pings.danger + pings.getBack,
          "Assist Me": pings.assistMe,
          "All-In / Push": pings.allIn + pings.push,
          Vision: pings.vision,
        };
      });
  }, [data.players]);

  const hasAnyPings = data.players.some((p) => getPings(p).totalPings > 0);

  return (
    <div className="space-y-6">
      {!hasAnyPings && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          Ping counts aren&apos;t populated in your current cache yet—click{" "}
          <strong>Sync Riot API</strong> &rarr; <strong>Sync Live Riot Data</strong> to compute
          ping totals from your cached matches.
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4 shadow">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Biggest &ldquo;?&rdquo; Pinger</span>
            <HelpCircle className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 truncate text-xl font-bold text-hextech-goldLight">
            {topMissing ? shortName(topMissing.riotId) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {topMissing ? `${getPings(topMissing).enemyMissing} enemy missing pings` : "No data"}
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4 shadow">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Most Pings / Game</span>
            <Radio className="h-4 w-4 text-hextech-blue" />
          </div>
          <div className="mt-2 truncate text-xl font-bold text-hextech-goldLight">
            {topPerGame ? shortName(topPerGame.riotId) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {topPerGame
              ? `${getPings(topPerGame).pingsPerGame.toFixed(1)} pings/game (${getPings(topPerGame).totalPings} total)`
              : "No data"}
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4 shadow">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Top Shotcaller</span>
            <Navigation className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 truncate text-xl font-bold text-hextech-goldLight">
            {topShotcaller ? shortName(topShotcaller.riotId) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {topShotcaller
              ? `${
                  getPings(topShotcaller).onMyWay +
                  getPings(topShotcaller).allIn +
                  getPings(topShotcaller).push
                } OMW / All-In / Push`
              : "No data"}
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4 shadow">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Most Caution / Danger</span>
            <AlertTriangle className="h-4 w-4 text-hextech-red" />
          </div>
          <div className="mt-2 truncate text-xl font-bold text-hextech-goldLight">
            {topBackseat ? shortName(topBackseat.riotId) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {topBackseat
              ? `${getPings(topBackseat).danger + getPings(topBackseat).getBack} Danger / Get Back`
              : "No data"}
          </div>
        </div>
      </div>

      {/* Stacked Bar Graph */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Radio className="h-5 w-5 text-hextech-gold" />
            Ping Usage Breakdown by Player
            <ChartInfoBadge
              formula="Total or per-game Riot ping counts (Enemy Missing, Danger, On My Way, Assist Me, All In, Get Back, Push, Vision)."
              scope="Shared group games only (2+ Leaguerboard friends on the same team)."
            />
          </h2>
          <p className="text-sm text-slate-400">
            Total pings across shared matches, stacked by ping type.
          </p>
        </div>

        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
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
                allowDecimals={false}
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
              <Bar dataKey="? Missing" stackId="pings" fill="#FBBF24" />
              <Bar dataKey="On My Way" stackId="pings" fill="#0AC8B9" />
              <Bar dataKey="Danger / Retreat" stackId="pings" fill="#E84057" />
              <Bar dataKey="Assist Me" stackId="pings" fill="#60A5FA" />
              <Bar dataKey="All-In / Push" stackId="pings" fill="#A78BFA" />
              <Bar dataKey="Vision" stackId="pings" fill="#34D399" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detailed Ping Leaderboard Table */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-hextech-goldLight">Ping Leaderboard</h2>
          <p className="text-sm text-slate-400">
            Click any column header to sort by total or per-ping category.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3">#</th>
                <th className="py-3 pr-4">Player</th>
                <SortableTh
                  label="Games"
                  active={sortKey === "gamesPlayedTogether"}
                  desc={sortDesc}
                  onClick={() => handleSort("gamesPlayedTogether")}
                />
                <SortableTh
                  label="Total"
                  active={sortKey === "totalPings"}
                  desc={sortDesc}
                  onClick={() => handleSort("totalPings")}
                />
                <SortableTh
                  label="/ Game"
                  active={sortKey === "pingsPerGame"}
                  desc={sortDesc}
                  onClick={() => handleSort("pingsPerGame")}
                />
                <SortableTh
                  label="? Missing"
                  active={sortKey === "enemyMissing"}
                  desc={sortDesc}
                  onClick={() => handleSort("enemyMissing")}
                />
                <SortableTh
                  label="On My Way"
                  active={sortKey === "onMyWay"}
                  desc={sortDesc}
                  onClick={() => handleSort("onMyWay")}
                />
                <SortableTh
                  label="Danger"
                  active={sortKey === "danger"}
                  desc={sortDesc}
                  onClick={() => handleSort("danger")}
                />
                <SortableTh
                  label="Get Back"
                  active={sortKey === "getBack"}
                  desc={sortDesc}
                  onClick={() => handleSort("getBack")}
                />
                <SortableTh
                  label="Assist Me"
                  active={sortKey === "assistMe"}
                  desc={sortDesc}
                  onClick={() => handleSort("assistMe")}
                />
                <SortableTh
                  label="All-In"
                  active={sortKey === "allIn"}
                  desc={sortDesc}
                  onClick={() => handleSort("allIn")}
                />
                <SortableTh
                  label="Push"
                  active={sortKey === "push"}
                  desc={sortDesc}
                  onClick={() => handleSort("push")}
                />
                <SortableTh
                  label="Vision"
                  active={sortKey === "vision"}
                  desc={sortDesc}
                  onClick={() => handleSort("vision")}
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border/60">
              {sortedPlayers.map((p, idx) => {
                const pings = getPings(p);
                return (
                  <tr key={p.riotId} className="hover:bg-white/5 transition-colors">
                    <td className="py-3 pr-3 font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-3 pr-4 font-medium text-hextech-goldLight">
                      {shortName(p.riotId)}
                    </td>
                    <td className="py-3 pr-4 text-slate-300">{p.gamesPlayedTogether}</td>
                    <td className="py-3 pr-4 font-mono font-bold text-hextech-gold">
                      {pings.totalPings}
                    </td>
                    <td className="py-3 pr-4 font-mono text-hextech-blue">
                      {pings.pingsPerGame.toFixed(1)}
                    </td>
                    <td className="py-3 pr-4 font-mono font-semibold text-amber-300">
                      {pings.enemyMissing}
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{pings.onMyWay}</td>
                    <td className="py-3 pr-4 font-mono text-hextech-red">{pings.danger}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{pings.getBack}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{pings.assistMe}</td>
                    <td className="py-3 pr-4 font-mono text-purple-300">{pings.allIn}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{pings.push}</td>
                    <td className="py-3 pr-4 font-mono text-emerald-300">{pings.vision}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
    <th className="py-3 pr-4">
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

