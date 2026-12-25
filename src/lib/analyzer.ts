import { computeMatchOpScore, computeRoleCarryScore } from "./carryScore";
import { RiotLeagueEntry, RiotMatch, RiotMatchParticipant, RiotTimeline } from "./riot-api";
import {
  AggressivityStats,
  DuoSynergy,
  IndividualMatchEntry,
  JungleGankSummary,
  KillStealEvent,
  LaneJungleTaxStats,
  LaneRole,
  LeaderboardDataset,
  MatchPlayerSummary,
  PingStats,
  PlayerLeaderboardStats,
  RankedInfo,
  RoleStats,
  SharedMatchSummary,
  SoloDeathStats,
  SoloKillStats,
  TaxBucketStats,
  TaxGameEntry,
  VulnerabilityStats,
} from "./types";

interface RoleAccumulator {
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  damageShareSum: number;
  playerDamageSum: number;
  teamDamageSum: number;
  goldShareSum: number;
  visionPerMinSum: number;
  opScoreSum: number;
  intGames: number;
  carryGames: number;
}

interface PlayerAccumulator {
  riotId: string;
  puuid: string;
  gamesPlayedTogether: number;
  winsTogether: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  killSteals: number;
  ksDamageShareSum: number;
  mostShamelessSteal: KillStealEvent | null;
  killsStolenFromMe: number;
  stolenByBreakdown: Record<string, number>;
  stealsByQueue: Record<number, number>;
  damageShareSum: number;
  playerDamageSum: number;
  teamDamageSum: number;
  goldShareSum: number;
  visionPerMinSum: number;
  opScoreSum: number;
  kpSum: number;
  csPerMinSum: number;
  controlWardsSum: number;
  timeDeadSecondsSum: number;
  durationSecondsSum: number;
  allDurationByQueue: Record<number, number>;
  allGamesByQueue: Record<number, number>;
  allChampions: Record<string, { games: number; wins: number }>;
  allMatchHistory: IndividualMatchEntry[];
  soloKills: number;
  pings: Omit<PingStats, "totalPings" | "pingsPerGame">;
  tax: LaneJungleTaxStats;
  roles: Partial<Record<LaneRole, RoleAccumulator>>;
  jungleGanks: JungleGankSummary;
  vulnerability: VulnerabilityStats;
  soloDeaths: SoloDeathStats;
  soloKillsData: SoloKillStats;
  aggressivity: AggressivityStats;
}

function classifyRiftLane(pos?: { x: number; y: number }): "TOP" | "MIDDLE" | "BOTTOM" | null {
  if (!pos) return null;
  const { x, y } = pos;
  // Top lane (upper-left L-corridor)
  if ((x < 5000 && y > 4500) || (y > 10500 && x < 10500)) return "TOP";
  // Bot lane (lower-right L-corridor)
  if ((x > 10000 && y < 10500) || (y < 4500 && x > 4500)) return "BOTTOM";
  // Mid lane (center diagonal)
  if (
    x >= 3500 &&
    x <= 11500 &&
    y >= 3500 &&
    y <= 11500 &&
    Math.abs(x - y) <= 2200
  ) {
    return "MIDDLE";
  }
  return null;
}

function emptyTaxBucket(): TaxBucketStats {
  return {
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
    topGames: [],
  };
}

function getFrameAtMinutes(
  frames: RiotTimeline["info"]["frames"],
  minutes: number
): RiotTimeline["info"]["frames"][number] | undefined {
  if (frames.length === 0) return undefined;
  const targetMs = minutes * 60 * 1000;
  let best = frames[0];
  let bestDiff = Math.abs(best.timestamp - targetMs);
  for (const f of frames) {
    const diff = Math.abs(f.timestamp - targetMs);
    if (diff < bestDiff) {
      best = f;
      bestDiff = diff;
    }
  }
  return best;
}

function resolveStealAbility(
  entries: Array<{ spellName?: string; spellSlot?: number; amount: number }>
): { ability: string; spellName?: string } {
  if (entries.length === 0) return { ability: "Unknown" };
  // Use the last damage entry from the killer (closest to the killing blow)
  const last = entries[entries.length - 1];
  const rawName = last.spellName ?? "";
  const lower = rawName.toLowerCase();

  if (lower.includes("summonerdot")) return { ability: "Ignite", spellName: rawName };
  if (lower.includes("summonersmite")) return { ability: "Smite", spellName: rawName };
  if (lower.includes("basicattack") || lower.includes("crit")) {
    return { ability: "Auto", spellName: rawName };
  }

  switch (last.spellSlot) {
    case 0:
      return { ability: "Q", spellName: rawName || undefined };
    case 1:
      return { ability: "W", spellName: rawName || undefined };
    case 2:
      return { ability: "E", spellName: rawName || undefined };
    case 3:
      return { ability: "R", spellName: rawName || undefined };
    case 4:
    case 5:
      return { ability: "Summoner", spellName: rawName || undefined };
    default:
      return { ability: rawName ? "Item/Passive" : "Auto", spellName: rawName || undefined };
  }
}

function toRankedInfo(entries: RiotLeagueEntry[] | undefined, queueType: string): RankedInfo | undefined {
  const entry = entries?.find((e) => e.queueType === queueType);
  if (!entry) return undefined;
  return {
    tier: entry.tier,
    rank: entry.rank,
    lp: entry.leaguePoints,
    wins: entry.wins,
    losses: entry.losses,
  };
}

export interface ResolvedFriend {
  riotId: string;
  puuid: string;
}

export function analyzeMatches(params: {
  friends: ResolvedFriend[];
  matches: Array<{ match: RiotMatch; timeline: RiotTimeline }>;
  region: string;
  ksThreshold?: number;
  excludedQueueIds?: number[];
  includedQueueIds?: number[];
  ranksByPuuid?: Record<string, RiotLeagueEntry[]>;
  errors?: string[];
}): LeaderboardDataset {
  const {
    friends,
    matches,
    region,
    ksThreshold = 0.5,
    excludedQueueIds = [],
    includedQueueIds = [],
    ranksByPuuid = {},
    errors,
  } = params;
  const excludedSet = new Set(excludedQueueIds);
  const includedSet = new Set(includedQueueIds);

  const puuidToRiotId = new Map<string, string>();
  const accumulators = new Map<string, PlayerAccumulator>();

  for (const f of friends) {
    puuidToRiotId.set(f.puuid, f.riotId);
    accumulators.set(f.puuid, {
      riotId: f.riotId,
      puuid: f.puuid,
      gamesPlayedTogether: 0,
      winsTogether: 0,
      totalKills: 0,
      totalDeaths: 0,
      totalAssists: 0,
      killSteals: 0,
      ksDamageShareSum: 0,
      mostShamelessSteal: null,
      killsStolenFromMe: 0,
      stolenByBreakdown: {},
      stealsByQueue: {},
      damageShareSum: 0,
      playerDamageSum: 0,
      teamDamageSum: 0,
      goldShareSum: 0,
      visionPerMinSum: 0,
      opScoreSum: 0,
      kpSum: 0,
      csPerMinSum: 0,
      controlWardsSum: 0,
      timeDeadSecondsSum: 0,
      durationSecondsSum: 0,
      allDurationByQueue: {},
      allGamesByQueue: {},
      allChampions: {},
      allMatchHistory: [],
      soloKills: 0,
      pings: {
        enemyMissing: 0,
        danger: 0,
        onMyWay: 0,
        assistMe: 0,
        allIn: 0,
        getBack: 0,
        push: 0,
        vision: 0,
      },
      tax: {
        lanerJungleCamps: emptyTaxBucket(),
        junglerLaneMinions: emptyTaxBucket(),
      },
      roles: {},
      jungleGanks: {
        jungleGames: 0,
        TOP: { success: 0, deaths: 0 },
        MIDDLE: { success: 0, deaths: 0 },
        BOTTOM: { success: 0, deaths: 0 },
        events: [],
      },
      vulnerability: {
        lanerGames: 0,
        gankedDeaths0to14: 0,
        multiEnemyDeaths: 0,
        totalLanerDeaths: 0,
      },
      soloDeaths: {
        total: 0,
        lane0to14: 0,
        late14plus: 0,
        junglerVsJungler: 0,
        events: [],
      },
      soloKillsData: {
        total: 0,
        lane0to14: 0,
        late14plus: 0,
        junglerVsJungler: 0,
        events: [],
      },
      aggressivity: {
        diveKills: 0,
        turretDeaths: 0,
        killsUnderOwnTurret: 0,
      },
    });
  }

  const duoMap = new Map<string, DuoSynergy>();
  const recentSteals: KillStealEvent[] = [];
  const sharedMatches: SharedMatchSummary[] = [];
  let sharedMatchesCount = 0;
  let totalDurationSeconds = 0;

  const getDuo = (a: string, b: string): DuoSynergy => {
    const [playerA, playerB] = a.localeCompare(b) <= 0 ? [a, b] : [b, a];
    const key = `${playerA}|||${playerB}`;
    let entry = duoMap.get(key);
    if (!entry) {
      entry = {
        playerA,
        playerB,
        gamesTogether: 0,
        winsTogether: 0,
        winRate: 0,
        ksByAFromB: 0,
        ksByBFromA: 0,
      };
      duoMap.set(key, entry);
    }
    return entry;
  };

  for (const { match, timeline } of matches) {
    if (excludedSet.has(match.info.queueId)) continue;
    if (includedSet.size > 0 && !includedSet.has(match.info.queueId)) continue;
    const participants = match.info.participants;
    const gameMinutes = Math.max(1, match.info.gameDuration / 60);

    // Count individual games, hours, champions & full match history across ALL matches (solo + group)
    const allTeamTotals = new Map<number, { kills: number; damage: number }>();
    for (const p of participants) {
      const t = allTeamTotals.get(p.teamId) ?? { kills: 0, damage: 0 };
      t.kills += p.kills;
      t.damage += p.totalDamageDealtToChampions;
      allTeamTotals.set(p.teamId, t);
    }

    const trackedInMatch = participants.filter((p) => accumulators.has(p.puuid));
    const trackedPidSet = new Set(trackedInMatch.map((p) => p.participantId));
    const allEarlyDeaths = new Map<number, number>();
    const allLateDeaths = new Map<number, number>();
    const allEarlyJgGanks = new Map<number, number>();
    const LATE_MS = 14 * 60 * 1000;
    const framesAll = timeline?.info?.frames ?? [];
    const f15All = framesAll.length > 0 ? getFrameAtMinutes(framesAll, 15) : undefined;

    if (trackedInMatch.length > 0 && framesAll.length > 0) {
      const allByPid = new Map<number, RiotMatchParticipant>();
      for (const p of participants) allByPid.set(p.participantId, p);
      for (const frame of framesAll) {
        for (const ev of frame.events) {
          if (ev.type !== "CHAMPION_KILL") continue;
          if (ev.victimId && trackedPidSet.has(ev.victimId)) {
            if (ev.timestamp < LATE_MS) {
              allEarlyDeaths.set(ev.victimId, (allEarlyDeaths.get(ev.victimId) ?? 0) + 1);
            } else {
              allLateDeaths.set(ev.victimId, (allLateDeaths.get(ev.victimId) ?? 0) + 1);
            }
          }
          if (ev.timestamp < LATE_MS) {
            const gLane = classifyRiftLane(ev.position);
            if (gLane) {
              for (const tp of trackedInMatch) {
                if ((tp.teamPosition ?? "").toUpperCase() !== "JUNGLE") continue;
                if (ev.victimId && allByPid.get(ev.victimId)?.teamId === tp.teamId) continue;
                const participated =
                  ev.killerId === tp.participantId ||
                  (ev.assistingParticipantIds?.includes(tp.participantId) ?? false);
                if (participated) {
                  allEarlyJgGanks.set(tp.participantId, (allEarlyJgGanks.get(tp.participantId) ?? 0) + 1);
                }
              }
            }
          }
        }
      }
    }

    for (const p of participants) {
      const acc = accumulators.get(p.puuid);
      if (acc) {
        acc.allDurationByQueue[match.info.queueId] =
          (acc.allDurationByQueue[match.info.queueId] ?? 0) + match.info.gameDuration;
        acc.allGamesByQueue[match.info.queueId] =
          (acc.allGamesByQueue[match.info.queueId] ?? 0) + 1;
        const cs = acc.allChampions[p.championName] ?? { games: 0, wins: 0 };
        cs.games += 1;
        if (p.win) cs.wins += 1;
        acc.allChampions[p.championName] = cs;

        const tTot = allTeamTotals.get(p.teamId) ?? { kills: 0, damage: 1 };
        const dmgShareAll = p.totalDamageDealtToChampions / Math.max(1, tTot.damage);
        const kpAll =
          p.challenges?.killParticipation ??
          (tTot.kills > 0 ? (p.kills + p.assists) / tTot.kills : 0);
        const totalCsAll = (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0);
        const csPerMinAll = totalCsAll / gameMinutes;
        const posUp = (p.teamPosition ?? "").toUpperCase();
        const validPosAll =
          posUp === "TOP" ||
          posUp === "JUNGLE" ||
          posUp === "MIDDLE" ||
          posUp === "BOTTOM" ||
          posUp === "UTILITY"
            ? (posUp as LaneRole)
            : undefined;
        const kdaAll = (p.kills + p.assists) / Math.max(1, p.deaths);
        const isIntAll =
          (p.deaths >= 7 && kdaAll < 1.35) ||
          (p.deaths >= 5 && kdaAll < 0.85) ||
          (dmgShareAll < 0.1 && p.deaths >= 5 && kdaAll < 1.5);
        const pidStr = String(p.participantId);
        const pFrame15 = f15All?.participantFrames?.[pidStr];
        const csAt15All = pFrame15
          ? (pFrame15.minionsKilled ?? 0) + (pFrame15.jungleMinionsKilled ?? 0)
          : Math.round(csPerMinAll * Math.min(15, gameMinutes));
        const earlyJgAll =
          posUp !== "JUNGLE" && pFrame15 ? pFrame15.jungleMinionsKilled ?? 0 : undefined;
        const squadTeammates = participants
          .filter(
            (tp) => tp.teamId === p.teamId && tp.puuid !== p.puuid && puuidToRiotId.has(tp.puuid)
          )
          .map((tp) => puuidToRiotId.get(tp.puuid)!);

        acc.allMatchHistory.push({
          matchId: match.metadata.matchId,
          gameCreation: match.info.gameCreation,
          gameDuration: match.info.gameDuration,
          queueId: match.info.queueId,
          win: p.win,
          championName: p.championName,
          teamPosition: validPosAll,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          damageShare: dmgShareAll,
          visionScore: p.visionScore,
          killParticipation: kpAll,
          csPerMin: +csPerMinAll.toFixed(1),
          csAt15: csAt15All,
          earlyDeaths0to14: allEarlyDeaths.get(p.participantId) ?? 0,
          lateDeaths14plus: allLateDeaths.get(p.participantId) ?? 0,
          earlyTeamJgCamps: earlyJgAll,
          earlyJungleGanks: posUp === "JUNGLE" ? allEarlyJgGanks.get(p.participantId) ?? 0 : undefined,
          isInt: isIntAll,
          squadTeammates,
        });
      }
    }

    // Group friends by teamId in this match
    const teamFriends = new Map<number, RiotMatchParticipant[]>();
    for (const p of participants) {
      if (puuidToRiotId.has(p.puuid)) {
        const arr = teamFriends.get(p.teamId) ?? [];
        arr.push(p);
        teamFriends.set(p.teamId, arr);
      }
    }

    // Only consider teams with at least 2 friends playing together
    const qualifyingTeams = Array.from(teamFriends.entries()).filter(([, list]) => list.length >= 2);
    if (qualifyingTeams.length === 0) continue;
    sharedMatchesCount++;
    totalDurationSeconds += match.info.gameDuration;

    // Build participantId -> participant lookup
    const byParticipantId = new Map<number, RiotMatchParticipant>();
    const teamTotals = new Map<number, { kills: number; damage: number; gold: number }>();

    for (const p of participants) {
      byParticipantId.set(p.participantId, p);
      const totals = teamTotals.get(p.teamId) ?? { kills: 0, damage: 0, gold: 0 };
      totals.kills += p.kills;
      totals.damage += p.totalDamageDealtToChampions;
      totals.gold += p.goldEarned;
      teamTotals.set(p.teamId, totals);
    }

    // Score all 10 players in the match with OP.GG-style OP Score (0.5 - 10.0) and rank 1..10
    const opByPuuid = new Map<
      string,
      { opScore: number; opRank: number; killParticipation: number; csPerMin: number }
    >();
    const scoredParticipants = participants
      .map((tp) => {
        const tTot = teamTotals.get(tp.teamId) ?? { kills: 0, damage: 1, gold: 1 };
        const res = computeMatchOpScore(tp, {
          gameMinutes,
          teamKills: tTot.kills,
          teamDamage: tTot.damage,
          teamGold: tTot.gold,
        });
        return { tp, ...res };
      })
      .sort((a, b) => b.opScore - a.opScore);

    scoredParticipants.forEach((entry, idx) => {
      opByPuuid.set(entry.tp.puuid, {
        opScore: entry.opScore,
        opRank: idx + 1,
        killParticipation: entry.killParticipation,
        csPerMin: entry.csPerMin,
      });
    });

    const qualifyingTeamIds = new Set<number>();
    const matchSummaryByTeam = new Map<number, SharedMatchSummary>();

    for (const [teamId, squad] of qualifyingTeams) {
      qualifyingTeamIds.add(teamId);
      const totals = teamTotals.get(teamId) ?? { kills: 0, damage: 1, gold: 1 };
      const matchPlayers: MatchPlayerSummary[] = [];

      // Identify #1 player (MVP / ACE) on this team by OP Score
      const teamRoster = participants.filter((tp) => tp.teamId === teamId);
      let mvpPuuid: string | null = null;
      let bestTeamOp = -1;
      for (const tp of teamRoster) {
        const tpOp = opByPuuid.get(tp.puuid)?.opScore ?? 0;
        if (tpOp > bestTeamOp) {
          bestTeamOp = tpOp;
          mvpPuuid = tp.puuid;
        }
      }

      // Track enemy kills on this team from timeline:
      // - soloDeathsByPid: solo deaths (0 assists) — players dying solo 3+ times cannot have ints negated
      // - enemyKillMap: total vs late-game (14m+) kills by each enemy so only late deaths to teammate-fed enemies negate
      const LATE_GAME_MS = 14 * 60 * 1000;
      const teamPidSet = new Set(teamRoster.map((tp) => tp.participantId));
      const soloDeathsByPid = new Map<number, number>();
      const earlyDeathsByPid = new Map<number, number>();
      const lateDeathsByPid = new Map<number, number>();
      const enemyKillMap = new Map<
        number,
        {
          totalOnTeam: number;
          onVictimTotal: Map<number, number>;
          onVictimLate: Map<number, number>;
        }
      >();
      for (const frame of timeline.info.frames) {
        for (const ev of frame.events) {
          if (
            ev.type === "CHAMPION_KILL" &&
            ev.killerId &&
            ev.killerId > 0 &&
            ev.victimId &&
            teamPidSet.has(ev.victimId) &&
            !teamPidSet.has(ev.killerId)
          ) {
            if (ev.timestamp < LATE_GAME_MS) {
              earlyDeathsByPid.set(ev.victimId, (earlyDeathsByPid.get(ev.victimId) ?? 0) + 1);
            } else {
              lateDeathsByPid.set(ev.victimId, (lateDeathsByPid.get(ev.victimId) ?? 0) + 1);
            }
            if ((ev.assistingParticipantIds?.length ?? 0) === 0) {
              soloDeathsByPid.set(ev.victimId, (soloDeathsByPid.get(ev.victimId) ?? 0) + 1);
            }
            const entry = enemyKillMap.get(ev.killerId) ?? {
              totalOnTeam: 0,
              onVictimTotal: new Map<number, number>(),
              onVictimLate: new Map<number, number>(),
            };
            entry.totalOnTeam += 1;
            entry.onVictimTotal.set(ev.victimId, (entry.onVictimTotal.get(ev.victimId) ?? 0) + 1);
            if (ev.timestamp >= LATE_GAME_MS) {
              entry.onVictimLate.set(ev.victimId, (entry.onVictimLate.get(ev.victimId) ?? 0) + 1);
            }
            enemyKillMap.set(ev.killerId, entry);
          }
        }
      }
      const maxTeamDeaths = Math.max(...teamRoster.map((tp) => tp.deaths), 0);

      for (const p of squad) {
        const acc = accumulators.get(p.puuid);
        if (!acc) continue;
        const dmgShare = p.totalDamageDealtToChampions / Math.max(1, totals.damage);
        const goldShare = p.goldEarned / Math.max(1, totals.gold);
        const pOp = opByPuuid.get(p.puuid) ?? {
          opScore: 5,
          opRank: 5,
          killParticipation: 0,
          csPerMin: 0,
        };
        const pKda = (p.kills + p.assists) / Math.max(1, p.deaths);
        let pIsInt =
          pOp.opScore < 3.6 ||
          (((p.deaths >= 7 && pKda < 1.35) ||
            (p.deaths >= 5 && pKda < 0.85) ||
            (dmgShare < 0.1 && p.deaths >= 5 && pKda < 1.5)) &&
            pOp.opScore < 4.8);
        const pSoloDeaths = soloDeathsByPid.get(p.participantId) ?? 0;
        if (pIsInt && pSoloDeaths < 3) {
          let lateDeathsToFedEnemy = 0;
          for (const [, kStats] of enemyKillMap) {
            const killsOnMeTotal = kStats.onVictimTotal.get(p.participantId) ?? 0;
            const killsOnMeLate = kStats.onVictimLate.get(p.participantId) ?? 0;
            if (killsOnMeLate <= 0) continue;
            const killsOnTeammates = kStats.totalOnTeam - killsOnMeTotal;
            if (killsOnTeammates >= 4 && killsOnTeammates > killsOnMeTotal) {
              lateDeathsToFedEnemy += killsOnMeLate;
            }
          }
          if (
            lateDeathsToFedEnemy >= Math.ceil(p.deaths * 0.45) ||
            (lateDeathsToFedEnemy >= 3 && maxTeamDeaths > p.deaths)
          ) {
            pIsInt = false;
          }
        }
        acc.gamesPlayedTogether += 1;
        if (p.win) acc.winsTogether += 1;
        acc.totalKills += p.kills;
        acc.totalDeaths += p.deaths;
        acc.totalAssists += p.assists;
        acc.damageShareSum += dmgShare;
        acc.playerDamageSum += p.totalDamageDealtToChampions;
        acc.teamDamageSum += totals.damage;
        acc.goldShareSum += goldShare;
        acc.visionPerMinSum += p.visionScore / gameMinutes;
        acc.opScoreSum += pOp.opScore;
        acc.kpSum += pOp.killParticipation;
        acc.csPerMinSum += pOp.csPerMin;
        acc.controlWardsSum += p.visionWardsBoughtInGame;
        acc.timeDeadSecondsSum += p.totalTimeSpentDead;
        acc.durationSecondsSum += match.info.gameDuration;
        acc.soloKills += p.challenges?.soloKills ?? 0;
        acc.aggressivity.diveKills += p.challenges?.killsNearEnemyTurret ?? 0;
        acc.aggressivity.killsUnderOwnTurret += p.challenges?.killsUnderOwnTurret ?? 0;
        acc.pings.enemyMissing += p.enemyMissingPings ?? 0;
        acc.pings.danger += p.dangerPings ?? 0;
        acc.pings.onMyWay += p.onMyWayPings ?? 0;
        acc.pings.assistMe += p.assistMePings ?? 0;
        acc.pings.allIn += p.allInPings ?? 0;
        acc.pings.getBack += p.getBackPings ?? 0;
        acc.pings.push += p.pushPings ?? 0;
        acc.pings.vision +=
          (p.needVisionPings ?? 0) +
          (p.enemyVisionPings ?? 0) +
          (p.visionClearedPings ?? 0);

        const pos = (p.teamPosition ?? "").toUpperCase();
        if (
          pos === "TOP" ||
          pos === "JUNGLE" ||
          pos === "MIDDLE" ||
          pos === "BOTTOM" ||
          pos === "UTILITY"
        ) {
          const rAcc = acc.roles[pos] ?? {
            games: 0,
            wins: 0,
            kills: 0,
            deaths: 0,
            assists: 0,
            damageShareSum: 0,
            playerDamageSum: 0,
            teamDamageSum: 0,
            goldShareSum: 0,
            visionPerMinSum: 0,
            opScoreSum: 0,
            intGames: 0,
            carryGames: 0,
          };
          rAcc.games += 1;
          if (p.win) rAcc.wins += 1;
          rAcc.kills += p.kills;
          rAcc.deaths += p.deaths;
          rAcc.assists += p.assists;
          rAcc.damageShareSum += dmgShare;
          rAcc.playerDamageSum += p.totalDamageDealtToChampions;
          rAcc.teamDamageSum += totals.damage;
          rAcc.goldShareSum += goldShare;
          rAcc.visionPerMinSum += p.visionScore / gameMinutes;
          rAcc.opScoreSum += pOp.opScore;
          if (pIsInt) rAcc.intGames += 1;
          if (p.puuid === mvpPuuid && !pIsInt) rAcc.carryGames += 1;
          acc.roles[pos] = rAcc;
          if (pos === "JUNGLE") {
            acc.jungleGanks.jungleGames += 1;
          } else {
            acc.vulnerability.lanerGames += 1;
            acc.vulnerability.totalLanerDeaths += p.deaths;
            acc.tax.lanerJungleCamps.alliedJungle =
              (acc.tax.lanerJungleCamps.alliedJungle ?? 0) +
              (p.challenges?.alliedJungleMonsterKills ?? 0);
            acc.tax.lanerJungleCamps.enemyJungle =
              (acc.tax.lanerJungleCamps.enemyJungle ?? 0) +
              (p.challenges?.enemyJungleMonsterKills ?? 0);
          }
        }

        const posRaw = (p.teamPosition ?? "").toUpperCase();
        const validPos =
          posRaw === "TOP" ||
            posRaw === "JUNGLE" ||
            posRaw === "MIDDLE" ||
            posRaw === "BOTTOM" ||
            posRaw === "UTILITY"
            ? (posRaw as LaneRole)
            : undefined;

        matchPlayers.push({
          riotId: acc.riotId,
          championName: p.championName,
          teamPosition: validPos,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          killSteals: 0,
          stolenFromMe: 0,
          damageShare: dmgShare,
          goldShare,
          visionScore: p.visionScore,
          opScore: pOp.opScore,
          opRank: pOp.opRank,
          killParticipation: pOp.killParticipation,
          csPerMin: pOp.csPerMin,
          earlyDeaths0to14: earlyDeathsByPid.get(p.participantId) ?? 0,
          lateDeaths14plus: lateDeathsByPid.get(p.participantId) ?? 0,
          earlyJungleGanks: posRaw === "JUNGLE" ? 0 : undefined,
          isInt: pIsInt,
        });
      }

      matchSummaryByTeam.set(teamId, {
        matchId: match.metadata.matchId,
        gameCreation: match.info.gameCreation,
        gameDuration: match.info.gameDuration,
        queueId: match.info.queueId,
        win: squad[0]?.win ?? false,
        players: matchPlayers,
        steals: [],
      });

      // Compute 5m / 10m / 15m / 15-25m / 25m+ Lane & Jungle CS tax from timeline frames
      const frames = timeline.info.frames;
      if (frames.length > 0) {
        const f5 = getFrameAtMinutes(frames, 5);
        const f10 = getFrameAtMinutes(frames, 10);
        const f15 = getFrameAtMinutes(frames, 15);
        const f25 = getFrameAtMinutes(frames, 25);
        const fEnd = frames[frames.length - 1];

        for (const p of squad) {
          const pos = (p.teamPosition ?? "").toUpperCase();
          if (!["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].includes(pos)) continue;
          const acc = accumulators.get(p.puuid);
          if (!acc) continue;

          const pidKey = String(p.participantId);
          const readCs = (
            frame: RiotTimeline["info"]["frames"][number] | undefined,
            field: "minionsKilled" | "jungleMinionsKilled"
          ) => frame?.participantFrames?.[pidKey]?.[field] ?? 0;

          const mpSummary = matchPlayers.find((mp) => mp.riotId === acc.riotId);
          if (mpSummary) {
            mpSummary.csAt15 = readCs(f15, "minionsKilled") + readCs(f15, "jungleMinionsKilled");
            if (pos !== "JUNGLE") {
              mpSummary.earlyTeamJgCamps = readCs(f15, "jungleMinionsKilled");
            }
          }

          if (pos === "JUNGLE") {
            const c5 = readCs(f5, "minionsKilled");
            const c10 = Math.max(c5, readCs(f10, "minionsKilled"));
            const c15 = Math.max(c10, readCs(f15, "minionsKilled"));
            const c25 = Math.max(c15, readCs(f25, "minionsKilled"));
            const cEnd = Math.max(c25, readCs(fEnd, "minionsKilled"));
            acc.tax.junglerLaneMinions.gamesInRole += 1;
            acc.tax.junglerLaneMinions.at5m += c5;
            acc.tax.junglerLaneMinions.at10m += c10 - c5;
            acc.tax.junglerLaneMinions.at15m += c15 - c10;
            acc.tax.junglerLaneMinions.at25m = (acc.tax.junglerLaneMinions.at25m ?? 0) + (c25 - c15);
            acc.tax.junglerLaneMinions.after25m = (acc.tax.junglerLaneMinions.after25m ?? 0) + (cEnd - c25);
            acc.tax.junglerLaneMinions.after15m += cEnd - c15;
            acc.tax.junglerLaneMinions.total += cEnd;
            if (cEnd > 0) {
              (acc.tax.junglerLaneMinions.topGames ??= []).push({
                matchId: match.metadata.matchId,
                queueId: match.info.queueId,
                championName: p.championName,
                role: pos,
                gameCreation: match.info.gameCreation,
                gameDuration: match.info.gameDuration,
                win: p.win,
                at5m: c5,
                at10m: c10 - c5,
                at15m: c15 - c10,
                at25m: c25 - c15,
                after25m: cEnd - c25,
                total: cEnd,
              });
            }
          } else {
            const c5 = readCs(f5, "jungleMinionsKilled");
            const c10 = Math.max(c5, readCs(f10, "jungleMinionsKilled"));
            const c15 = Math.max(c10, readCs(f15, "jungleMinionsKilled"));
            const c25 = Math.max(c15, readCs(f25, "jungleMinionsKilled"));
            const cEnd = Math.max(c25, readCs(fEnd, "jungleMinionsKilled"));
            acc.tax.lanerJungleCamps.gamesInRole += 1;
            acc.tax.lanerJungleCamps.at5m += c5;
            acc.tax.lanerJungleCamps.at10m += c10 - c5;
            acc.tax.lanerJungleCamps.at15m += c15 - c10;
            acc.tax.lanerJungleCamps.at25m = (acc.tax.lanerJungleCamps.at25m ?? 0) + (c25 - c15);
            acc.tax.lanerJungleCamps.after25m = (acc.tax.lanerJungleCamps.after25m ?? 0) + (cEnd - c25);
            acc.tax.lanerJungleCamps.after15m += cEnd - c15;
            acc.tax.lanerJungleCamps.total += cEnd;
            if (cEnd > 0) {
              (acc.tax.lanerJungleCamps.topGames ??= []).push({
                matchId: match.metadata.matchId,
                queueId: match.info.queueId,
                championName: p.championName,
                role: pos,
                gameCreation: match.info.gameCreation,
                gameDuration: match.info.gameDuration,
                win: p.win,
                at5m: c5,
                at10m: c10 - c5,
                at15m: c15 - c10,
                at25m: c25 - c15,
                after25m: cEnd - c25,
                total: cEnd,
                alliedJungle: p.challenges?.alliedJungleMonsterKills ?? 0,
                enemyJungle: p.challenges?.enemyJungleMonsterKills ?? 0,
              });
            }
          }
        }
      }

      // Record duo games together
      for (let i = 0; i < squad.length; i++) {
        for (let j = i + 1; j < squad.length; j++) {
          const rA = puuidToRiotId.get(squad[i].puuid)!;
          const rB = puuidToRiotId.get(squad[j].puuid)!;
          const duo = getDuo(rA, rB);
          duo.gamesTogether += 1;
          if (squad[i].win) duo.winsTogether += 1;
        }
      }
    }

    // Scan timeline CHAMPION_KILL events for Kill Steals & Jungler Ganks (0-14m)
    const GANK_WINDOW_MS = 14 * 60 * 1000;
    const junglerSquad = qualifyingTeams
      .flatMap(([, list]) => list)
      .filter((p) => (p.teamPosition ?? "").toUpperCase() === "JUNGLE");

    for (const frame of timeline.info.frames) {
      for (const ev of frame.events) {
        if (ev.type !== "CHAMPION_KILL") continue;

        // Track 1v1 Solo Kills when a friend gets a pure solo kill (0 allied assists)
        if (ev.killerId && ev.victimId) {
          const killerP = byParticipantId.get(ev.killerId);
          const victimP = byParticipantId.get(ev.victimId);
          const assists = ev.assistingParticipantIds ?? [];
          if (
            killerP &&
            victimP &&
            puuidToRiotId.has(killerP.puuid) &&
            qualifyingTeamIds.has(killerP.teamId) &&
            victimP.teamId !== killerP.teamId &&
            assists.length === 0
          ) {
            const kAcc = accumulators.get(killerP.puuid);
            if (kAcc) {
              const kPos = (killerP.teamPosition ?? "").toUpperCase();
              const vPos = (victimP.teamPosition ?? "").toUpperCase();
              const isJglVsJgl = kPos === "JUNGLE" && vPos === "JUNGLE";
              kAcc.soloKillsData.total += 1;
              if (ev.timestamp <= GANK_WINDOW_MS) {
                kAcc.soloKillsData.lane0to14 += 1;
              } else {
                kAcc.soloKillsData.late14plus += 1;
              }
              if (isJglVsJgl) {
                kAcc.soloKillsData.junglerVsJungler += 1;
              }
              kAcc.soloKillsData.events.push({
                matchId: match.metadata.matchId,
                queueId: match.info.queueId,
                timestampMs: ev.timestamp,
                killerChampion: killerP.championName,
                victimChampion: victimP.championName,
                killerRole: kPos || undefined,
                victimRole: vPos || undefined,
                isJungleVsJungle: isJglVsJgl,
              });
            }
          }
        }

        // Track Laner Vulnerability & 1v1 Solo Deaths when a friend dies
        if (ev.victimId) {
          const victimP = byParticipantId.get(ev.victimId);
          if (victimP && puuidToRiotId.has(victimP.puuid) && qualifyingTeamIds.has(victimP.teamId)) {
            const vAcc = accumulators.get(victimP.puuid);
            const killerP = ev.killerId ? byParticipantId.get(ev.killerId) : undefined;
            const assists = ev.assistingParticipantIds ?? [];
            const vPos = (victimP.teamPosition ?? "").toUpperCase();
            const kPos = (killerP?.teamPosition ?? "").toUpperCase();

            if (vAcc) {
              // 0) Turret Dive Deaths (died while taking TOWER damage)
              const tookTurretDamage = (ev.victimDamageReceived ?? []).some(
                (d) =>
                  d.type === "TOWER" ||
                  (d.name ?? "").toLowerCase().includes("turret")
              );
              if (tookTurretDamage) {
                vAcc.aggressivity.turretDeaths += 1;
              }

              // 1) Laner Vulnerability (only when playing TOP/MIDDLE/BOTTOM/UTILITY)
              if (["TOP", "MIDDLE", "BOTTOM", "UTILITY"].includes(vPos)) {
                if (assists.length >= 1) {
                  vAcc.vulnerability.multiEnemyDeaths += 1;
                }
                if (ev.timestamp <= GANK_WINDOW_MS) {
                  const involvedIds = [ev.killerId, ...assists].filter(
                    (id): id is number => typeof id === "number"
                  );
                  const enemyJunglerInvolved = involvedIds.some((pid) => {
                    const ep = byParticipantId.get(pid);
                    return ep && ep.teamId !== victimP.teamId && (ep.teamPosition ?? "").toUpperCase() === "JUNGLE";
                  });
                  if (enemyJunglerInvolved) {
                    vAcc.vulnerability.gankedDeaths0to14 += 1;
                  }
                }
              }

              // 2) 1v1 Solo Deaths (0 enemy assists & killed by an enemy champion)
              if (assists.length === 0 && killerP && killerP.teamId !== victimP.teamId) {
                const isJglVsJgl = vPos === "JUNGLE" && kPos === "JUNGLE";
                vAcc.soloDeaths.total += 1;
                if (ev.timestamp <= GANK_WINDOW_MS) {
                  vAcc.soloDeaths.lane0to14 += 1;
                } else {
                  vAcc.soloDeaths.late14plus += 1;
                }
                if (isJglVsJgl) {
                  vAcc.soloDeaths.junglerVsJungler += 1;
                }
                vAcc.soloDeaths.events.push({
                  matchId: match.metadata.matchId,
                  queueId: match.info.queueId,
                  timestampMs: ev.timestamp,
                  victimChampion: victimP.championName,
                  killerChampion: killerP.championName,
                  victimRole: vPos || undefined,
                  killerRole: kPos || undefined,
                  isJungleVsJungle: isJglVsJgl,
                });
              }
            }
          }
        }

        // Track 0-14m Jungler lane ganks (success vs death)
        if (ev.timestamp <= GANK_WINDOW_MS && junglerSquad.length > 0) {
          const gankLane = classifyRiftLane(ev.position);
          if (gankLane) {
            for (const jg of junglerSquad) {
              const jgAcc = accumulators.get(jg.puuid);
              if (!jgAcc) continue;
              const gotKillOrAssist =
                ev.killerId === jg.participantId ||
                (ev.assistingParticipantIds?.includes(jg.participantId) ?? false);
              const diedInGank = ev.victimId === jg.participantId;

              if (gotKillOrAssist) {
                jgAcc.jungleGanks[gankLane].success += 1;
                const jgSummary = matchSummaryByTeam
                  .get(jg.teamId)
                  ?.players.find((mp) => mp.riotId === jgAcc.riotId);
                if (jgSummary) {
                  jgSummary.earlyJungleGanks = (jgSummary.earlyJungleGanks ?? 0) + 1;
                }
                const victim = ev.victimId ? byParticipantId.get(ev.victimId) : undefined;
                jgAcc.jungleGanks.events.push({
                  matchId: match.metadata.matchId,
                  queueId: match.info.queueId,
                  timestampMs: ev.timestamp,
                  lane: gankLane,
                  outcome: "success",
                  championName: jg.championName,
                  targetChampion: victim?.championName ?? "Unknown",
                });
              } else if (diedInGank) {
                jgAcc.jungleGanks[gankLane].deaths += 1;
                const killerP = ev.killerId ? byParticipantId.get(ev.killerId) : undefined;
                jgAcc.jungleGanks.events.push({
                  matchId: match.metadata.matchId,
                  queueId: match.info.queueId,
                  timestampMs: ev.timestamp,
                  lane: gankLane,
                  outcome: "death",
                  championName: jg.championName,
                  targetChampion: killerP?.championName ?? "Unknown",
                });
              }
            }
          }
        }

        if (!ev.killerId || !ev.victimDamageReceived?.length) {
          continue;
        }

        const killer = byParticipantId.get(ev.killerId);
        if (!killer) continue;
        if (!killer || !puuidToRiotId.has(killer.puuid) || !qualifyingTeamIds.has(killer.teamId)) {
          continue;
        }

        // Aggregate damage dealt by each teammate of the killer
        const teammateDamage = new Map<number, number>();
        const killerSpellEntries: Array<{ spellName?: string; spellSlot?: number; amount: number }> = [];
        let totalTeammateDamage = 0;

        for (const dmg of ev.victimDamageReceived) {
          if (!dmg.participantId) continue;
          const dealer = byParticipantId.get(dmg.participantId);
          if (!dealer || dealer.teamId !== killer.teamId) continue;
          const amount = (dmg.magicDamage || 0) + (dmg.physicalDamage || 0) + (dmg.trueDamage || 0);
          if (amount <= 0) continue;
          teammateDamage.set(dealer.participantId, (teammateDamage.get(dealer.participantId) ?? 0) + amount);
          totalTeammateDamage += amount;
          if (dealer.participantId === killer.participantId) {
            killerSpellEntries.push({
              spellName: dmg.spellName,
              spellSlot: dmg.spellSlot,
              amount,
            });
          }
        }

        if (totalTeammateDamage <= 0) continue;

        const contributors = teammateDamage.size;
        if (contributors < 2) continue;

        const killerDamage = teammateDamage.get(killer.participantId) ?? 0;
        const killerDamageShare = killerDamage / totalTeammateDamage;
        const effectiveThreshold = ksThreshold / contributors;

        if (killerDamageShare > effectiveThreshold) continue;

        // Find the friend on the same team who dealt the most damage (the "victim" of the KS)
        let topFriendDealer: RiotMatchParticipant | null = null;
        let topFriendDamage = 0;

        for (const [pid, dmg] of teammateDamage.entries()) {
          if (pid === killer.participantId) continue;
          const candidate = byParticipantId.get(pid);
          if (!candidate || !puuidToRiotId.has(candidate.puuid)) continue;
          if (dmg > topFriendDamage) {
            topFriendDamage = dmg;
            topFriendDealer = candidate;
          }
        }

        if (!topFriendDealer) continue;
        if ((topFriendDealer.teamPosition ?? "").toUpperCase() === "UTILITY") continue;

        const killerRiotId = puuidToRiotId.get(killer.puuid)!;
        const victimFromRiotId = puuidToRiotId.get(topFriendDealer.puuid)!;
        const enemy = ev.victimId ? byParticipantId.get(ev.victimId) : undefined;
        const { ability, spellName } = resolveStealAbility(killerSpellEntries);
        const igniteUsed = killerSpellEntries.some((e) =>
          (e.spellName ?? "").toLowerCase().includes("summonerdot")
        );

        const stealEvent: KillStealEvent = {
          matchId: match.metadata.matchId,
          gameCreation: match.info.gameCreation,
          queueId: match.info.queueId,
          timestampMs: ev.timestamp,
          killer: killerRiotId,
          killerChampion: killer.championName,
          victimFrom: victimFromRiotId,
          victimFromChampion: topFriendDealer.championName,
          enemyChampion: enemy?.championName ?? "Unknown",
          killerDamage: Math.round(killerDamage),
          totalTeammateDamage: Math.round(totalTeammateDamage),
          killerDamageShare,
          stealAbility: ability,
          stealSpellName: spellName,
          igniteUsed,
        };

        recentSteals.push(stealEvent);

        const killerAcc = accumulators.get(killer.puuid)!;
        killerAcc.killSteals += 1;
        killerAcc.ksDamageShareSum += killerDamageShare;
        killerAcc.stealsByQueue[match.info.queueId] =
          (killerAcc.stealsByQueue[match.info.queueId] ?? 0) + 1;
        if (
          !killerAcc.mostShamelessSteal ||
          killerDamageShare < killerAcc.mostShamelessSteal.killerDamageShare
        ) {
          killerAcc.mostShamelessSteal = stealEvent;
        }

        const victimAcc = accumulators.get(topFriendDealer.puuid)!;
        victimAcc.killsStolenFromMe += 1;
        victimAcc.stolenByBreakdown[killerRiotId] =
          (victimAcc.stolenByBreakdown[killerRiotId] ?? 0) + 1;

        const duo = getDuo(killerRiotId, victimFromRiotId);
        if (duo.playerA === killerRiotId) {
          duo.ksByAFromB += 1;
        } else {
          duo.ksByBFromA += 1;
        }

        const teamSummary = matchSummaryByTeam.get(killer.teamId);
        if (teamSummary) {
          teamSummary.steals.push(stealEvent);
          const kp = teamSummary.players.find((mp) => mp.riotId === killerRiotId);
          if (kp) kp.killSteals += 1;
          const vp = teamSummary.players.find((mp) => mp.riotId === victimFromRiotId);
          if (vp) vp.stolenFromMe += 1;
        }
      }
    }

    for (const summary of matchSummaryByTeam.values()) {
      sharedMatches.push(summary);
    }
  }

  const players: PlayerLeaderboardStats[] = Array.from(accumulators.values()).map((acc) => {
    const games = Math.max(1, acc.gamesPlayedTogether);
    return {
      riotId: acc.riotId,
      puuid: acc.puuid,
      gamesPlayedTogether: acc.gamesPlayedTogether,
      winsTogether: acc.winsTogether,
      totalKills: acc.totalKills,
      totalDeaths: acc.totalDeaths,
      totalAssists: acc.totalAssists,
      killSteals: acc.killSteals,
      ksRate: acc.totalKills > 0 ? acc.killSteals / acc.totalKills : 0,
      ksTakedownRate:
        acc.totalKills + acc.totalAssists > 0
          ? acc.killSteals / (acc.totalKills + acc.totalAssists)
          : 0,
      ksPerGame: acc.gamesPlayedTogether > 0 ? acc.killSteals / games : 0,
      avgKsDamageShare: acc.killSteals > 0 ? acc.ksDamageShareSum / acc.killSteals : 0,
      mostShamelessSteal: acc.mostShamelessSteal,
      killsStolenFromMe: acc.killsStolenFromMe,
      stolenByBreakdown: acc.stolenByBreakdown,
      stealsByQueue: acc.stealsByQueue,
      avgDamageShare:
        acc.teamDamageSum > 0
          ? acc.playerDamageSum / acc.teamDamageSum
          : acc.gamesPlayedTogether > 0
            ? acc.damageShareSum / games
            : 0,
      avgGoldShare: acc.gamesPlayedTogether > 0 ? acc.goldShareSum / games : 0,
      avgVisionPerMin: acc.gamesPlayedTogether > 0 ? acc.visionPerMinSum / games : 0,
      avgOpScore: acc.gamesPlayedTogether > 0 ? +(acc.opScoreSum / games).toFixed(1) : 0,
      avgKillParticipation: acc.gamesPlayedTogether > 0 ? acc.kpSum / games : 0,
      avgCsPerMin: acc.gamesPlayedTogether > 0 ? +(acc.csPerMinSum / games).toFixed(1) : 0,
      controlWardsPerGame: acc.gamesPlayedTogether > 0 ? acc.controlWardsSum / games : 0,
      timeDeadMinutes: Math.round(acc.timeDeadSecondsSum / 60),
      soloKills: acc.soloKills,
      hoursPlayed: +(
        Object.values(acc.allDurationByQueue).reduce((s, sec) => s + sec, 0) / 3600
      ).toFixed(1),
      allHoursByQueue: Object.fromEntries(
        Object.entries(acc.allDurationByQueue).map(([q, sec]) => [
          Number(q),
          +(sec / 3600).toFixed(2),
        ])
      ),
      allGamesByQueue: acc.allGamesByQueue,
      championStats: acc.allChampions,
      allMatchHistory: acc.allMatchHistory,
      pings: (() => {
        const totalPings =
          acc.pings.enemyMissing +
          acc.pings.danger +
          acc.pings.onMyWay +
          acc.pings.assistMe +
          acc.pings.allIn +
          acc.pings.getBack +
          acc.pings.push +
          acc.pings.vision;
        return {
          ...acc.pings,
          totalPings,
          pingsPerGame: acc.gamesPlayedTogether > 0 ? totalPings / games : 0,
        };
      })(),
      tax: {
        lanerJungleCamps: {
          ...acc.tax.lanerJungleCamps,
          topGames: [...(acc.tax.lanerJungleCamps.topGames ?? [])]
            .sort((a, b) => b.total - a.total)
            .slice(0, 5),
        },
        junglerLaneMinions: {
          ...acc.tax.junglerLaneMinions,
          topGames: [...(acc.tax.junglerLaneMinions.topGames ?? [])]
            .sort((a, b) => b.total - a.total)
            .slice(0, 5),
        },
      },
      rankedSolo: toRankedInfo(ranksByPuuid[acc.puuid], "RANKED_SOLO_5x5"),
      rankedFlex: toRankedInfo(ranksByPuuid[acc.puuid], "RANKED_FLEX_SR"),
      roleStats: (() => {
        const out: Partial<Record<LaneRole, RoleStats>> = {};
        for (const [roleKey, r] of Object.entries(acc.roles) as Array<[LaneRole, RoleAccumulator]>) {
          if (!r || r.games === 0) continue;
          const avgDamageShare =
            r.teamDamageSum > 0 ? r.playerDamageSum / r.teamDamageSum : r.damageShareSum / r.games;
          const avgGoldShare = r.goldShareSum / r.games;
          const avgVisionPerMin = r.visionPerMinSum / r.games;
          const avgOpScore = +(r.opScoreSum / r.games).toFixed(1);
          const carryScore = computeRoleCarryScore(roleKey, {
            games: r.games,
            wins: r.wins,
            kills: r.kills,
            deaths: r.deaths,
            assists: r.assists,
            avgDamageShare,
            avgGoldShare,
            avgVisionPerMin,
            intGames: r.intGames,
            carryGames: r.carryGames,
            avgOpScore,
          });
          out[roleKey] = {
            role: roleKey,
            games: r.games,
            wins: r.wins,
            kills: r.kills,
            deaths: r.deaths,
            assists: r.assists,
            avgDamageShare,
            avgGoldShare,
            avgVisionPerMin,
            intGames: r.intGames,
            carryGames: r.carryGames,
            avgOpScore,
            carryScore,
          };
        }
        return out;
      })(),
      jungleGanks: acc.jungleGanks,
      vulnerability: acc.vulnerability,
      soloDeaths: acc.soloDeaths,
      soloKillsData: acc.soloKillsData,
      aggressivity: acc.aggressivity,
    };
  });

  const duos: DuoSynergy[] = Array.from(duoMap.values()).map((d) => ({
    ...d,
    winRate: d.gamesTogether > 0 ? d.winsTogether / d.gamesTogether : 0,
  }));

  recentSteals.sort((a, b) => b.gameCreation - a.gameCreation || b.timestampMs - a.timestampMs);
  sharedMatches.sort((a, b) => b.gameCreation - a.gameCreation);

  return {
    source: "riot",
    region,
    lastSyncedAt: new Date().toISOString(),
    matchesAnalyzed: matches.length,
    sharedMatchesCount,
    totalHoursPlayed: +(totalDurationSeconds / 3600).toFixed(1),
    ksThreshold,
    players,
    duos,
    recentSteals: recentSteals.slice(0, 100),
    sharedMatches,
    errors: errors && errors.length > 0 ? errors : undefined,
  };
}

