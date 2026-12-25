"use client";

import React, { useMemo } from "react";
import { Award } from "lucide-react";
import { computePlayerCarryScores } from "@/lib/carryScore";
import { LeaderboardDataset, PlayerLeaderboardStats } from "@/lib/types";

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

function kdaVal(p: PlayerLeaderboardStats): number {
  return (p.totalKills + p.totalAssists) / Math.max(1, p.totalDeaths);
}

function pct(val: number, digits = 1): string {
  return `${(val * 100).toFixed(digits)}%`;
}

export function StatLeadersSidebar({
  data,
  excludedQueueIds = [],
  onSelectPlayer,
}: {
  data: LeaderboardDataset;
  excludedQueueIds?: number[];
  onSelectPlayer: (riotId: string) => void;
}) {
  const leaders = useMemo(() => {
    const active = data.players.filter((p) => p.gamesPlayedTogether > 0);
    if (active.length === 0) return [];

    const topOf = (
      list: PlayerLeaderboardStats[],
      getter: (p: PlayerLeaderboardStats) => number
    ): PlayerLeaderboardStats | undefined => {
      if (list.length === 0) return undefined;
      return [...list].sort((a, b) => getter(b) - getter(a))[0];
    };

    // Int games count per player from sharedMatches
    const intCounts = new Map<string, number>();
    for (const m of data.sharedMatches) {
      for (const mp of m.players) {
        const kda = (mp.kills + mp.assists) / Math.max(1, mp.deaths);
        const isInt =
          mp.isInt ??
          ((mp.deaths >= 7 && kda < 1.35) ||
            (mp.deaths >= 5 && kda < 0.85) ||
            (mp.damageShare < 0.1 && mp.deaths >= 5 && kda < 1.5));
        if (isInt) {
          intCounts.set(mp.riotId, (intCounts.get(mp.riotId) ?? 0) + 1);
        }
      }
    }

    // Carry Score (role-adjusted average rank across WR, Kills/G, KDA, Dmg, Gold, Vision)
    const carryScores = computePlayerCarryScores(active);
    const carryScoreOf = (p: PlayerLeaderboardStats) => carryScores.get(p.riotId)?.carryScore ?? 0;

    const hoursOf = (p: PlayerLeaderboardStats) => {
      if (p.allHoursByQueue) {
        return Object.entries(p.allHoursByQueue)
          .filter(([q]) => !excludedQueueIds.includes(Number(q)))
          .reduce((s, [, h]) => s + h, 0);
      }
      return p.hoursPlayed ?? 0;
    };

    const items: Array<{ label: string; player?: PlayerLeaderboardStats; value: string; tone?: string }> = [];

    const add = (
      label: string,
      player: PlayerLeaderboardStats | undefined,
      value: string,
      tone = "text-hextech-gold"
    ) => {
      if (player) items.push({ label, player, value, tone });
    };

    const ksPg = topOf(active, (p) => p.ksPerGame);
    add("Most KS / Game", ksPg, `${(ksPg?.ksPerGame ?? 0).toFixed(2)}/G`, "text-hextech-red");

    const ksRate = topOf(
      active.filter((p) => p.totalKills > 0),
      (p) => p.ksRate
    );
    add("Highest KS Rate", ksRate, pct(ksRate?.ksRate ?? 0), "text-amber-300");

    const ksKa = topOf(
      active.filter((p) => p.totalKills + p.totalAssists > 0),
      (p) => p.ksTakedownRate
    );
    add("Highest KS % (K+A)", ksKa, pct(ksKa?.ksTakedownRate ?? 0), "text-purple-300");

    const robbedPg = topOf(active, (p) => p.killsStolenFromMe / p.gamesPlayedTogether);
    add(
      "Most Robbed / Game",
      robbedPg,
      `${robbedPg ? (robbedPg.killsStolenFromMe / robbedPg.gamesPlayedTogether).toFixed(2) : "0"}/G`,
      "text-hextech-blue"
    );

    const games = topOf(active, (p) => p.gamesPlayedTogether);
    add("Most Games Together", games, `${games?.gamesPlayedTogether ?? 0}G`, "text-hextech-goldLight");

    const hrs = topOf(data.players, hoursOf);
    add("Most Hours Played", hrs, `${hoursOf(hrs ?? active[0]).toFixed(1)}h`, "text-hextech-gold");

    const carry = topOf(active, carryScoreOf);
    add(
      "Sorest Back (Carry)",
      carry,
      carry ? carryScoreOf(carry).toFixed(1) : "0",
      "text-hextech-blue"
    );

    const dmg = topOf(active, (p) => p.avgDamageShare);
    add("Highest Dmg Share", dmg, pct(dmg?.avgDamageShare ?? 0), "text-hextech-red");

    const gold = topOf(active, (p) => p.avgGoldShare);
    add("Highest Gold Share", gold, pct(gold?.avgGoldShare ?? 0), "text-hextech-gold");

    const vis = topOf(active, (p) => p.avgVisionPerMin);
    add("Best Vision / Min", vis, `${(vis?.avgVisionPerMin ?? 0).toFixed(2)}`, "text-emerald-300");

    const kdaP = topOf(active, kdaVal);
    add("Highest KDA", kdaP, kdaP ? kdaVal(kdaP).toFixed(2) : "0", "text-amber-300");

    const inter = topOf(active, (p) => (intCounts.get(p.riotId) ?? 0) / p.gamesPlayedTogether);
    if (inter && (intCounts.get(inter.riotId) ?? 0) > 0) {
      const rate = (intCounts.get(inter.riotId) ?? 0) / inter.gamesPlayedTogether;
      add("Biggest Inter (%)", inter, pct(rate, 0), "text-hextech-red");
    }

    const deadPg = topOf(active, (p) => p.timeDeadMinutes / p.gamesPlayedTogether);
    add(
      "Gray Screen / Game",
      deadPg,
      `${deadPg ? (deadPg.timeDeadMinutes / deadPg.gamesPlayedTogether).toFixed(1) : "0"}m/G`,
      "text-slate-300"
    );

    const missingPg = topOf(active, (p) => (p.pings?.enemyMissing ?? 0) / p.gamesPlayedTogether);
    if (missingPg && (missingPg.pings?.enemyMissing ?? 0) > 0) {
      add(
        '"?" Pings / Game',
        missingPg,
        `${((missingPg.pings?.enemyMissing ?? 0) / missingPg.gamesPlayedTogether).toFixed(1)}/G`,
        "text-amber-300"
      );
    }

    const pingsPg = topOf(active, (p) => p.pings?.pingsPerGame ?? 0);
    if (pingsPg && (pingsPg.pings?.pingsPerGame ?? 0) > 0) {
      add(
        "Most Pings / Game",
        pingsPg,
        `${(pingsPg.pings?.pingsPerGame ?? 0).toFixed(1)}/G`,
        "text-hextech-blue"
      );
    }

    const jgTax = topOf(
      active.filter((p) => (p.tax?.lanerJungleCamps.gamesInRole ?? 0) > 0),
      (p) =>
        (p.tax?.lanerJungleCamps.total ?? 0) /
        Math.max(1, p.tax?.lanerJungleCamps.gamesInRole ?? 1)
    );
    if (jgTax && (jgTax.tax?.lanerJungleCamps.total ?? 0) > 0) {
      const avg =
        jgTax.tax!.lanerJungleCamps.total /
        Math.max(1, jgTax.tax!.lanerJungleCamps.gamesInRole);
      add("Jungle Camp Thief", jgTax, `${avg.toFixed(1)} CS/G`, "text-emerald-300");
    }

    const allyJgTax = topOf(
      active.filter((p) => (p.tax?.lanerJungleCamps.gamesInRole ?? 0) > 0),
      (p) =>
        (p.tax?.lanerJungleCamps.alliedJungle ?? 0) /
        Math.max(1, p.tax?.lanerJungleCamps.gamesInRole ?? 1)
    );
    if (allyJgTax && (allyJgTax.tax?.lanerJungleCamps.alliedJungle ?? 0) > 0) {
      const avg =
        (allyJgTax.tax!.lanerJungleCamps.alliedJungle ?? 0) /
        Math.max(1, allyJgTax.tax!.lanerJungleCamps.gamesInRole);
      add("Ally JG Thief", allyJgTax, `${avg.toFixed(1)} CS/G`, "text-emerald-300");
    }

    const enemyJgTax = topOf(
      active.filter((p) => (p.tax?.lanerJungleCamps.gamesInRole ?? 0) > 0),
      (p) =>
        (p.tax?.lanerJungleCamps.enemyJungle ?? 0) /
        Math.max(1, p.tax?.lanerJungleCamps.gamesInRole ?? 1)
    );
    if (enemyJgTax && (enemyJgTax.tax?.lanerJungleCamps.enemyJungle ?? 0) > 0) {
      const avg =
        (enemyJgTax.tax!.lanerJungleCamps.enemyJungle ?? 0) /
        Math.max(1, enemyJgTax.tax!.lanerJungleCamps.gamesInRole);
      add("Enemy JG Invader", enemyJgTax, `${avg.toFixed(1)} CS/G`, "text-hextech-red");
    }

    const aggro = topOf(
      active,
      (p) =>
        ((p.aggressivity?.diveKills ?? 0) + (p.aggressivity?.turretDeaths ?? 0)) /
        p.gamesPlayedTogether
    );
    if (aggro && (aggro.aggressivity?.diveKills ?? 0) + (aggro.aggressivity?.turretDeaths ?? 0) > 0) {
      const rate =
        ((aggro.aggressivity?.diveKills ?? 0) + (aggro.aggressivity?.turretDeaths ?? 0)) /
        aggro.gamesPlayedTogether;
      add("Most Aggressive / G", aggro, `${rate.toFixed(2)}/G`, "text-amber-300");
    }

    const laneTax = topOf(
      active.filter((p) => (p.tax?.junglerLaneMinions.gamesInRole ?? 0) > 0),
      (p) =>
        (p.tax?.junglerLaneMinions.total ?? 0) /
        Math.max(1, p.tax?.junglerLaneMinions.gamesInRole ?? 1)
    );
    if (laneTax && (laneTax.tax?.junglerLaneMinions.total ?? 0) > 0) {
      const avg =
        laneTax.tax!.junglerLaneMinions.total /
        Math.max(1, laneTax.tax!.junglerLaneMinions.gamesInRole);
      add("Jungle Lane Taxer", laneTax, `${avg.toFixed(1)} CS/G`, "text-purple-300");
    }

    // Best Jungler Gank Success Rate (0-14m)
    const junglersWithAttempts = active.filter((p) => {
      const jg = p.jungleGanks;
      if (!jg || jg.jungleGames === 0) return false;
      const tot =
        jg.TOP.success +
        jg.TOP.deaths +
        jg.MIDDLE.success +
        jg.MIDDLE.deaths +
        jg.BOTTOM.success +
        jg.BOTTOM.deaths;
      return tot > 0;
    });
    const gankRateOf = (p: PlayerLeaderboardStats) => {
      const jg = p.jungleGanks!;
      const succ = jg.TOP.success + jg.MIDDLE.success + jg.BOTTOM.success;
      const d = jg.TOP.deaths + jg.MIDDLE.deaths + jg.BOTTOM.deaths;
      return succ / Math.max(1, succ + d);
    };
    const bestGanker = topOf(junglersWithAttempts, gankRateOf);
    if (bestGanker) {
      add("Best JGL Gank %", bestGanker, pct(gankRateOf(bestGanker), 0), "text-emerald-300");
    }

    // Most Ganked Laner / Game (0-14m)
    const laners = active.filter((p) => (p.vulnerability?.lanerGames ?? 0) > 0);
    const mostGanked = topOf(
      laners,
      (p) => (p.vulnerability?.gankedDeaths0to14 ?? 0) / Math.max(1, p.vulnerability?.lanerGames ?? 1)
    );
    if (mostGanked && (mostGanked.vulnerability?.gankedDeaths0to14 ?? 0) > 0) {
      const rate =
        mostGanked.vulnerability!.gankedDeaths0to14 /
        Math.max(1, mostGanked.vulnerability!.lanerGames);
      add("Most Ganked / Game", mostGanked, `${rate.toFixed(2)}/G`, "text-hextech-red");
    }

    // Most Caught (2+ Enemies) / Game
    const mostCaught = topOf(
      laners,
      (p) => (p.vulnerability?.multiEnemyDeaths ?? 0) / Math.max(1, p.vulnerability?.lanerGames ?? 1)
    );
    if (mostCaught && (mostCaught.vulnerability?.multiEnemyDeaths ?? 0) > 0) {
      const rate =
        mostCaught.vulnerability!.multiEnemyDeaths /
        Math.max(1, mostCaught.vulnerability!.lanerGames);
      add("Most Caught / Game", mostCaught, `${rate.toFixed(2)}/G`, "text-hextech-blue");
    }

    // Most 1v1 Solo Kills / Game
    const soloKiller = topOf(
      active,
      (p) => (p.soloKillsData?.total ?? p.soloKills) / p.gamesPlayedTogether
    );
    if (soloKiller && (soloKiller.soloKillsData?.total ?? soloKiller.soloKills) > 0) {
      const rate =
        (soloKiller.soloKillsData?.total ?? soloKiller.soloKills) /
        soloKiller.gamesPlayedTogether;
      add("Solo Kills / Game", soloKiller, `${rate.toFixed(2)}/G`, "text-emerald-300");
    }

    // Most 1v1 Solo Deaths / Game
    const soloVictim = topOf(
      active,
      (p) => (p.soloDeaths?.total ?? 0) / p.gamesPlayedTogether
    );
    if (soloVictim && (soloVictim.soloDeaths?.total ?? 0) > 0) {
      const rate = (soloVictim.soloDeaths?.total ?? 0) / soloVictim.gamesPlayedTogether;
      add("Solo Deaths / Game", soloVictim, `${rate.toFixed(2)}/G`, "text-hextech-red");
    }

    // Best JGL vs JGL Solo Killer / Game
    const jglDiffKing = topOf(
      active.filter((p) => (p.jungleGanks?.jungleGames ?? 0) > 0),
      (p) =>
        (p.soloKillsData?.junglerVsJungler ?? 0) /
        Math.max(1, p.jungleGanks?.jungleGames ?? 1)
    );
    if (jglDiffKing && (jglDiffKing.soloKillsData?.junglerVsJungler ?? 0) > 0) {
      const rate =
        jglDiffKing.soloKillsData!.junglerVsJungler /
        Math.max(1, jglDiffKing.jungleGanks!.jungleGames);
      add("JGL vs JGL Kills/G", jglDiffKing, `${rate.toFixed(2)}/G`, "text-purple-300");
    }

    return items;
  }, [data.players, data.sharedMatches, excludedQueueIds]);

  return (
    <aside className="w-full shrink-0 lg:w-64 xl:w-72">
      <div className="space-y-3 rounded-xl border border-hextech-border bg-hextech-card p-4 shadow-lg lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <Award className="h-4 w-4 text-hextech-gold" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-hextech-goldLight">
            #1 Stat Leaders
          </h2>
        </div>

        {leaders.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">No stat leaders yet.</p>
        ) : (
          <div className="space-y-1.5">
            {leaders.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => item.player && onSelectPlayer(item.player.riotId)}
                className="flex w-full items-center justify-between rounded-lg border border-white/5 bg-white/5 px-2.5 py-1.5 text-left text-xs transition hover:border-hextech-gold/40 hover:bg-white/10"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate text-[10px] text-slate-400">{item.label}</div>
                  <div className="truncate font-semibold text-hextech-goldLight">
                    {item.player ? shortName(item.player.riotId) : "—"}
                  </div>
                </div>
                <span className={`shrink-0 font-mono text-xs font-bold ${item.tone}`}>
                  {item.value}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
