"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Compass,
  Eye,
  Flame,
  Search,
  ShieldAlert,
  Target,
  Trees,
  TrendingUp,
  Wheat,
} from "lucide-react";
import { ChampionIcon } from "@/components/ChampionIcon";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { displayChampionName } from "@/lib/champions";
import {
  analyzePlayerPipStats,
  BestChampAnalysis,
  projectRankOverGames,
  rankedToTotalLp,
} from "@/lib/pipStats";
import { LaneRole, LeaderboardDataset, PlayerLeaderboardStats, RankedInfo } from "@/lib/types";

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

interface TierBenchmark {
  label: string;
  lanerCs: number;
  jungleCs: number;
  lanerVis: number;
  jungleVis: number;
  supportVis: number;
  controlWards: number;
}

function getRankBenchmark(ranked?: RankedInfo): TierBenchmark {
  const tier = (ranked?.tier ?? "GOLD").toUpperCase();
  if (["IRON", "BRONZE"].includes(tier)) {
    return {
      label: `${tier} Benchmark`,
      lanerCs: 5.2,
      jungleCs: 4.8,
      lanerVis: 0.7,
      jungleVis: 0.95,
      supportVis: 1.6,
      controlWards: 1.0,
    };
  }
  if (["SILVER", "GOLD"].includes(tier)) {
    return {
      label: `${tier} Benchmark`,
      lanerCs: 6.1,
      jungleCs: 5.4,
      lanerVis: 0.82,
      jungleVis: 1.08,
      supportVis: 1.85,
      controlWards: 1.3,
    };
  }
  if (["PLATINUM", "EMERALD"].includes(tier)) {
    return {
      label: `${tier} Benchmark`,
      lanerCs: 6.9,
      jungleCs: 6.0,
      lanerVis: 0.92,
      jungleVis: 1.2,
      supportVis: 2.1,
      controlWards: 1.6,
    };
  }
  return {
    label: `${tier} Benchmark`,
    lanerCs: 7.5,
    jungleCs: 6.5,
    lanerVis: 1.02,
    jungleVis: 1.32,
    supportVis: 2.35,
    controlWards: 2.0,
  };
}

function getMainRole(p: PlayerLeaderboardStats): LaneRole {
  if (!p.roleStats) return "MIDDLE";
  let best: LaneRole = "MIDDLE";
  let bestGames = -1;
  for (const r of ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as LaneRole[]) {
    const g = p.roleStats[r]?.games ?? 0;
    if (g > bestGames) {
      bestGames = g;
      best = r;
    }
  }
  return best;
}

interface PipItem {
  id: string;
  severity: "critical" | "focus" | "strength";
  category: string;
  title: string;
  metric: string;
  target: string;
  action: string;
}

export function PipView({ data }: { data: LeaderboardDataset }) {
  const players = useMemo(
    () => data.players.filter((p) => p.gamesPlayedTogether > 0),
    [data.players]
  );
  const [selectedId, setSelectedId] = useState<string>(() => players[0]?.riotId ?? "");
  const [simGames, setSimGames] = useState<number>(50);
  const [lpWin, setLpWin] = useState<number>(22);
  const [lpLoss, setLpLoss] = useState<number>(18);
  const [useOneTrick, setUseOneTrick] = useState<boolean>(false);
  const [selectedChampName, setSelectedChampName] = useState<string>("");
  const [selectedHabits, setSelectedHabits] = useState<string[]>([]);
  const [kpiRoleFilter, setKpiRoleFilter] = useState<"AUTO" | LaneRole>("AUTO");
  const [kpiChampFilter, setKpiChampFilter] = useState<string>("ALL");
  const [duoFilter, setDuoFilter] = useState<string>("ALL");
  const [useDuoScenario, setUseDuoScenario] = useState<boolean>(false);
  const [duoScenarioId, setDuoScenarioId] = useState<string>("");

  const player = useMemo(
    () => players.find((p) => p.riotId === selectedId) ?? players[0],
    [players, selectedId]
  );

  const plan = useMemo(() => {
    if (!player) return null;
    const g = Math.max(1, player.gamesPlayedTogether);
    const scopedAll = (player.allMatchHistory ?? []).filter((im) => {
      if (duoFilter === "SOLO") return im.squadTeammates.length === 0;
      if (duoFilter !== "ALL") return im.squadTeammates.includes(duoFilter);
      return true;
    });
    const hasAllHist = scopedAll.length > 0;
    const effGames = hasAllHist ? scopedAll.length : g;

    // Infer main role from all synced games (solo + group) when available
    const roleCountsAll = new Map<LaneRole, number>();
    for (const im of scopedAll) {
      if (im.teamPosition) {
        roleCountsAll.set(im.teamPosition, (roleCountsAll.get(im.teamPosition) ?? 0) + 1);
      }
    }
    let mainRole = getMainRole(player);
    if (roleCountsAll.size > 0) {
      let bestC = -1;
      for (const [r, c] of roleCountsAll.entries()) {
        if (c > bestC) {
          bestC = c;
          mainRole = r;
        }
      }
    }

    const effCsPerMin = hasAllHist
      ? scopedAll.reduce((s, im) => s + im.csPerMin, 0) / effGames
      : player.avgCsPerMin;
    const effVisPerMin = hasAllHist
      ? scopedAll.reduce(
          (s, im) => s + im.visionScore / Math.max(1, im.gameDuration / 60),
          0
        ) / effGames
      : player.avgVisionPerMin;
    const effKp = hasAllHist
      ? scopedAll.reduce((s, im) => s + im.killParticipation, 0) / effGames
      : player.avgKillParticipation;
    const effDeathsPerG = hasAllHist
      ? scopedAll.reduce((s, im) => s + im.deaths, 0) / effGames
      : player.totalDeaths / g;

    const totalRoleGames =
      roleCountsAll.size > 0
        ? Array.from(roleCountsAll.values()).reduce((s, c) => s + c, 0)
        : Object.values(player.roleStats ?? {}).reduce((s, r) => s + (r?.games ?? 0), 0);
    const roleShare = (r: LaneRole) => {
      if (roleCountsAll.size > 0) {
        return totalRoleGames > 0 ? (roleCountsAll.get(r) ?? 0) / totalRoleGames : 0;
      }
      return totalRoleGames > 0 ? (player.roleStats?.[r]?.games ?? 0) / totalRoleGames : r === mainRole ? 1 : 0;
    };
    const isSupportMain = mainRole === "UTILITY";
    const playsJungleALot = mainRole === "JUNGLE" || roleShare("JUNGLE") >= 0.25;
    const playsNonSupportLaneALot =
      mainRole !== "JUNGLE" &&
      mainRole !== "UTILITY" &&
      (roleShare("TOP") + roleShare("MIDDLE") + roleShare("BOTTOM") >= 0.35 || totalRoleGames === 0);

    const rankInfo = player.rankedSolo ?? player.rankedFlex;
    const bench = getRankBenchmark(rankInfo);
    const items: PipItem[] = [];

    // 1. CS / Farming vs Rank Benchmark (tailored by main role, skipped for Support mains)
    const csTarget =
      mainRole === "UTILITY"
        ? 1.5
        : mainRole === "JUNGLE"
          ? bench.jungleCs
          : mainRole === "BOTTOM"
            ? +(bench.lanerCs + 0.4).toFixed(1)
            : bench.lanerCs;
    if (!isSupportMain && effCsPerMin !== undefined && effCsPerMin > 0) {
      const farmAction =
        mainRole === "JUNGLE"
          ? "Sequence your camp respawns cleanly instead of lingering in lanes or forcing low-odds ganks."
          : mainRole === "TOP"
            ? "Catch side waves and proxy/shove before rotating to mid-game objectives."
            : mainRole === "BOTTOM"
              ? "Rotate to mid wave after tier-1 falls and take safe transitions so you hit 2–3 item spikes faster."
              : "Catch side waves between objectives and tighten last-hitting in the first 10 minutes before grouping.";
      if (effCsPerMin < csTarget - 0.8) {
        items.push({
          id: "cs-low",
          severity: "critical",
          category: mainRole === "JUNGLE" ? "Jungle Clear" : "Farming",
          title:
            mainRole === "JUNGLE"
              ? "Jungle CS/min below rank benchmark"
              : "CS/min significantly below rank benchmark",
          metric: `${effCsPerMin.toFixed(1)} CS/m`,
          target: `${csTarget.toFixed(1)}+ CS/m (${bench.label})`,
          action: farmAction,
        });
      } else if (effCsPerMin < csTarget) {
        items.push({
          id: "cs-mid",
          severity: "focus",
          category: mainRole === "JUNGLE" ? "Jungle Clear" : "Farming",
          title: "Slightly behind rank CS/min pace",
          metric: `${effCsPerMin.toFixed(1)} CS/m`,
          target: `${csTarget.toFixed(1)} CS/m`,
          action: "Clean up mid-game wave/camp timing so you don't drop farm during base timers.",
        });
      } else {
        items.push({
          id: "cs-good",
          severity: "strength",
          category: mainRole === "JUNGLE" ? "Jungle Clear" : "Farming",
          title: "Strong CS efficiency for rank",
          metric: `${effCsPerMin.toFixed(1)} CS/m`,
          target: `${csTarget.toFixed(1)} CS/m`,
          action: "Keep converting this gold lead into mid-game objective pressure.",
        });
      }
    }

    // 2. Vision Score & Control Wards vs Rank + Role
    const visTarget =
      mainRole === "UTILITY"
        ? bench.supportVis
        : mainRole === "JUNGLE"
          ? bench.jungleVis
          : bench.lanerVis;
    if (effVisPerMin < visTarget * 0.82) {
      items.push({
        id: "vis-low",
        severity: "critical",
        category: "Vision",
        title: "Low vision score per minute",
        metric: `${effVisPerMin.toFixed(2)} vis/m`,
        target: `${visTarget.toFixed(2)}+ vis/m`,
        action: `Drop wards on cooldown before objectives and aim for ${bench.controlWards.toFixed(
          1
        )}+ Control Wards per game (currently ${player.controlWardsPerGame.toFixed(1)}).`,
      });
    } else if (player.controlWardsPerGame < bench.controlWards * 0.7) {
      items.push({
        id: "cw-low",
        severity: "focus",
        category: "Vision",
        title: "Buy more Control Wards",
        metric: `${player.controlWardsPerGame.toFixed(1)} / game`,
        target: `${bench.controlWards.toFixed(1)}+ / game`,
        action: "Grab a Control Ward on mid-game resets to deny Baron/Dragon pit vision.",
      });
    } else {
      items.push({
        id: "vis-good",
        severity: "strength",
        category: "Vision",
        title: "Reliable vision control",
        metric: `${effVisPerMin.toFixed(2)} vis/m`,
        target: `${visTarget.toFixed(2)} vis/m`,
        action: "Consistent warding and vision denial for your role and rank.",
      });
    }

    // 3. Laner Allied Jungle Taxing (only for non-support laners who play lane often)
    const lanerTax = player.tax?.lanerJungleCamps;
    if (playsNonSupportLaneALot && lanerTax && lanerTax.gamesInRole >= 3) {
      const allyPerG = (lanerTax.alliedJungle ?? 0) / lanerTax.gamesInRole;
      const earlyJgPerG =
        (lanerTax.at5m + lanerTax.at10m + lanerTax.at15m) / lanerTax.gamesInRole;
      if (earlyJgPerG >= 1.5 || allyPerG >= 2.2) {
        items.push({
          id: "laner-jg-tax",
          severity: earlyJgPerG >= 2.5 ? "critical" : "focus",
          category: "Camp Taxing",
          title: "Taking too many allied jungle camps",
          metric: `${allyPerG.toFixed(1)} Ally JG/G (${earlyJgPerG.toFixed(1)} pre-15m)`,
          target: "< 1.5 Ally JG/G",
          action:
            "Leave your jungler's camps untouched before 15m unless they are across the map and camps would otherwise sit idle.",
        });
      }
    }

    // 4. Jungler Lane Minion Taxing & Gank Distribution (only for players who jungle often)
    const jgTax = player.tax?.junglerLaneMinions;
    if (playsJungleALot && jgTax && jgTax.gamesInRole >= 3) {
      const pre15LaneCs = (jgTax.at5m + jgTax.at10m + jgTax.at15m) / jgTax.gamesInRole;
      if (pre15LaneCs >= 12) {
        items.push({
          id: "jg-lane-tax",
          severity: pre15LaneCs >= 18 ? "critical" : "focus",
          category: "Lane Taxing",
          title: "Heavy lane minion taxing before 15m",
          metric: `${pre15LaneCs.toFixed(1)} lane CS/G (0–15m)`,
          target: "< 10.0 lane CS/G",
          action:
            "Only help shove waves when your laner needs a reset or is dead—avoid taxing frozen or slow-pushing waves.",
        });
      }
    }

    const ganks = player.jungleGanks;
    if (playsJungleALot && ganks && ganks.jungleGames >= 3) {
      const laneCounts = [
        { lane: "Top", b: ganks.TOP },
        { lane: "Mid", b: ganks.MIDDLE },
        { lane: "Bot", b: ganks.BOTTOM },
      ].map((x) => ({
        lane: x.lane,
        total: x.b.success + x.b.deaths,
        success: x.b.success,
        deaths: x.b.deaths,
      }));
      const neglected = laneCounts.filter((l) => l.total / ganks.jungleGames < 0.45);
      if (neglected.length > 0 && neglected.length < 3) {
        items.push({
          id: "gank-neglect",
          severity: "focus",
          category: "Jungle Pathing",
          title: `Under-ganking ${neglected.map((n) => n.lane).join(" & ")}`,
          metric: neglected.map((n) => `${n.lane}: ${n.total} in ${ganks.jungleGames}G`).join(" · "),
          target: "Balanced early pressure",
          action: `Look for early pathing timers toward ${neglected
            .map((n) => n.lane)
            .join("/")} when enemy waves push past river.`,
        });
      }
      const feedingLane = laneCounts.find((l) => l.deaths >= 3 && l.deaths > l.success);
      if (feedingLane) {
        items.push({
          id: "gank-deaths",
          severity: "critical",
          category: "Gank Execution",
          title: `Dying on ${feedingLane.lane} ganks`,
          metric: `${feedingLane.success}W / ${feedingLane.deaths}D`,
          target: "> 60% gank success",
          action: `Avoid forcing ${feedingLane.lane} ganks into stacked enemy waves or missing summoner/ult timers.`,
        });
      }
    }

    // 5. Laning Vulnerability & Solo Deaths (tailored to laning roles; skipped for Jungle mains)
    const vuln = player.vulnerability;
    const solo = player.soloDeaths;
    if (mainRole !== "JUNGLE" && vuln && vuln.lanerGames >= 3) {
      const earlyGankDeaths = vuln.gankedDeaths0to14 / vuln.lanerGames;
      if (earlyGankDeaths >= 1.1) {
        items.push({
          id: "vuln-ganks",
          severity: "critical",
          category: isSupportMain ? "Bot Lane Awareness" : "Map Awareness",
          title: "Frequently caught by early ganks (0–14m)",
          metric: `${earlyGankDeaths.toFixed(1)} gank deaths/G`,
          target: "< 0.8 / G",
          action: isSupportMain
            ? "Keep tri-bush/river warded around 3:15 and avoid deep harass when enemy jungler is bot-side."
            : "Respect 3:15–3:45 first-clear timers and lean toward your warded side when your jungler is opposite.",
        });
      }
    }
    if (!isSupportMain && mainRole !== "JUNGLE" && solo && vuln && vuln.lanerGames >= 3) {
      const earlySolo = solo.lane0to14 / vuln.lanerGames;
      if (earlySolo >= 0.85) {
        items.push({
          id: "solo-deaths",
          severity: "critical",
          category: "1v1 Laning",
          title: "High solo deaths in laning phase",
          metric: `${earlySolo.toFixed(1)} solo deaths/G (0–14m)`,
          target: "< 0.6 / G",
          action:
            "Track enemy level 2/3/6 spikes and back off when down a wave or summoners instead of taking coin-flip 1v1s.",
        });
      }
    }

    // 6. Turret Dives & Deaths/Game
    if (effDeathsPerG >= 6.2) {
      items.push({
        id: "deaths-high",
        severity: effDeathsPerG >= 7.2 ? "critical" : "focus",
        category: "Survivability",
        title: "High deaths per game",
        metric: `${effDeathsPerG.toFixed(1)} deaths/G`,
        target: "< 5.0 deaths/G",
        action:
          "Cut mid-game face-checking and over-chasing without vision; each extra death gives 300g+ and tempo.",
      });
    }
    const agg = player.aggressivity;
    if (agg && agg.turretDeaths / g >= 0.45) {
      items.push({
        id: "tower-deaths",
        severity: "focus",
        category: "Discipline",
        title: "Taking unnecessary turret deaths",
        metric: `${agg.turretDeaths} tower deaths (${(agg.turretDeaths / g).toFixed(2)}/G)`,
        target: "< 0.35 / G",
        action: "Verify wave crash and enemy CC cooldowns before committing under enemy turrets.",
      });
    }

    // 7. Kill Participation
    if (effKp !== undefined && effKp > 0) {
      const kpPct = effKp * 100;
      const kpTarget = mainRole === "JUNGLE" || mainRole === "UTILITY" ? 58 : 48;
      if (kpPct < kpTarget) {
        items.push({
          id: "kp-low",
          severity: kpPct < kpTarget - 10 ? "critical" : "focus",
          category: "Teamplay",
          title: "Low Kill Participation",
          metric: `${kpPct.toFixed(0)}% KP`,
          target: `${kpTarget}%+ KP`,
          action: "Sync your resets 30–45s before Dragon/Herald so you arrive to skirmishes with the team.",
        });
      } else {
        items.push({
          id: "kp-good",
          severity: "strength",
          category: "Teamplay",
          title: "Strong skirmish & teamfight presence",
          metric: `${kpPct.toFixed(0)}% KP`,
          target: `${kpTarget}%+ KP`,
          action: "Consistently showing up to team fights and objective contests.",
        });
      }
    }
    return {
      mainRole,
      rankInfo,
      bench,
      items,
      csTarget,
      visTarget,
      effCsPerMin,
      effVisPerMin,
      effKp,
      effGames,
    };
  }, [player, duoFilter]);

  const pipStats = useMemo(() => {
    if (!player || !plan) return null;
    return analyzePlayerPipStats(
      player,
      data,
      plan.mainRole,
      plan.visTarget,
      plan.csTarget,
      duoFilter
    );
  }, [player, plan, data, duoFilter]);

  const activeOneTrickChamp = useMemo(() => {
    if (!pipStats || pipStats.champOptions.length === 0) return null;
    return (
      pipStats.champOptions.find((c) => c.championName === selectedChampName) ??
      pipStats.bestChamp ??
      pipStats.champOptions[0]
    );
  }, [pipStats, selectedChampName]);

  const activeDuoOption = useMemo(() => {
    if (!pipStats || pipStats.duoOptions.length === 0) return null;
    return (
      pipStats.duoOptions.find((d) => d.riotId === duoScenarioId) ?? pipStats.duoOptions[0]
    );
  }, [pipStats, duoScenarioId]);

  const projection = useMemo(() => {
    if (!plan || !pipStats) return null;
    const startTotalLp = rankedToTotalLp(plan.rankInfo);

    let effectiveWr = pipStats.baselineCI.p;
    let wrLower = pipStats.baselineCI.lower;
    let wrUpper = pipStats.baselineCI.upper;

    if (useOneTrick && activeOneTrickChamp) {
      // Use shrunk WR toward baseline to guard against small sample size
      effectiveWr = activeOneTrickChamp.shrunkWr;
      const halfWidth = (activeOneTrickChamp.ci.upper - activeOneTrickChamp.ci.lower) / 2;
      wrLower = Math.max(0.05, effectiveWr - halfWidth);
      wrUpper = Math.min(0.95, effectiveWr + halfWidth);
    }

    if (useDuoScenario && activeDuoOption && duoFilter === "ALL") {
      // Blend or apply duo partner's shrunk WR edge relative to baseline
      const duoDelta = activeDuoOption.shrunkWr - pipStats.baselineCI.p;
      if (useOneTrick) {
        effectiveWr = Math.min(0.85, Math.max(0.15, effectiveWr + duoDelta * 0.5));
      } else {
        effectiveWr = activeDuoOption.shrunkWr;
        const halfWidth = (activeDuoOption.ci.upper - activeDuoOption.ci.lower) / 2;
        wrLower = Math.max(0.05, effectiveWr - halfWidth);
        wrUpper = Math.min(0.95, effectiveWr + halfWidth);
      }
    }

    // Add capped empirical WR lift from selected Chi-Square habit improvements
    let habitLift = 0;
    for (const hid of selectedHabits) {
      const t = pipStats.chiTests.find((c) => c.id === hid);
      if (t && t.wrDiff > 0 && t.id !== "one-trick") {
        // Shrink observed lift by sample weight (withGames / (withGames + 12)) and cap total lift at +10%
        const weight = t.withGames / (t.withGames + 12);
        habitLift += t.wrDiff * weight * 0.45;
      }
    }
    habitLift = Math.min(0.1, habitLift);
    effectiveWr = Math.min(0.85, Math.max(0.15, effectiveWr + habitLift));
    wrLower = Math.min(0.82, Math.max(0.1, wrLower + habitLift * 0.6));
    wrUpper = Math.min(0.9, Math.max(0.2, wrUpper + habitLift * 0.8));

    const proj = projectRankOverGames({
      startTotalLp,
      games: simGames,
      winRate: effectiveWr,
      wrLower,
      wrUpper,
      lpWin,
      lpLoss,
    });

    return {
      ...proj,
      effectiveWr,
      wrLower,
      wrUpper,
      habitLift,
    };
  }, [
    plan,
    pipStats,
    simGames,
    lpWin,
    lpLoss,
    useOneTrick,
    activeOneTrickChamp,
    useDuoScenario,
    activeDuoOption,
    duoFilter,
    selectedHabits,
  ]);

  const kpiTrends = useMemo(() => {
    if (!player || !plan) return null;
    const rawHistory =
      player.allMatchHistory && player.allMatchHistory.length > 0
        ? player.allMatchHistory.map((im) => ({
          matchId: im.matchId,
          gameCreation: im.gameCreation,
          rawChampion: im.championName,
          champion: displayChampionName(im.championName),
          role: im.teamPosition,
          win: im.win,
          csPerMin: +im.csPerMin.toFixed(1),
          csAt15: im.csAt15,
          visPerMin: +(im.visionScore / Math.max(1, im.gameDuration / 60)).toFixed(2),
          kpPct: +(im.killParticipation * 100).toFixed(0),
          dmgSharePct: +(im.damageShare * 100).toFixed(1),
          assists: im.assists,
          kda: +((im.kills + im.assists) / Math.max(1, im.deaths)).toFixed(2),
          earlyGanks: im.earlyJungleGanks ?? 0,
          earlyDeaths: im.earlyDeaths0to14,
          deaths: im.deaths,
          squadTeammates: im.squadTeammates,
        }))
        : data.sharedMatches
          .map((m) => {
            const mp = m.players.find((p) => p.riotId === player.riotId);
            if (!mp) return null;
            const mins = Math.max(1, m.gameDuration / 60);
            return {
              matchId: m.matchId,
              gameCreation: m.gameCreation,
              rawChampion: mp.championName,
              champion: displayChampionName(mp.championName),
              role: mp.teamPosition,
              win: m.win,
              csPerMin: +(mp.csPerMin ?? 0).toFixed(1),
              csAt15: mp.csAt15 ?? Math.round((mp.csPerMin ?? 0) * 14),
              visPerMin: +((mp.visionScore ?? 0) / mins).toFixed(2),
              kpPct: +((mp.killParticipation ?? 0) * 100).toFixed(0),
              dmgSharePct: +(mp.damageShare * 100).toFixed(1),
              assists: mp.assists,
              kda: +((mp.kills + mp.assists) / Math.max(1, mp.deaths)).toFixed(2),
              earlyGanks: mp.earlyJungleGanks ?? 0,
              earlyDeaths: mp.earlyDeaths0to14 ?? 0,
              deaths: mp.deaths,
              squadTeammates: m.players
                .filter((p) => p.riotId !== player.riotId)
                .map((p) => p.riotId),
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

    const allRaw = [...rawHistory].sort((a, b) => a.gameCreation - b.gameCreation);

    const all = allRaw.filter((x) => {
      if (duoFilter === "SOLO" && x.squadTeammates.length > 0) return false;
      if (duoFilter !== "ALL" && duoFilter !== "SOLO" && !x.squadTeammates.includes(duoFilter)) {
        return false;
      }
      if (kpiChampFilter !== "ALL" && x.rawChampion !== kpiChampFilter) return false;
      if (kpiRoleFilter !== "AUTO" && x.role !== kpiRoleFilter) return false;
      return true;
    });

    // Infer effective role from selected role, or most common role on the filtered games
    let effectiveRole: LaneRole = plan.mainRole;
    if (kpiRoleFilter !== "AUTO") {
      effectiveRole = kpiRoleFilter;
    } else if (all.length > 0) {
      const roleCounts = new Map<LaneRole, number>();
      for (const x of all) {
        if (x.role) roleCounts.set(x.role, (roleCounts.get(x.role) ?? 0) + 1);
      }
      let topR: LaneRole | null = null;
      let topC = 0;
      for (const [r, c] of roleCounts.entries()) {
        if (c > topC) {
          topC = c;
          topR = r;
        }
      }
      if (topR) effectiveRole = topR;
    }

    if (all.length === 0) {
      return {
        effectiveRole,
        totalGames: 0,
        recentCount: 0,
        histCount: 0,
        hasSeparateHistory: false,
        charts: [],
      };
    }

    const splitIdx = Math.max(0, all.length - 30);
    const historical = splitIdx > 0 ? all.slice(0, splitIdx) : all;
    const recent30 = all.slice(-30);
    const hasSeparateHistory = splitIdx > 0;

    const avgOf = (arr: typeof all, getter: (x: (typeof all)[number]) => number) =>
      arr.length > 0 ? arr.reduce((s, x) => s + getter(x), 0) / arr.length : 0;

    const buildSeries = (
      getter: (x: (typeof all)[number]) => number,
      digits = 1
    ) =>
      recent30.map((g, idx) => {
        const windowStart = Math.max(0, idx - 4);
        const slice = recent30.slice(windowStart, idx + 1);
        const roll = slice.reduce((s, item) => s + getter(item), 0) / slice.length;
        return {
          label: `G${idx + 1}`,
          date: new Date(g.gameCreation).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }),
          champion: g.champion,
          win: g.win,
          val: +getter(g).toFixed(digits),
          roll: +roll.toFixed(digits),
        };
      });

    const isSupport = effectiveRole === "UTILITY";
    const isJungler = effectiveRole === "JUNGLE";
    const roleCsTarget = isJungler
      ? plan.bench.jungleCs
      : effectiveRole === "BOTTOM"
        ? +(plan.bench.lanerCs + 0.4).toFixed(1)
        : plan.bench.lanerCs;
    const roleVisTarget = isSupport
      ? plan.bench.supportVis
      : isJungler
        ? plan.bench.jungleVis
        : plan.bench.lanerVis;

    const histKp = +avgOf(historical, (x) => x.kpPct).toFixed(0);
    const recentKp = +avgOf(recent30, (x) => x.kpPct).toFixed(0);
    const kpTarget = Math.min(75, Math.max(isSupport || isJungler ? 58 : 48, histKp + 5));

    const histCs = +avgOf(historical, (x) => x.csPerMin).toFixed(1);
    const recentCs = +avgOf(recent30, (x) => x.csPerMin).toFixed(1);
    const csTargetVal = +Math.max(roleCsTarget, histCs + 0.4).toFixed(1);

    const histDmg = +avgOf(historical, (x) => x.dmgSharePct).toFixed(1);
    const recentDmg = +avgOf(recent30, (x) => x.dmgSharePct).toFixed(1);
    const dmgTarget = +Math.max(24, histDmg + 1.5).toFixed(1);

    const histAssists = +avgOf(historical, (x) => x.assists).toFixed(1);
    const recentAssists = +avgOf(recent30, (x) => x.assists).toFixed(1);
    const assistsTarget = +Math.max(10, histAssists + 1.5).toFixed(1);

    const histVis = +avgOf(historical, (x) => x.visPerMin).toFixed(2);
    const recentVis = +avgOf(recent30, (x) => x.visPerMin).toFixed(2);
    const visTarget = +Math.max(roleVisTarget, histVis * 1.1).toFixed(2);

    const histDeaths = +avgOf(historical, (x) => x.deaths).toFixed(1);
    const recentDeaths = +avgOf(recent30, (x) => x.deaths).toFixed(1);
    const deathsTarget = +Math.min(4.5, Math.max(2.0, histDeaths * 0.85)).toFixed(1);

    const histCs15 = +avgOf(historical, (x) => x.csAt15).toFixed(0);
    const recentCs15 = +avgOf(recent30, (x) => x.csAt15).toFixed(0);
    const cs15Target = Math.max(Math.round(roleCsTarget * 13.5), histCs15 + 6);

    const histKda = +avgOf(historical, (x) => x.kda).toFixed(2);
    const recentKda = +avgOf(recent30, (x) => x.kda).toFixed(2);
    const kdaTarget = +Math.max(3.2, histKda * 1.1).toFixed(2);

    const histGanks = +avgOf(historical, (x) => x.earlyGanks).toFixed(1);
    const recentGanks = +avgOf(recent30, (x) => x.earlyGanks).toFixed(1);
    const ganksTarget = +Math.max(2.0, histGanks + 0.5).toFixed(1);

    const histEarlyDeaths = +avgOf(historical, (x) => x.earlyDeaths).toFixed(1);
    const recentEarlyDeaths = +avgOf(recent30, (x) => x.earlyDeaths).toFixed(1);
    const earlyDeathsTarget = +Math.min(1.5, Math.max(0.8, histEarlyDeaths * 0.85)).toFixed(1);

    const charts = isSupport
      ? [
        {
          id: "vis",
          title: "Vision / Min",
          unit: "",
          recentAvg: recentVis,
          histAvg: histVis,
          target: visTarget,
          lowerIsBetter: false,
          digits: 2,
          data: buildSeries((x) => x.visPerMin, 2),
        },
        {
          id: "kp",
          title: "Kill Participation (%)",
          unit: "%",
          recentAvg: recentKp,
          histAvg: histKp,
          target: kpTarget,
          lowerIsBetter: false,
          digits: 0,
          data: buildSeries((x) => x.kpPct, 0),
        },
        {
          id: "assists",
          title: "Assists / Game",
          unit: "",
          recentAvg: recentAssists,
          histAvg: histAssists,
          target: assistsTarget,
          lowerIsBetter: false,
          digits: 1,
          data: buildSeries((x) => x.assists, 1),
        },
        {
          id: "kda",
          title: "KDA (Peel & Survival)",
          unit: "",
          recentAvg: recentKda,
          histAvg: histKda,
          target: kdaTarget,
          lowerIsBetter: false,
          digits: 2,
          data: buildSeries((x) => x.kda, 2),
        },
        {
          id: "earlyDeaths",
          title: "Early Deaths (0–14m)",
          unit: "",
          recentAvg: recentEarlyDeaths,
          histAvg: histEarlyDeaths,
          target: earlyDeathsTarget,
          lowerIsBetter: true,
          digits: 1,
          data: buildSeries((x) => x.earlyDeaths, 1),
        },
        {
          id: "deaths",
          title: "Total Deaths / Game",
          unit: "",
          recentAvg: recentDeaths,
          histAvg: histDeaths,
          target: deathsTarget,
          lowerIsBetter: true,
          digits: 1,
          data: buildSeries((x) => x.deaths, 1),
        },
      ]
      : isJungler
        ? [
          {
            id: "ganks",
            title: "Early Ganks (0–14m)",
            unit: "",
            recentAvg: recentGanks,
            histAvg: histGanks,
            target: ganksTarget,
            lowerIsBetter: false,
            digits: 1,
            data: buildSeries((x) => x.earlyGanks, 1),
          },
          {
            id: "cs15",
            title: "Early Farm (CS @ 15m)",
            unit: "",
            recentAvg: recentCs15,
            histAvg: histCs15,
            target: cs15Target,
            lowerIsBetter: false,
            digits: 0,
            data: buildSeries((x) => x.csAt15, 0),
          },
          {
            id: "cs",
            title: "Jungle CS / Min",
            unit: "",
            recentAvg: recentCs,
            histAvg: histCs,
            target: csTargetVal,
            lowerIsBetter: false,
            digits: 1,
            data: buildSeries((x) => x.csPerMin, 1),
          },
          {
            id: "kp",
            title: "Kill Participation (%)",
            unit: "%",
            recentAvg: recentKp,
            histAvg: histKp,
            target: kpTarget,
            lowerIsBetter: false,
            digits: 0,
            data: buildSeries((x) => x.kpPct, 0),
          },
          {
            id: "vis",
            title: "Vision / Min",
            unit: "",
            recentAvg: recentVis,
            histAvg: histVis,
            target: visTarget,
            lowerIsBetter: false,
            digits: 2,
            data: buildSeries((x) => x.visPerMin, 2),
          },
          {
            id: "earlyDeaths",
            title: "Early Deaths (0–14m)",
            unit: "",
            recentAvg: recentEarlyDeaths,
            histAvg: histEarlyDeaths,
            target: earlyDeathsTarget,
            lowerIsBetter: true,
            digits: 1,
            data: buildSeries((x) => x.earlyDeaths, 1),
          },
        ]
        : [
          {
            id: "cs15",
            title: "Early Farm (CS @ 15m)",
            unit: "",
            recentAvg: recentCs15,
            histAvg: histCs15,
            target: cs15Target,
            lowerIsBetter: false,
            digits: 0,
            data: buildSeries((x) => x.csAt15, 0),
          },
          {
            id: "cs",
            title: "Full-Game CS / Min",
            unit: "",
            recentAvg: recentCs,
            histAvg: histCs,
            target: csTargetVal,
            lowerIsBetter: false,
            digits: 1,
            data: buildSeries((x) => x.csPerMin, 1),
          },
          {
            id: "dmg",
            title: "Damage Share (%)",
            unit: "%",
            recentAvg: recentDmg,
            histAvg: histDmg,
            target: dmgTarget,
            lowerIsBetter: false,
            digits: 1,
            data: buildSeries((x) => x.dmgSharePct, 1),
          },
          {
            id: "kp",
            title: "Kill Participation (%)",
            unit: "%",
            recentAvg: recentKp,
            histAvg: histKp,
            target: kpTarget,
            lowerIsBetter: false,
            digits: 0,
            data: buildSeries((x) => x.kpPct, 0),
          },
          {
            id: "vis",
            title: "Vision / Min",
            unit: "",
            recentAvg: recentVis,
            histAvg: histVis,
            target: visTarget,
            lowerIsBetter: false,
            digits: 2,
            data: buildSeries((x) => x.visPerMin, 2),
          },
          {
            id: "earlyDeaths",
            title: "Early Deaths (0–14m)",
            unit: "",
            recentAvg: recentEarlyDeaths,
            histAvg: histEarlyDeaths,
            target: earlyDeathsTarget,
            lowerIsBetter: true,
            digits: 1,
            data: buildSeries((x) => x.earlyDeaths, 1),
          },
        ];

    return {
      effectiveRole,
      totalGames: all.length,
      recentCount: recent30.length,
      histCount: historical.length,
      hasSeparateHistory,
      charts,
    };
  }, [player, plan, data.sharedMatches, kpiRoleFilter, kpiChampFilter, duoFilter]);

  if (!player || !plan) {
    return (
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-8 text-center text-sm text-slate-400">
        No player data available yet. Sync live data first.
      </div>
    );
  }

  const criticals = plan.items.filter((i) => i.severity === "critical");
  const focuses = plan.items.filter((i) => i.severity === "focus");
  const strengths = plan.items.filter((i) => i.severity === "strength");

  return (
    <div className="space-y-6">
      {/* Header + Player Switcher */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
              <ClipboardList className="h-5 w-5 text-hextech-gold" />
              Performance Improvement Plan (PIP)
            </h2>
            <p className="text-xs text-slate-400">
              Rank-calibrated targets &amp; habit coaching based on CS/min, vision, jungle/lane
              taxing, gank coverage, solo deaths, and KP%.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {players.map((p) => {
              const active = p.riotId === player.riotId;
              return (
                <button
                  key={p.riotId}
                  type="button"
                  onClick={() => setSelectedId(p.riotId)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${active
                      ? "border-hextech-gold bg-hextech-gold/20 text-hextech-goldLight shadow"
                      : "border-white/10 bg-white/5 text-slate-300 hover:border-hextech-gold/40 hover:text-white"
                    }`}
                >
                  {shortName(p.riotId)}
                </button>
              );
            })}
            <select
              value={duoFilter}
              onChange={(e) => setDuoFilter(e.target.value)}
              className="ml-1 rounded-lg border border-hextech-gold/35 bg-hextech-bg px-2.5 py-1.5 text-xs text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
              title="Filter PIP, Calculator, Chi-Square & KPIs by Solo or Duo partner"
            >
              <option value="ALL">All Games (Solo + Group)</option>
              <option value="SOLO">Solo Only</option>
              {(pipStats?.duoOptions ?? []).map((d) => (
                <option key={d.riotId} value={d.riotId}>
                  With {shortName(d.riotId)} ({d.wins}W-{d.games - d.wins}L ·{" "}
                  {(d.rawWr * 100).toFixed(0)}%)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Summary Snapshot Row */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 sm:grid-cols-5">
          <div className="rounded-lg bg-white/5 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Rank &amp; Role</div>
            <div className="mt-0.5 text-xs font-semibold text-hextech-goldLight">
              {plan.rankInfo ? `${plan.rankInfo.tier} ${plan.rankInfo.rank}` : "Unranked"} &bull;{" "}
              {plan.mainRole}
            </div>
          </div>
          <div className="rounded-lg bg-white/5 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Control Wards / G</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-hextech-blue">
              {player.controlWardsPerGame.toFixed(1)}
            </div>
          </div>
          <div className="rounded-lg bg-white/5 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              CS / Min ({plan.effGames}G)
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-amber-300">
              {plan.effCsPerMin ? plan.effCsPerMin.toFixed(1) : "—"}
            </div>
          </div>
          <div className="rounded-lg bg-white/5 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Vision / Min</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-300">
              {plan.effVisPerMin.toFixed(2)}
            </div>
          </div>
          <div className="rounded-lg bg-white/5 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Kill Part.</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-hextech-gold">
              {plan.effKp ? `${Math.round(plan.effKp * 100)}%` : "—"}
            </div>
          </div>
        </div>
      </div>

      {/* Priority Action Sections */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <PipColumn
          title="Priority Fixes"
          subtitle="Highest-impact bad habits costing games"
          icon={<ShieldAlert className="h-4 w-4 text-hextech-red" />}
          accentClass="border-hextech-red/35"
          badgeClass="bg-hextech-red/15 text-hextech-red"
          items={criticals}
          emptyText="No critical red flags detected!"
        />
        <PipColumn
          title="Focus Areas"
          subtitle="Habits to tighten up for your rank"
          icon={<Target className="h-4 w-4 text-amber-300" />}
          accentClass="border-amber-400/30"
          badgeClass="bg-amber-400/15 text-amber-300"
          items={focuses}
          emptyText="No secondary focus flags right now."
        />
        <PipColumn
          title="Strengths"
          subtitle="Metrics beating your rank & role baseline"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-300" />}
          accentClass="border-emerald-400/30"
          badgeClass="bg-emerald-400/15 text-emerald-300"
          items={strengths}
          emptyText="Sync live data to populate all rank benchmarks."
        />
      </div>

      {/* Potential Rank & LP Calculator (95% Confidence Interval) */}
      {pipStats && projection && (
        <div className="rounded-xl border border-hextech-gold/40 bg-hextech-card p-5 shadow-lg">
          <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
                <Calculator className="h-4 w-4 text-hextech-gold" />
                Potential Rank Calculator (95% Confidence Interval)
              </h3>
              <p className="text-xs text-slate-400">
                Projects rank over {simGames} games using Wilson 95% CI and empirical-Bayes
                shrinkage for small sample sizes.
              </p>
            </div>
            <div className="font-mono text-xs text-slate-300">
              Baseline WR:{" "}
              <span className="font-bold text-hextech-blue">
                {(pipStats.baselineCI.p * 100).toFixed(1)}%
              </span>{" "}
              <span className="text-slate-500">
                [{(pipStats.baselineCI.lower * 100).toFixed(1)}%–
                {(pipStats.baselineCI.upper * 100).toFixed(1)}%] ({pipStats.baselineGames}G)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Controls */}
            <div className="space-y-4 lg:col-span-6">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-slate-300">Games to Play</span>
                  <span className="font-mono font-bold text-hextech-gold">{simGames} games</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={200}
                  step={5}
                  value={simGames}
                  onChange={(e) => setSimGames(Number(e.target.value))}
                  className="w-full accent-hextech-gold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">LP Gain / Win</label>
                  <input
                    type="number"
                    min={10}
                    max={45}
                    value={lpWin}
                    onChange={(e) => setLpWin(Math.max(5, Math.min(50, Number(e.target.value) || 20)))}
                    className="w-full rounded-lg border border-white/15 bg-hextech-bg px-3 py-1.5 font-mono text-xs text-emerald-300 focus:border-hextech-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">LP Loss / Loss</label>
                  <input
                    type="number"
                    min={10}
                    max={45}
                    value={lpLoss}
                    onChange={(e) =>
                      setLpLoss(Math.max(5, Math.min(50, Number(e.target.value) || 18)))
                    }
                    className="w-full rounded-lg border border-white/15 bg-hextech-bg px-3 py-1.5 font-mono text-xs text-hextech-red focus:border-hextech-gold focus:outline-none"
                  />
                </div>
              </div>

              {/* Scenario Toggles */}
              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  What-If Scenarios
                </div>

                {activeOneTrickChamp && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useOneTrick}
                        onChange={(e) => setUseOneTrick(e.target.checked)}
                        className="accent-hextech-gold"
                      />
                      <span className="text-slate-300">1-Trick</span>
                      <SearchableChampSelect
                        options={pipStats.champOptions}
                        value={activeOneTrickChamp.championName}
                        onChange={(champ) => {
                          setSelectedChampName(champ);
                          setUseOneTrick(true);
                        }}
                      />
                      <span className="text-slate-400">
                        {(activeOneTrickChamp.shrunkWr * 100).toFixed(1)}% shrunk
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${activeOneTrickChamp.significant
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-amber-400/15 text-amber-300"
                        }`}
                    >
                      {activeOneTrickChamp.significant
                        ? `Sig (p=${activeOneTrickChamp.pValueVsOther.toFixed(3)})`
                        : `Small Sample (p=${activeOneTrickChamp.pValueVsOther.toFixed(2)})`}
                    </span>
                  </div>
                )}

                {activeDuoOption && duoFilter === "ALL" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useDuoScenario}
                        onChange={(e) => setUseDuoScenario(e.target.checked)}
                        className="accent-hextech-gold"
                      />
                      <span className="text-slate-300">Duo With</span>
                      <select
                        value={activeDuoOption.riotId}
                        onChange={(e) => {
                          setDuoScenarioId(e.target.value);
                          setUseDuoScenario(true);
                        }}
                        className="rounded-md border border-white/15 bg-hextech-bg px-2 py-1 text-xs font-semibold text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
                      >
                        {pipStats.duoOptions.map((d) => (
                          <option key={d.riotId} value={d.riotId}>
                            {shortName(d.riotId)} ({d.wins}W-{d.games - d.wins}L ·{" "}
                            {(d.rawWr * 100).toFixed(0)}%)
                          </option>
                        ))}
                      </select>
                      <span className="text-slate-400">
                        {(activeDuoOption.shrunkWr * 100).toFixed(1)}% shrunk
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${activeDuoOption.significant
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-amber-400/15 text-amber-300"
                        }`}
                    >
                      {activeDuoOption.significant
                        ? `Sig (p=${activeDuoOption.pValueVsOther.toFixed(3)})`
                        : `Small Sample (p=${activeDuoOption.pValueVsOther.toFixed(2)})`}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {pipStats.chiTests
                    .filter((t) => t.id !== "one-trick" && t.wrDiff > 0)
                    .slice(0, 4)
                    .map((t) => {
                      const active = selectedHabits.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setSelectedHabits((prev) =>
                              prev.includes(t.id)
                                ? prev.filter((id) => id !== t.id)
                                : [...prev, t.id]
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] transition ${active
                              ? "border-hextech-gold bg-hextech-gold/20 text-hextech-goldLight"
                              : "border-white/10 bg-white/5 text-slate-300 hover:border-hextech-gold/40"
                            }`}
                        >
                          + {t.label} (+{(t.wrDiff * 100).toFixed(0)}% raw)
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Projection Output */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-black/25 p-4 lg:col-span-6">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider text-slate-400">
                    Projected Rank After {simGames} Games
                  </span>
                  <TrendingUp className="h-4 w-4 text-hextech-blue" />
                </div>
                <div className="mt-1 text-2xl font-bold text-hextech-goldLight">
                  {projection.expectedRank}
                </div>
                <div className="mt-1 font-mono text-xs">
                  Net LP:{" "}
                  <span
                    className={
                      projection.expectedNet >= 0
                        ? "font-bold text-emerald-300"
                        : "font-bold text-hextech-red"
                    }
                  >
                    {projection.expectedNet >= 0 ? `+${projection.expectedNet}` : projection.expectedNet}{" "}
                    LP
                  </span>{" "}
                  <span className="text-slate-400">
                    (Effective WR: {(projection.effectiveWr * 100).toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/10 pt-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">95% Confidence Interval (Rank):</span>
                  <span className="font-mono font-semibold text-hextech-blue">
                    {projection.lowerRank} &rarr; {projection.upperRank}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">95% CI Net LP Range:</span>
                  <span className="font-mono text-slate-200">
                    {projection.lowerNet >= 0 ? `+${projection.lowerNet}` : projection.lowerNet} to{" "}
                    {projection.upperNet >= 0 ? `+${projection.upperNet}` : projection.upperNet} LP
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">95% CI Win Rate:</span>
                  <span className="font-mono text-slate-300">
                    {(projection.wrLower * 100).toFixed(1)}% –{" "}
                    {(projection.wrUpper * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Chi-Square Loss & Habit Correlation Table */}
      {pipStats && pipStats.chiTests.length > 0 && (
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <div className="mb-3">
            <h3 className="text-base font-semibold text-hextech-goldLight">
              Chi-Square (&chi;&sup2;) Habit &amp; Loss Correlation Tests
            </h3>
            <p className="text-xs text-slate-400">
              2&times;2 independence tests (df=1, Yates-corrected for small cells) showing which
              habits statistically correlate with wins vs. losses.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-hextech-border text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">Habit / Change</th>
                  <th className="py-2.5 pr-3">With Habit (95% CI)</th>
                  <th className="py-2.5 pr-3">Without Habit</th>
                  <th className="py-2.5 pr-3">WR Lift</th>
                  <th className="py-2.5 pr-3">&chi;&sup2;</th>
                  <th className="py-2.5 pr-3">p-value</th>
                  <th className="py-2.5 pl-2">Significance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hextech-border/60">
                {pipStats.chiTests.map((t) => (
                  <tr key={t.id} className="hover:bg-white/5">
                    <td className="py-2.5 pr-3 font-medium text-hextech-goldLight" title={t.description}>
                      {t.label}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-200">
                      {(t.wrWith * 100).toFixed(0)}% ({t.withWins}/{t.withGames}G){" "}
                      <span className="text-[10px] text-slate-400">
                        [{(t.ciWith.lower * 100).toFixed(0)}–{(t.ciWith.upper * 100).toFixed(0)}%]
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-400">
                      {(t.wrWithout * 100).toFixed(0)}% ({t.withoutWins}/{t.withoutGames}G)
                    </td>
                    <td
                      className={`py-2.5 pr-3 font-mono font-semibold ${t.wrDiff >= 0 ? "text-emerald-300" : "text-hextech-red"
                        }`}
                    >
                      {t.wrDiff >= 0 ? "+" : ""}
                      {(t.wrDiff * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-300">{t.chi2.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-300">
                      {t.pValue < 0.001 ? "<0.001" : t.pValue.toFixed(3)}
                    </td>
                    <td className="py-2.5 pl-2">
                      <span
                        className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold ${t.significant
                            ? "bg-emerald-500/15 text-emerald-300"
                            : t.trending
                              ? "bg-amber-400/15 text-amber-300"
                              : "bg-white/5 text-slate-400"
                          }`}
                      >
                        {t.significant
                          ? "Significant (p<0.05)"
                          : t.trending
                            ? "Trending (p<0.15)"
                            : "Small Sample / Noise"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* KPI Trend Tracker (Last 30 Games vs Historical Baseline) */}
      {kpiTrends && (
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
          <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
                KPI Trends — Last {kpiTrends.recentCount} Games ({kpiTrends.effectiveRole})
              </h3>
              <p className="text-xs text-slate-400">
                Solid <span className="font-semibold text-emerald-400">green line</span> = target,
                dashed slate line = historical baseline (
                {kpiTrends.hasSeparateHistory
                  ? `${kpiTrends.histCount} prior games`
                  : `${kpiTrends.histCount}G total`}
                ), gold line = 5-game rolling avg.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={kpiRoleFilter}
                onChange={(e) => setKpiRoleFilter(e.target.value as "AUTO" | LaneRole)}
                className="rounded-lg border border-white/15 bg-hextech-bg px-2.5 py-1.5 text-xs text-slate-200 focus:border-hextech-gold focus:outline-none"
              >
                <option value="AUTO">Role: Auto ({plan.mainRole})</option>
                <option value="TOP">Top</option>
                <option value="JUNGLE">Jungle</option>
                <option value="MIDDLE">Mid</option>
                <option value="BOTTOM">ADC</option>
                <option value="UTILITY">Support</option>
              </select>
              {pipStats && pipStats.champOptions.length > 0 && (
                <SearchableChampSelect
                  options={pipStats.champOptions}
                  value={kpiChampFilter}
                  allowAll
                  onChange={(champ) => setKpiChampFilter(champ)}
                />
              )}
            </div>
          </div>

          {kpiTrends.charts.length === 0 ? (
            <p className="rounded-lg bg-white/5 p-4 text-xs text-slate-400">
              No games match that Role + Champion filter yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {kpiTrends.charts.map((c) => (
                <KpiLineCard
                  key={c.id}
                  chart={c}
                  scopeText={
                    duoFilter === "SOLO"
                      ? "Solo games only (no other Leaguerboard members on team); plots last 30 games vs. prior history."
                      : duoFilter !== "ALL"
                        ? `Games played with ${shortName(duoFilter)}; plots last 30 games vs. prior history.`
                        : "All synced games (solo + group); plots last 30 games vs. prior history."
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rank Benchmark Reference */}
      <div className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-hextech-goldLight">
          <Compass className="h-4 w-4 text-hextech-gold" />
          How Rank-Calibrated Benchmarks Work ({plan.bench.label})
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
          <div className="rounded-lg bg-white/5 p-3">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Wheat className="h-3.5 w-3.5 text-amber-300" />
              Laner CS/m
            </div>
            <div className="mt-1 font-mono font-bold text-slate-100">
              {plan.bench.lanerCs.toFixed(1)}+
            </div>
          </div>
          <div className="rounded-lg bg-white/5 p-3">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Trees className="h-3.5 w-3.5 text-emerald-300" />
              Jungle CS/m
            </div>
            <div className="mt-1 font-mono font-bold text-slate-100">
              {plan.bench.jungleCs.toFixed(1)}+
            </div>
          </div>
          <div className="rounded-lg bg-white/5 p-3">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Eye className="h-3.5 w-3.5 text-hextech-blue" />
              Vision/m (Role)
            </div>
            <div className="mt-1 font-mono font-bold text-slate-100">
              {plan.mainRole === "UTILITY"
                ? `${plan.bench.supportVis.toFixed(2)}+`
                : plan.mainRole === "JUNGLE"
                  ? `${plan.bench.jungleVis.toFixed(2)}+`
                  : `${plan.bench.lanerVis.toFixed(2)}+`}
            </div>
          </div>
          <div className="rounded-lg bg-white/5 p-3">
            <div className="flex items-center gap-1.5 text-slate-400">
              <AlertTriangle className="h-3.5 w-3.5 text-hextech-red" />
              Control Wards
            </div>
            <div className="mt-1 font-mono font-bold text-slate-100">
              {plan.bench.controlWards.toFixed(1)}+/G
            </div>
          </div>
          <div className="rounded-lg bg-white/5 p-3">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Flame className="h-3.5 w-3.5 text-hextech-gold" />
              KP% Target
            </div>
            <div className="mt-1 font-mono font-bold text-slate-100">
              {plan.mainRole === "JUNGLE" || plan.mainRole === "UTILITY" ? "58%+" : "48%+"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiLineCard({
  chart,
  scopeText,
}: {
  scopeText: string;
  chart: {
    id: string;
    title: string;
    unit: string;
    recentAvg: number;
    histAvg: number;
    target: number;
    lowerIsBetter: boolean;
    digits: number;
    data: Array<{
      label: string;
      date: string;
      champion: string;
      win: boolean;
      val: number;
      roll: number;
    }>;
  };
}) {
  const onTarget = chart.lowerIsBetter
    ? chart.recentAvg <= chart.target
    : chart.recentAvg >= chart.target;
  const delta = +(chart.recentAvg - chart.histAvg).toFixed(chart.digits);
  const improved = chart.lowerIsBetter ? delta <= 0 : delta >= 0;

  return (
    <div className="rounded-xl border border-white/10 bg-black/25 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-semibold text-hextech-goldLight">
            <span>{chart.title}</span>
            <ChartInfoBadge
              formula={`Per-game ${chart.title} + 5-game rolling average. Solid green target uses your rank/role benchmark or historical baseline improvement.`}
              scope={scopeText}
            />
          </div>
          <div className="text-[11px] text-slate-400">
            Last 30:{" "}
            <span className="font-mono font-bold text-slate-100">
              {chart.recentAvg.toFixed(chart.digits)}
              {chart.unit}
            </span>{" "}
            &bull; Hist:{" "}
            <span className="font-mono text-slate-300">
              {chart.histAvg.toFixed(chart.digits)}
              {chart.unit}
            </span>{" "}
            <span className={`font-mono ${improved ? "text-emerald-300" : "text-hextech-red"}`}>
              ({delta >= 0 ? `+${delta}` : delta}
              {chart.unit})
            </span>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${onTarget ? "bg-emerald-500/20 text-emerald-300" : "bg-emerald-500/10 text-emerald-400"
            }`}
        >
          Target: {chart.lowerIsBetter ? "≤" : "≥"} {chart.target.toFixed(chart.digits)}
          {chart.unit}
        </span>
      </div>

      <div className="h-[200px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart.data} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" />
            <XAxis
              dataKey="label"
              stroke="#94A3B8"
              tick={{ fill: "#94A3B8", fontSize: 10 }}
              interval="preserveStartEnd"
            />
            <YAxis
              stroke="#94A3B8"
              tick={{ fill: "#94A3B8", fontSize: 10 }}
              domain={["auto", "auto"]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "rgba(9, 20, 40, 0.94)",
                borderColor: "#C8AA6E",
                borderRadius: "0.75rem",
                color: "#F0E6D2",
                fontSize: "12px",
              }}
              labelFormatter={(_, payload) => {
                const p = payload?.[0]?.payload as
                  | { label: string; date: string; champion: string; win: boolean }
                  | undefined;
                if (!p) return "";
                return `${p.label} (${p.date}) · ${p.champion} (${p.win ? "W" : "L"})`;
              }}
            />
            <ReferenceLine
              y={chart.histAvg}
              stroke="#94A3B8"
              strokeDasharray="4 4"
              strokeWidth={1.5}
            />
            <ReferenceLine
              y={chart.target}
              stroke="#22C55E"
              strokeWidth={2}
              label={{
                value: "Target",
                position: "insideTopRight",
                fill: "#4ADE80",
                fontSize: 10,
              }}
            />
            <Line
              type="monotone"
              dataKey="val"
              name="Game"
              stroke="#0AC8B9"
              strokeWidth={1.5}
              dot={{ r: 2, fill: "#0AC8B9" }}
              activeDot={{ r: 4 }}
            />
            <Line
              type="monotone"
              dataKey="roll"
              name="5G Avg"
              stroke="#C8AA6E"
              strokeWidth={2.2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function PipColumn({
  title,
  subtitle,
  icon,
  accentClass,
  badgeClass,
  items,
  emptyText,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  accentClass: string;
  badgeClass: string;
  items: PipItem[];
  emptyText: string;
}) {
  return (
    <div className={`rounded-xl border ${accentClass} bg-hextech-card p-5 shadow-lg`}>
      <div className="mb-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-hextech-goldLight">
          {icon}
          {title} ({items.length})
        </h3>
        <p className="text-xs text-slate-400">{subtitle}</p>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg bg-white/5 p-3 text-xs text-slate-400">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-lg border border-white/10 bg-white/5 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeClass}`}>
                  {item.category}
                </span>
                <span className="font-mono text-[11px] text-slate-300">
                  {item.metric} <span className="text-slate-500">/ {item.target}</span>
                </span>
              </div>
              <div className="mt-1.5 font-semibold text-hextech-goldLight">{item.title}</div>
              <p className="mt-1 leading-relaxed text-slate-300">{item.action}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchableChampSelect({
  options,
  value,
  allowAll = false,
  onChange,
}: {
  options: BestChampAnalysis[];
  value: string;
  allowAll?: boolean;
  onChange: (championName: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const selected = options.find((c) => c.championName === value);
  const filtered = options.filter((c) =>
    displayChampionName(c.championName).toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-hextech-bg px-2.5 py-1 text-xs font-semibold text-hextech-goldLight transition hover:border-hextech-gold/50"
      >
        {value !== "ALL" && selected ? (
          <>
            <ChampionIcon championName={selected.championName} size={18} />
            <span>
              {displayChampionName(selected.championName)} ({selected.wins}W-
              {selected.games - selected.wins}L · {(selected.rawWr * 100).toFixed(0)}%)
            </span>
          </>
        ) : (
          <span className="text-slate-200">All Champions</span>
        )}
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1.5 w-64 rounded-xl border border-hextech-gold/40 bg-hextech-bg/95 p-2 shadow-2xl backdrop-blur-xl">
          <div className="relative mb-1.5">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search champion..."
              className="w-full rounded-lg border border-white/15 bg-black/35 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-hextech-gold focus:outline-none"
            />
          </div>
          <div className="max-h-56 space-y-0.5 overflow-y-auto pr-0.5">
            {allowAll && (
              <button
                type="button"
                onClick={() => {
                  onChange("ALL");
                  setOpen(false);
                  setQuery("");
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${value === "ALL"
                    ? "bg-hextech-gold/20 text-hextech-goldLight"
                    : "text-slate-300 hover:bg-white/10"
                  }`}
              >
                <span>All Champions</span>
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="px-2 py-3 text-center text-xs text-slate-500">
                No matching champions
              </div>
            ) : (
              filtered.map((c) => {
                const active = c.championName === value;
                return (
                  <button
                    key={c.championName}
                    type="button"
                    onClick={() => {
                      onChange(c.championName);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${active
                        ? "bg-hextech-gold/20 text-hextech-goldLight"
                        : "text-slate-200 hover:bg-white/10"
                      }`}
                  >
                    <span className="flex items-center gap-2">
                      <ChampionIcon championName={c.championName} size={20} />
                      <span className="font-medium">{displayChampionName(c.championName)}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {c.wins}W-{c.games - c.wins}L ({(c.rawWr * 100).toFixed(0)}%)
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

