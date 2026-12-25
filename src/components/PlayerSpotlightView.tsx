"use client";

import React, { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertOctagon,
  Flame,
  MapPin,
  Radio,
  ShieldAlert,
  Skull,
  Swords,
  Trees,
  Trophy,
  User,
  Users,
} from "lucide-react";
import { ChampionIcon } from "@/components/ChampionIcon";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { computeRoleCarryScore } from "@/lib/carryScore";
import { queueLabel } from "@/lib/queues";
import { KillStealEvent, LaneRole, LeaderboardDataset } from "@/lib/types";

const ROLE_LABELS: Record<LaneRole, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "ADC",
  UTILITY: "Support",
};

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function pct(val: number, digits = 1): string {
  return `${(val * 100).toFixed(digits)}%`;
}

export function PlayerSpotlightView({
  data,
  playerId,
  onSelectPlayer,
}: {
  data: LeaderboardDataset;
  playerId: string | null;
  onSelectPlayer: (riotId: string) => void;
}) {
  const player = useMemo(
    () => data.players.find((p) => p.riotId === playerId) ?? data.players[0],
    [data.players, playerId]
  );

  // Who `player` steals from the most (invert victims' stolenByBreakdown)
  const stoleFromList = useMemo(() => {
    if (!player) return [];
    const list: Array<{ victim: string; count: number }> = [];
    for (const victim of data.players) {
      if (victim.riotId === player.riotId) continue;
      const count = victim.stolenByBreakdown[player.riotId] ?? 0;
      if (count > 0) {
        list.push({ victim: victim.riotId, count });
      }
    }
    return list.sort((a, b) => b.count - a.count);
  }, [data.players, player]);

  // Who steals from `player` the most
  const stolenByList = useMemo(() => {
    if (!player) return [];
    return Object.entries(player.stolenByBreakdown)
      .filter(([, count]) => count > 0)
      .map(([thief, count]) => ({ thief, count }))
      .sort((a, b) => b.count - a.count);
  }, [player]);

  // Duo synergy with every other player
  const myDuos = useMemo(() => {
    if (!player) return [];
    return data.duos
      .filter(
        (d) =>
          d.gamesTogether > 0 &&
          (d.playerA === player.riotId || d.playerB === player.riotId)
      )
      .map((d) => {
        const isA = d.playerA === player.riotId;
        return {
          partner: isA ? d.playerB : d.playerA,
          gamesTogether: d.gamesTogether,
          winsTogether: d.winsTogether,
          winRate: d.winRate,
          iStole: isA ? d.ksByAFromB : d.ksByBFromA,
          theyStole: isA ? d.ksByBFromA : d.ksByAFromB,
        };
      })
      .sort((a, b) => b.gamesTogether - a.gamesTogether || b.winRate - a.winRate);
  }, [data.duos, player]);

  const mySteals = useMemo(() => {
    if (!player) return [];
    return data.recentSteals.filter(
      (ev) => ev.killer === player.riotId || ev.victimFrom === player.riotId
    );
  }, [data.recentSteals, player]);

  const top5KsChamps = useMemo(() => {
    if (!player) return [];
    const allSteals: KillStealEvent[] =
      data.sharedMatches.length > 0
        ? data.sharedMatches.flatMap((m) => m.steals)
        : data.recentSteals;

    const map = new Map<string, { count: number; shareSum: number }>();
    for (const ev of allSteals) {
      if (ev.killer !== player.riotId) continue;
      const entry = map.get(ev.killerChampion) ?? { count: 0, shareSum: 0 };
      entry.count += 1;
      entry.shareSum += ev.killerDamageShare;
      map.set(ev.killerChampion, entry);
    }

    return Array.from(map.entries())
      .map(([champion, v]) => ({
        champion,
        count: v.count,
        avgShare: v.shareSum / v.count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [data.recentSteals, data.sharedMatches, player]);

  const playerHours = useMemo(() => {
    if (!player) return 0;
    if (player.hoursPlayed !== undefined) return player.hoursPlayed;
    const sec = data.sharedMatches
      .filter((m) => m.players.some((mp) => mp.riotId === player.riotId))
      .reduce((s, m) => s + m.gameDuration, 0);
    return +(sec / 3600).toFixed(1);
  }, [data.sharedMatches, player]);

  const myIntGames = useMemo(() => {
    if (!player) return [];
    const list: Array<{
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
    }> = [];
    for (const m of data.sharedMatches) {
      for (const mp of m.players) {
        if (mp.riotId !== player.riotId) continue;
        const kdaVal = (mp.kills + mp.assists) / Math.max(1, mp.deaths);
        const isInt =
          mp.isInt ??
          ((mp.deaths >= 7 && kdaVal < 1.35) ||
            (mp.deaths >= 5 && kdaVal < 0.85) ||
            (mp.damageShare < 0.1 && mp.deaths >= 5 && kdaVal < 1.5));
        if (isInt) {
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
        }
      }
    }
    return list.sort((a, b) => b.deaths - a.deaths);
  }, [data.sharedMatches, player]);

  if (!player) {
    return (
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-8 text-center text-sm text-slate-400">
        No players in roster.
      </div>
    );
  }

  const name = shortName(player.riotId);
  const winRate = player.gamesPlayedTogether > 0 ? player.winsTogether / player.gamesPlayedTogether : 0;
  const kda = (
    (player.totalKills + player.totalAssists) /
    Math.max(1, player.totalDeaths)
  ).toFixed(2);

  const chartData = stoleFromList.map((item) => ({
    name: shortName(item.victim),
    stolen: item.count,
  }));

  return (
    <div className="space-y-6">
      {/* Player Header & Quick Picker */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-hextech-gold/40 bg-hextech-card p-5 shadow-lg sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-hextech-gold/40 bg-hextech-bg text-hextech-gold">
            <User className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-hextech-goldLight">{player.riotId}</h2>
            <p className="text-xs text-slate-400">
              {player.gamesPlayedTogether} shared games ({player.winsTogether}W-
              {player.gamesPlayedTogether - player.winsTogether}L &bull; {pct(winRate, 0)} WR)
              &bull; <span className="text-hextech-gold">{playerHours} hrs</span> &bull;{" "}
              {player.totalKills}/{player.totalDeaths}/{player.totalAssists} ({kda} KDA)
            </p>
            {(player.rankedSolo || player.rankedFlex) && (
              <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                {player.rankedSolo && (
                  <span className="rounded-full border border-hextech-gold/40 bg-hextech-gold/10 px-2.5 py-0.5 text-hextech-goldLight">
                    Solo/Duo: {player.rankedSolo.tier} {player.rankedSolo.rank} (
                    {player.rankedSolo.lp} LP)
                  </span>
                )}
                {player.rankedFlex && (
                  <span className="rounded-full border border-hextech-blue/40 bg-hextech-blue/10 px-2.5 py-0.5 text-hextech-blue">
                    Flex: {player.rankedFlex.tier} {player.rankedFlex.rank} (
                    {player.rankedFlex.lp} LP)
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <select
          value={player.riotId}
          onChange={(e) => onSelectPlayer(e.target.value)}
          className="rounded-lg border border-hextech-border bg-hextech-bg px-3 py-2 text-sm text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
        >
          {data.players.map((p) => (
            <option key={p.riotId} value={p.riotId}>
              {p.riotId}
            </option>
          ))}
        </select>
      </div>

      {/* Core KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Kills Stolen</span>
            <Skull className="h-4 w-4 text-hextech-red" />
          </div>
          <div className="mt-2 text-2xl font-bold text-hextech-red">{player.killSteals}</div>
          <div className="mt-0.5 text-xs text-slate-400">
            {pct(player.ksRate)} of kills &bull; {pct(player.ksTakedownRate)} of K+A
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Kills Stolen From {name}</span>
            <ShieldAlert className="h-4 w-4 text-hextech-blue" />
          </div>
          <div className="mt-2 text-2xl font-bold text-hextech-blue">
            {player.killsStolenFromMe}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {stolenByList[0]
              ? `Most robbed by ${shortName(stolenByList[0].thief)} (${stolenByList[0].count})`
              : "Nobody robbed them yet"}
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Favorite Target</span>
            <Swords className="h-4 w-4 text-hextech-gold" />
          </div>
          <div className="mt-2 truncate text-2xl font-bold text-hextech-goldLight">
            {stoleFromList[0] ? shortName(stoleFromList[0].victim) : "—"}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {stoleFromList[0]
              ? `${stoleFromList[0].count} kills stolen from them`
              : "No steals recorded"}
          </div>
        </div>

        <div className="rounded-xl border border-hextech-border bg-hextech-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Carry &amp; Vision</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-hextech-goldLight">
            {pct(player.avgDamageShare)} dmg
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {pct(player.avgGoldShare)} gold &bull; {player.avgVisionPerMin.toFixed(2)} vis/min
          </div>
        </div>
      </div>

      {/* Who They Steal From Most (Chart + Table) & Who Steals From Them */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <h3 className="mb-1 flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
            <span>Who {name} Steals From Most</span>
            <ChartInfoBadge
              formula="Counts kills stolen by this player broken down by which teammate dealt the most damage to that enemy."
              scope="Shared group games only (2+ Leaguerboard friends on the same team)."
            />
          </h3>
          <p className="mb-4 text-xs text-slate-400">
            Breakdown of all {player.killSteals} kills {name} stole from friends.
          </p>

          {chartData.length === 0 ? (
            <p className="text-sm text-slate-400">{name} hasn&apos;t stolen any kills yet.</p>
          ) : (
            <>
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2D45" />
                    <XAxis
                      dataKey="name"
                      stroke="#94A3B8"
                      interval={0}
                      tick={{ fill: "#CBD5E1", fontSize: 11 }}
                      angle={-30}
                      textAnchor="end"
                      height={68}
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
                    />
                    <Bar dataKey="stolen" name="Kills Stolen" fill="#E84057" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-hextech-border/70 pt-3">
                {stoleFromList.map((item) => (
                  <div
                    key={item.victim}
                    className="flex items-center justify-between rounded-md bg-hextech-bg/60 px-3 py-1.5 text-xs"
                  >
                    <span className="font-medium text-hextech-goldLight">
                      {shortName(item.victim)}
                    </span>
                    <span className="font-mono text-hextech-red">
                      {item.count} stolen (
                      {pct(item.count / Math.max(1, player.killSteals), 0)})
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="space-y-6">
          {/* Who Steals From Player Most */}
          <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
            <h3 className="mb-1 text-base font-semibold text-hextech-goldLight">
              Who Steals From {name} Most
            </h3>
            <p className="mb-3 text-xs text-slate-400">
              {player.killsStolenFromMe} total kills stolen from {name}.
            </p>
            {stolenByList.length === 0 ? (
              <p className="text-sm text-slate-400">No friends have stolen kills from {name}.</p>
            ) : (
              <div className="space-y-1.5">
                {stolenByList.map((item) => (
                  <div
                    key={item.thief}
                    className="flex items-center justify-between rounded-md bg-hextech-bg/60 px-3 py-1.5 text-xs"
                  >
                    <span className="font-medium text-hextech-goldLight">
                      {shortName(item.thief)}
                    </span>
                    <span className="font-mono text-hextech-blue">{item.count} stolen</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Per-Queue Steals */}
          <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
            <h3 className="mb-3 text-base font-semibold text-hextech-goldLight">
              {name}&apos;s Steals by Queue
            </h3>
            {Object.keys(player.stealsByQueue).length === 0 ? (
              <p className="text-sm text-slate-400">No steals recorded.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {Object.entries(player.stealsByQueue)
                  .sort((a, b) => b[1] - a[1])
                  .map(([qId, count]) => (
                    <span
                      key={qId}
                      className="rounded-full border border-hextech-border bg-hextech-bg px-3 py-1 text-xs text-slate-200"
                    >
                      {queueLabel(Number(qId))}:{" "}
                      <span className="font-semibold text-hextech-gold">{count}</span>
                    </span>
                  ))}
              </div>
            )}
          </div>

          {/* Top 5 KS Champions */}
          <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
            <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
              <Trophy className="h-4 w-4 text-hextech-gold" />
              Top 5 Champs With Most KS ({name})
            </h3>
            {top5KsChamps.length === 0 ? (
              <p className="text-sm text-slate-400">No champion steals recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {top5KsChamps.map((c, idx) => (
                  <div
                    key={c.champion}
                    className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-4 font-mono text-slate-400">#{idx + 1}</span>
                      <ChampionIcon championName={c.champion} size={26} />
                      <span className="font-medium text-hextech-goldLight">{c.champion}</span>
                    </div>
                    <div className="font-mono">
                      <span className="font-bold text-hextech-red">{c.count} KS</span>{" "}
                      <span className="text-slate-400">
                        (avg {(c.avgShare * 100).toFixed(1)}% dmg)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pings, Ints & Gray Screen, Lane Performance, and Minion/Camp Tax */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Ping Usage */}
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
              <Radio className="h-4 w-4 text-hextech-blue" />
              {name}&apos;s Ping Usage
            </h3>
            {player.pings && (
              <span className="font-mono text-xs font-bold text-hextech-gold">
                {player.pings.totalPings} total ({player.pings.pingsPerGame.toFixed(1)}/G)
              </span>
            )}
          </div>
          {!player.pings || player.pings.totalPings === 0 ? (
            <p className="text-xs text-slate-400">
              No ping data in current cache—click Sync Live Data to populate.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {[
                { label: "? Missing", val: player.pings.enemyMissing, color: "text-amber-300" },
                { label: "On My Way", val: player.pings.onMyWay, color: "text-hextech-blue" },
                { label: "Danger", val: player.pings.danger, color: "text-hextech-red" },
                { label: "Get Back", val: player.pings.getBack, color: "text-slate-200" },
                { label: "Assist Me", val: player.pings.assistMe, color: "text-sky-300" },
                { label: "All-In", val: player.pings.allIn, color: "text-purple-300" },
                { label: "Push", val: player.pings.push, color: "text-slate-200" },
                { label: "Vision", val: player.pings.vision, color: "text-emerald-300" },
              ].map((item) => (
                <div key={item.label} className="rounded-lg bg-white/5 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">{item.label}</div>
                  <div className={`font-mono text-sm font-bold ${item.color}`}>{item.val}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Minion & Jungle Tax */}
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
            <Trees className="h-4 w-4 text-emerald-400" />
            {name}&apos;s Minion &amp; Camp Tax
          </h3>
          {!player.tax ? (
            <p className="text-xs text-slate-400">
              No CS tax data in current cache—click Sync Live Data to populate.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              <div className="rounded-lg bg-white/5 p-3">
                <div className="flex items-center justify-between font-medium text-hextech-goldLight">
                  <span>Jungle CS as Laner ({player.tax.lanerJungleCamps.gamesInRole}G)</span>
                  <span className="font-mono text-hextech-gold">
                    {player.tax.lanerJungleCamps.gamesInRole > 0
                      ? (
                        player.tax.lanerJungleCamps.total /
                        player.tax.lanerJungleCamps.gamesInRole
                      ).toFixed(1)
                      : "0.0"}{" "}
                    CS/G
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  Avg/G &bull; 0-5m:{" "}
                  {(
                    player.tax.lanerJungleCamps.at5m /
                    Math.max(1, player.tax.lanerJungleCamps.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 5-10m:{" "}
                  {(
                    player.tax.lanerJungleCamps.at10m /
                    Math.max(1, player.tax.lanerJungleCamps.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 10-15m:{" "}
                  {(
                    player.tax.lanerJungleCamps.at15m /
                    Math.max(1, player.tax.lanerJungleCamps.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 15-25m:{" "}
                  {(
                    (player.tax.lanerJungleCamps.at25m ??
                      player.tax.lanerJungleCamps.after15m) /
                    Math.max(1, player.tax.lanerJungleCamps.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 25m+:{" "}
                  {(
                    (player.tax.lanerJungleCamps.after25m ?? 0) /
                    Math.max(1, player.tax.lanerJungleCamps.gamesInRole)
                  ).toFixed(1)}
                </div>
              </div>
              <div className="rounded-lg bg-white/5 p-3">
                <div className="flex items-center justify-between font-medium text-hextech-goldLight">
                  <span>Lane CS as Jungler ({player.tax.junglerLaneMinions.gamesInRole}G)</span>
                  <span className="font-mono text-hextech-gold">
                    {player.tax.junglerLaneMinions.gamesInRole > 0
                      ? (
                        player.tax.junglerLaneMinions.total /
                        player.tax.junglerLaneMinions.gamesInRole
                      ).toFixed(1)
                      : "0.0"}{" "}
                    CS/G
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  Avg/G &bull; 0-5m:{" "}
                  {(
                    player.tax.junglerLaneMinions.at5m /
                    Math.max(1, player.tax.junglerLaneMinions.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 5-10m:{" "}
                  {(
                    player.tax.junglerLaneMinions.at10m /
                    Math.max(1, player.tax.junglerLaneMinions.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 10-15m:{" "}
                  {(
                    player.tax.junglerLaneMinions.at15m /
                    Math.max(1, player.tax.junglerLaneMinions.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 15-25m:{" "}
                  {(
                    (player.tax.junglerLaneMinions.at25m ??
                      player.tax.junglerLaneMinions.after15m) /
                    Math.max(1, player.tax.junglerLaneMinions.gamesInRole)
                  ).toFixed(1)}{" "}
                  &bull; 25m+:{" "}
                  {(
                    (player.tax.junglerLaneMinions.after25m ?? 0) /
                    Math.max(1, player.tax.junglerLaneMinions.gamesInRole)
                  ).toFixed(1)}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Lane Performance & Int Games */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Per-Lane Carry & Int */}
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
            <MapPin className="h-4 w-4 text-hextech-gold" />
            {name}&apos;s Performance by Lane
          </h3>
          {!player.roleStats || Object.keys(player.roleStats).length === 0 ? (
            <p className="text-xs text-slate-400">
              No per-lane stats yet—click Sync Live Data to populate.
            </p>
          ) : (
            <div className="space-y-2">
              {(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as LaneRole[]).map((role) => {
                const rs = player.roleStats?.[role];
                if (!rs || rs.games === 0) return null;
                return (
                  <div
                    key={role}
                    className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-hextech-goldLight">
                        {ROLE_LABELS[role]}
                      </span>{" "}
                      <span className="text-slate-400">
                        ({rs.games}G, {Math.round((rs.wins / rs.games) * 100)}% WR)
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span className="font-bold text-hextech-blue">
                        Carry: {computeRoleCarryScore(role, rs).toFixed(1)}
                      </span>
                      <span className={rs.intGames > 0 ? "text-hextech-red" : "text-slate-400"}>
                        {rs.intGames} int ({Math.round((rs.intGames / Math.max(1, rs.games)) * 100)}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Int Games & Gray Screen */}
        <div className="rounded-xl border border-hextech-red/30 bg-hextech-card p-5 shadow-lg">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
              <AlertOctagon className="h-4 w-4 text-hextech-red" />
              {name}&apos;s Int Games ({myIntGames.length}/
              {player.gamesPlayedTogether}G &bull;{" "}
              {player.gamesPlayedTogether > 0
                ? Math.round((myIntGames.length / player.gamesPlayedTogether) * 100)
                : 0}
              %)
            </h3>
            <span className="font-mono text-xs text-slate-400">
              {player.timeDeadMinutes} min gray screen
            </span>
          </div>
          {myIntGames.length === 0 ? (
            <p className="text-xs text-slate-400">No disaster/int games in the current filter.</p>
          ) : (
            <div className="space-y-2">
              {myIntGames.slice(0, 5).map((g, idx) => (
                <div
                  key={`${g.matchId}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-hextech-red/20 bg-white/5 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <ChampionIcon championName={g.championName} size={24} />
                    <div>
                      <span className="font-medium text-hextech-goldLight">{g.championName}</span>{" "}
                      <span className="text-slate-400">&bull; {queueLabel(g.queueId)}</span>
                    </div>
                  </div>
                  <div className="font-mono">
                    <span className="font-bold text-hextech-red">
                      {g.kills}/{g.deaths}/{g.assists}
                    </span>{" "}
                    <span className="text-slate-400">({pct(g.damageShare, 0)} dmg)</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Duo Synergy Centered on Player */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-5 w-5 text-hextech-gold" />
          <h3 className="text-base font-semibold text-hextech-goldLight">
            {name}&apos;s Duo Record &amp; KS Rivalry
          </h3>
        </div>
        {myDuos.length === 0 ? (
          <p className="text-sm text-slate-400">No shared duo games found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hextech-border text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-4">Teammate</th>
                  <th className="py-2.5 pr-4">Games Together</th>
                  <th className="py-2.5 pr-4">Winrate</th>
                  <th className="py-2.5 pr-4">{name} Stole</th>
                  <th className="py-2.5 pl-4">They Stole</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hextech-border/60">
                {myDuos.map((d) => (
                  <tr key={d.partner} className="hover:bg-hextech-bg/60">
                    <td className="py-2.5 pr-4 font-medium text-hextech-goldLight">
                      {shortName(d.partner)}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">
                      {d.gamesTogether} ({d.winsTogether}W-{d.gamesTogether - d.winsTogether}L)
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-200">
                      {pct(d.winRate, 0)}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-hextech-red">{d.iStole}</td>
                    <td className="py-2.5 pl-4 font-mono text-hextech-blue">{d.theyStole}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Steals Involving Player */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <h3 className="mb-3 text-base font-semibold text-hextech-goldLight">
          Recent Kill Steals Involving {name}
        </h3>
        {mySteals.length === 0 ? (
          <p className="text-sm text-slate-400">No recent kill steals involving {name}.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {mySteals.slice(0, 10).map((ev, idx) => (
              <div
                key={`${ev.matchId}-${ev.timestampMs}-${idx}`}
                className="flex items-center justify-between rounded-lg border border-hextech-border/80 bg-hextech-bg/70 px-3.5 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-hextech-red">{shortName(ev.killer)}</span> (
                  {ev.killerChampion}) stole {ev.enemyChampion}
                  {ev.stealAbility && (
                    <span
                      title={ev.stealSpellName}
                      className="mx-1 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-hextech-goldLight"
                    >
                      {ev.stealAbility}
                    </span>
                  )}{" "}
                  from{" "}
                  <span className="font-medium text-hextech-blue">
                    {shortName(ev.victimFrom)}
                  </span>{" "}
                  ({ev.victimFromChampion})
                </div>
                <span className="ml-2 shrink-0 font-mono font-bold text-hextech-gold">
                  {pct(ev.killerDamageShare)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

