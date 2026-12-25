import { RiotMatchParticipant } from "./riot-api";
import { LaneRole, PlayerLeaderboardStats } from "./types";

export interface OpRoleWeights {
  kda: number;
  kp: number;
  dmg: number;
  mitigated: number;
  goldCs: number;
  obj: number;
  vis: number;
}

const OP_ROLE_WEIGHTS: Record<LaneRole, OpRoleWeights> = {
  TOP: { kda: 0.24, kp: 0.14, dmg: 0.2, mitigated: 0.08, goldCs: 0.2, obj: 0.08, vis: 0.06 },
  JUNGLE: { kda: 0.24, kp: 0.22, dmg: 0.14, mitigated: 0.06, goldCs: 0.12, obj: 0.12, vis: 0.1 },
  MIDDLE: { kda: 0.26, kp: 0.18, dmg: 0.24, mitigated: 0.02, goldCs: 0.18, obj: 0.06, vis: 0.06 },
  BOTTOM: { kda: 0.26, kp: 0.18, dmg: 0.26, mitigated: 0.02, goldCs: 0.18, obj: 0.06, vis: 0.04 },
  UTILITY: { kda: 0.24, kp: 0.26, dmg: 0.08, mitigated: 0.06, goldCs: 0.04, obj: 0.04, vis: 0.28 },
};

const DEFAULT_OP_WEIGHTS: OpRoleWeights = {
  kda: 0.25,
  kp: 0.2,
  dmg: 0.2,
  mitigated: 0.05,
  goldCs: 0.14,
  obj: 0.07,
  vis: 0.09,
};

/**
 * Computes an OP.GG-style match OP Score (0.5 - 10.0) using role-context weights
 * across KDA, Kill Participation, Champion Damage, Damage Mitigated, Gold & CS,
 * Objective/Turret Damage, Vision/min, and a death penalty.
 */
export function computeMatchOpScore(
  p: RiotMatchParticipant,
  ctx: {
    gameMinutes: number;
    teamKills: number;
    teamDamage: number;
    teamGold: number;
  }
): { opScore: number; killParticipation: number; csPerMin: number } {
  const mins = Math.max(1, ctx.gameMinutes);
  const pos = (p.teamPosition ?? "").toUpperCase() as LaneRole;
  const base = ROLE_BASELINES[pos] ?? DEFAULT_BASELINE;
  const w = OP_ROLE_WEIGHTS[pos] ?? DEFAULT_OP_WEIGHTS;

  const kda = (p.kills + p.assists) / Math.max(1, p.deaths);
  const kp =
    p.challenges?.killParticipation ??
    (ctx.teamKills > 0 ? (p.kills + p.assists) / ctx.teamKills : 0);
  const dmgShare = p.totalDamageDealtToChampions / Math.max(1, ctx.teamDamage);
  const goldShare = p.goldEarned / Math.max(1, ctx.teamGold);
  const totalCs = (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0);
  const csPerMin = totalCs / mins;
  const visPerMin = p.visionScore / mins;
  const objPerMin =
    ((p.damageDealtToObjectives ?? 0) + (p.damageDealtToTurrets ?? 0)) / mins;
  const mitPerMin = (p.damageSelfMitigated ?? 0) / mins;

  const kdaNorm = Math.min(10, (kda / base.kda) * 5.2);
  const kpNorm = Math.min(10, (kp / 0.55) * 5.5);
  const dmgNorm = Math.min(10, (dmgShare / base.dmg) * 5.2);
  const goldNorm = Math.min(10, (goldShare / base.gold) * 5.2);
  const csTarget = pos === "UTILITY" ? 1.8 : pos === "JUNGLE" ? 6.0 : 7.2;
  const csNorm = Math.min(10, (csPerMin / csTarget) * 5.2);
  const goldCsNorm = pos === "UTILITY" ? goldNorm : goldNorm * 0.55 + csNorm * 0.45;
  const visNorm = Math.min(10, (visPerMin / base.vis) * 5.2);
  const objTarget = pos === "JUNGLE" ? 850 : 450;
  const objNorm = Math.min(10, (objPerMin / objTarget) * 5.2);
  const mitNorm = Math.min(10, (mitPerMin / 700) * 5.2);

  const raw =
    kdaNorm * w.kda +
    kpNorm * w.kp +
    dmgNorm * w.dmg +
    mitNorm * w.mitigated +
    goldCsNorm * w.goldCs +
    objNorm * w.obj +
    visNorm * w.vis;

  const deathsPerMin = p.deaths / mins;
  const deathPenalty = Math.min(2.4, Math.max(0, deathsPerMin - 0.17) * 7.0);
  const winBonus = p.win ? 0.35 : 0;

  const opScore = +Math.max(0.5, Math.min(10, raw - deathPenalty + winBonus)).toFixed(1);
  return { opScore, killParticipation: kp, csPerMin };
}

export interface RoleBaseline {
  dmg: number;
  gold: number;
  vis: number;
  kills: number;
  kda: number;
}

export const ROLE_BASELINES: Record<LaneRole, RoleBaseline> = {
  TOP: { dmg: 0.24, gold: 0.21, vis: 0.85, kills: 5.5, kda: 2.8 },
  JUNGLE: { dmg: 0.2, gold: 0.2, vis: 1.1, kills: 6.0, kda: 3.4 },
  MIDDLE: { dmg: 0.26, gold: 0.22, vis: 0.9, kills: 6.5, kda: 3.2 },
  BOTTOM: { dmg: 0.27, gold: 0.23, vis: 0.85, kills: 7.0, kda: 3.4 },
  UTILITY: { dmg: 0.11, gold: 0.12, vis: 2.0, kills: 2.0, kda: 3.8 },
};

const DEFAULT_BASELINE: RoleBaseline = {
  dmg: 0.21,
  gold: 0.2,
  vis: 1.15,
  kills: 5.5,
  kda: 3.2,
};

export function getPlayerRoleBaseline(p: PlayerLeaderboardStats): RoleBaseline {
  if (!p.roleStats) return DEFAULT_BASELINE;
  let totalGames = 0;
  let dmg = 0;
  let gold = 0;
  let vis = 0;
  let kills = 0;
  let kda = 0;

  for (const role of Object.keys(ROLE_BASELINES) as LaneRole[]) {
    const g = p.roleStats[role]?.games ?? 0;
    if (g <= 0) continue;
    const base = ROLE_BASELINES[role];
    totalGames += g;
    dmg += base.dmg * g;
    gold += base.gold * g;
    vis += base.vis * g;
    kills += base.kills * g;
    kda += base.kda * g;
  }

  if (totalGames === 0) return DEFAULT_BASELINE;
  return {
    dmg: dmg / totalGames,
    gold: gold / totalGames,
    vis: vis / totalGames,
    kills: kills / totalGames,
    kda: kda / totalGames,
  };
}

/**
 * Single-role carry score (0-100) comparing performance in that role against
 * the role's baseline: 30% Gold Share, 30% KDA, 25% Damage Share, 15% Vision/Min,
 * plus a bonus for #1-on-team carry games and a penalty for int games.
 */
export function computeRoleCarryScore(
  role: LaneRole,
  stats: {
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
    avgDamageShare: number;
    avgGoldShare: number;
    avgVisionPerMin: number;
    intGames?: number;
    carryGames?: number;
    avgOpScore?: number;
  }
): number {
  const base = ROLE_BASELINES[role] ?? DEFAULT_BASELINE;
  const g = Math.max(1, stats.games);
  const kda = (stats.kills + stats.assists) / Math.max(1, stats.deaths);

  const kdaScore = Math.min(100, (kda / (base.kda * 1.6)) * 100);
  const dmgScore = Math.min(100, (stats.avgDamageShare / (base.dmg * 1.35)) * 100);
  const goldScore = Math.min(100, (stats.avgGoldShare / (base.gold * 1.25)) * 100);
  const visScore = Math.min(100, (stats.avgVisionPerMin / (base.vis * 1.4)) * 100);

  const baseScore = goldScore * 0.3 + kdaScore * 0.3 + dmgScore * 0.25 + visScore * 0.15;
  const opComponent =
    stats.avgOpScore !== undefined ? (stats.avgOpScore / 10) * 100 : baseScore;
  const blended = stats.avgOpScore !== undefined ? opComponent * 0.55 + baseScore * 0.45 : baseScore;

  const carryRate = (stats.carryGames ?? 0) / g;
  const intRate = (stats.intGames ?? 0) / g;
  const carryBonus = Math.min(12, carryRate * 20);
  const intPenalty = Math.min(12, intRate * 25);

  return +Math.max(
    0,
    Math.min(100, blended + carryBonus - intPenalty)
  ).toFixed(1);
}

export interface ComputedCarryEntry {
  riotId: string;
  killsPerGame: number;
  kda: number;
  winRate: number;
  avgRank: number;
  carryScore: number;
  ranks: {
    wr: number;
    kills: number;
    kda: number;
    dmg: number;
    gold: number;
    vis: number;
  };
}

function rankByDesc<T>(items: T[], getId: (t: T) => string, getter: (t: T) => number): Map<string, number> {
  const sorted = [...items].sort((a, b) => getter(b) - getter(a));
  const map = new Map<string, number>();
  sorted.forEach((item, idx) => {
    if (idx > 0 && Math.abs(getter(sorted[idx - 1]) - getter(item)) < 1e-9) {
      map.set(getId(item), map.get(getId(sorted[idx - 1])) ?? idx + 1);
    } else {
      map.set(getId(item), idx + 1);
    }
  });
  return map;
}

/**
 * Computes role-adjusted average ranking & Carry Score ("Sorest Back"):
 * 30% Gold Share, 30% KDA, 25% Damage Share, 15% Vision/Min.
 * Excludes win rate and does NOT penalize for int games.
 */
export function computePlayerCarryScores(
  players: PlayerLeaderboardStats[]
): Map<string, ComputedCarryEntry> {
  const active = players.filter((p) => p.gamesPlayedTogether > 0);
  const out = new Map<string, ComputedCarryEntry>();
  if (active.length === 0) return out;

  const metrics = active.map((p) => {
    const g = Math.max(1, p.gamesPlayedTogether);
    const base = getPlayerRoleBaseline(p);
    const killsPerGame = p.totalKills / g;
    const kda = (p.totalKills + p.totalAssists) / Math.max(1, p.totalDeaths);
    const winRate = p.winsTogether / g;
    return {
      riotId: p.riotId,
      killsPerGame,
      kda,
      winRate,
      killsAdj: killsPerGame / base.kills,
      kdaAdj: kda / base.kda,
      dmgAdj: p.avgDamageShare / base.dmg,
      goldAdj: p.avgGoldShare / base.gold,
      visAdj: p.avgVisionPerMin / base.vis,
    };
  });

  const wrR = rankByDesc(metrics, (m) => m.riotId, (m) => m.winRate);
  const killsR = rankByDesc(metrics, (m) => m.riotId, (m) => m.killsAdj);
  const kdaR = rankByDesc(metrics, (m) => m.riotId, (m) => m.kdaAdj);
  const dmgR = rankByDesc(metrics, (m) => m.riotId, (m) => m.dmgAdj);
  const goldR = rankByDesc(metrics, (m) => m.riotId, (m) => m.goldAdj);
  const visR = rankByDesc(metrics, (m) => m.riotId, (m) => m.visAdj);

  const n = active.length;
  for (const m of metrics) {
    const ranks = {
      wr: wrR.get(m.riotId) ?? 1,
      kills: killsR.get(m.riotId) ?? 1,
      kda: kdaR.get(m.riotId) ?? 1,
      dmg: dmgR.get(m.riotId) ?? 1,
      gold: goldR.get(m.riotId) ?? 1,
      vis: visR.get(m.riotId) ?? 1,
    };
    const avgRank =
      ranks.gold * 0.3 + ranks.kda * 0.3 + ranks.dmg * 0.25 + ranks.vis * 0.15;
    const carryScore =
      n > 1 ? +Math.max(0, Math.min(100, ((n - avgRank) / (n - 1)) * 100)).toFixed(1) : 100;

    out.set(m.riotId, {
      riotId: m.riotId,
      killsPerGame: m.killsPerGame,
      kda: m.kda,
      winRate: m.winRate,
      avgRank,
      carryScore,
      ranks,
    });
  }

  return out;
}

