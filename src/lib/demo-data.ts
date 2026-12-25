import { parseRiotIds } from "./roster";
import {
  DuoSynergy,
  KillStealEvent,
  LeaderboardDataset,
  MatchPlayerSummary,
  PlayerLeaderboardStats,
  SharedMatchSummary,
} from "./types";

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const CHAMPIONS = [
  "Jhin", "Lux", "Thresh", "LeeSin", "Ahri", "Viego", "Jinx", "Ezreal",
  "Nautilus", "Sylas", "Caitlyn", "Pyke", "Kaisa", "Orianna", "Brand", "Garen",
];

export function buildDemoDataset(
  rosterText: string,
  region = "NA1",
  ksThreshold = 0.5,
  excludedQueueIds: number[] = []
): LeaderboardDataset {
  const excludedSet = new Set(excludedQueueIds);
  const friends = parseRiotIds(rosterText);
  const n = friends.length;
  const rand = seededRand(hashStr(rosterText + region));

  const TOTAL_SHARED_MATCHES = n >= 2 ? 120 : 0;
  const stolenMatrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const recentSteals: KillStealEvent[] = [];
  const sharedMatches: SharedMatchSummary[] = [];

  const gamesCount = Array(n).fill(0);
  const winsCount = Array(n).fill(0);
  const killsCount = Array(n).fill(0);
  const deathsCount = Array(n).fill(0);
  const assistsCount = Array(n).fill(0);
  const durationSecCount = Array(n).fill(0);
  let totalDurationSec = 0;
  const ksDmgShareSum = Array(n).fill(0);
  const stealsByQueueArr: Array<Record<number, number>> = Array.from({ length: n }, () => ({}));
  const mostShameless: Array<KillStealEvent | null> = Array(n).fill(null);

  const duoGames: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const duoWins: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

  const now = Date.now();

  for (let m = 0; m < TOTAL_SHARED_MATCHES; m++) {
    // Pick a squad of 2 to min(5, n) friends for this match
    const squadSize = Math.min(n, 2 + Math.floor(rand() * Math.min(4, n - 1)));
    const indices = Array.from({ length: n }, (_, idx) => idx);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const squad = indices.slice(0, squadSize);
    const win = rand() < 0.53;
    const matchId = `NA1_51800${1000 + m}`;
    const gameCreation = now - m * 4 * 3600 * 1000;
    const queueId = m % 4 === 0 ? 450 : m % 3 === 0 ? 400 : 420;
    if (excludedSet.has(queueId)) continue;
    const gameDuration = 1100 + Math.floor(rand() * 1100);
    totalDurationSec += gameDuration;
    const matchPlayers: MatchPlayerSummary[] = [];
    const matchSteals: KillStealEvent[] = [];

    for (const idx of squad) {
      const k = 2 + Math.floor(rand() * 9);
      const d = 2 + Math.floor(rand() * 7);
      const a = 4 + Math.floor(rand() * 12);
      gamesCount[idx] += 1;
      durationSecCount[idx] += gameDuration;
      if (win) winsCount[idx] += 1;
      killsCount[idx] += k;
      deathsCount[idx] += d;
      assistsCount[idx] += a;

      matchPlayers.push({
        riotId: friends[idx].raw,
        championName: CHAMPIONS[(idx * 3 + m) % CHAMPIONS.length],
        kills: k,
        deaths: d,
        assists: a,
        killSteals: 0,
        stolenFromMe: 0,
        damageShare: +(0.14 + rand() * 0.18).toFixed(3),
        goldShare: +(0.15 + rand() * 0.12).toFixed(3),
        visionScore: Math.round(12 + rand() * 35),
      });
    }

    for (let a = 0; a < squad.length; a++) {
      for (let b = a + 1; b < squad.length; b++) {
        const i = Math.min(squad[a], squad[b]);
        const j = Math.max(squad[a], squad[b]);
        duoGames[i][j] += 1;
        if (win) duoWins[i][j] += 1;
      }
    }

    // 0 to 2 kill steals in this shared match
    const stealsInMatch = rand() < 0.65 ? (rand() < 0.35 ? 2 : 1) : 0;
    for (let s = 0; s < stealsInMatch; s++) {
      const killerPos = Math.floor(rand() * squad.length);
      let victimPos = Math.floor(rand() * squad.length);
      if (victimPos === killerPos) victimPos = (killerPos + 1) % squad.length;

      const killerIdx = squad[killerPos];
      const victimIdx = squad[victimPos];

      stolenMatrix[victimIdx][killerIdx] += 1;
      stealsByQueueArr[killerIdx][queueId] = (stealsByQueueArr[killerIdx][queueId] ?? 0) + 1;
      const share = Math.max(
        0.012,
        Math.min(ksThreshold, +(0.015 + rand() * (ksThreshold - 0.015)).toFixed(3))
      );
      ksDmgShareSum[killerIdx] += share;

      const totalDmg = 1100 + Math.floor(rand() * 1900);
      const ABILITIES = ["Q", "W", "E", "R", "Auto", "Ignite"];
      const ability = ABILITIES[(killerIdx + m + s) % ABILITIES.length];
      const ev: KillStealEvent = {
        matchId,
        gameCreation,
        queueId,
        timestampMs: (6 + Math.floor(rand() * 26)) * 60 * 1000,
        killer: friends[killerIdx].raw,
        killerChampion: CHAMPIONS[(killerIdx * 3 + m) % CHAMPIONS.length],
        victimFrom: friends[victimIdx].raw,
        victimFromChampion: CHAMPIONS[(victimIdx * 5 + m + 1) % CHAMPIONS.length],
        enemyChampion: CHAMPIONS[(killerIdx + victimIdx + m + 2) % CHAMPIONS.length],
        killerDamage: Math.round(totalDmg * share),
        totalTeammateDamage: totalDmg,
        killerDamageShare: share,
        stealAbility: ability,
        igniteUsed: ability === "Ignite" || rand() < 0.12,
      };

      matchSteals.push(ev);
      if (matchPlayers[killerPos]) matchPlayers[killerPos].killSteals += 1;
      if (matchPlayers[victimPos]) matchPlayers[victimPos].stolenFromMe += 1;

      if (
        !mostShameless[killerIdx] ||
        share < mostShameless[killerIdx]!.killerDamageShare
      ) {
        mostShameless[killerIdx] = ev;
      }

      if (recentSteals.length < 60) {
        recentSteals.push(ev);
      }
    }

    sharedMatches.push({
      matchId,
      gameCreation,
      gameDuration,
      queueId,
      win,
      players: matchPlayers,
      steals: matchSteals,
    });
  }

  const players: PlayerLeaderboardStats[] = friends.map((f, i) => {
    const pRand = seededRand(hashStr(f.raw) + 99);
    const gamesPlayedTogether = gamesCount[i];
    const winsTogether = winsCount[i];
    const totalKills = killsCount[i];
    const totalDeaths = deathsCount[i];
    const totalAssists = assistsCount[i];

    const killSteals = stolenMatrix.reduce((sum, row) => sum + row[i], 0);
    const stolenByBreakdown: Record<string, number> = {};
    let killsStolenFromMe = 0;

    for (let thief = 0; thief < n; thief++) {
      const count = stolenMatrix[i][thief];
      if (count > 0) {
        stolenByBreakdown[friends[thief].raw] = count;
        killsStolenFromMe += count;
      }
    }

    return {
      riotId: f.raw,
      puuid: `demo-puuid-${i}`,
      gamesPlayedTogether,
      winsTogether,
      totalKills,
      totalDeaths,
      totalAssists,
      killSteals,
      ksRate: totalKills > 0 ? killSteals / totalKills : 0,
      ksTakedownRate:
        totalKills + totalAssists > 0 ? killSteals / (totalKills + totalAssists) : 0,
      ksPerGame: gamesPlayedTogether > 0 ? killSteals / gamesPlayedTogether : 0,
      avgKsDamageShare: killSteals > 0 ? ksDmgShareSum[i] / killSteals : 0,
      mostShamelessSteal: mostShameless[i],
      killsStolenFromMe,
      stolenByBreakdown,
      stealsByQueue: stealsByQueueArr[i],
      avgDamageShare: +(0.16 + pRand() * 0.14).toFixed(3),
      avgGoldShare: +(0.17 + pRand() * 0.09).toFixed(3),
      avgVisionPerMin: +(0.65 + pRand() * 1.15).toFixed(2),
      controlWardsPerGame: +(0.8 + pRand() * 3.8).toFixed(1),
      timeDeadMinutes: Math.round(gamesPlayedTogether * (2.2 + pRand() * 2.2)),
      soloKills: Math.round(gamesPlayedTogether * (0.4 + pRand() * 1.3)),
      hoursPlayed: +(durationSecCount[i] / 3600).toFixed(1),
      pings: (() => {
        const enemyMissing = Math.round(gamesPlayedTogether * (1.5 + pRand() * 5.5));
        const danger = Math.round(gamesPlayedTogether * (0.8 + pRand() * 3.0));
        const onMyWay = Math.round(gamesPlayedTogether * (1.2 + pRand() * 4.0));
        const assistMe = Math.round(gamesPlayedTogether * (0.8 + pRand() * 3.2));
        const allIn = Math.round(gamesPlayedTogether * (0.3 + pRand() * 1.8));
        const getBack = Math.round(gamesPlayedTogether * (0.6 + pRand() * 2.5));
        const push = Math.round(gamesPlayedTogether * (0.3 + pRand() * 1.5));
        const vision = Math.round(gamesPlayedTogether * (0.5 + pRand() * 2.2));
        const totalPings =
          enemyMissing + danger + onMyWay + assistMe + allIn + getBack + push + vision;
        return {
          totalPings,
          pingsPerGame: gamesPlayedTogether > 0 ? totalPings / gamesPlayedTogether : 0,
          enemyMissing,
          danger,
          onMyWay,
          assistMe,
          allIn,
          getBack,
          push,
          vision,
        };
      })(),
      tax: (() => {
        const l5 = Math.round(pRand() * 4);
        const l10 = Math.round(2 + pRand() * 8);
        const l15 = Math.round(4 + pRand() * 14);
        const l25 = Math.round(8 + pRand() * 22);
        const lAfter25 = Math.round(7 + pRand() * 18);
        const j5 = Math.round(pRand() * 6);
        const j10 = Math.round(3 + pRand() * 12);
        const j15 = Math.round(5 + pRand() * 18);
        const j25 = Math.round(6 + pRand() * 20);
        const jAfter25 = Math.round(4 + pRand() * 15);
        return {
          lanerJungleCamps: {
            at5m: l5,
            at10m: l10,
            at15m: l15,
            at25m: l25,
            after25m: lAfter25,
            after15m: l25 + lAfter25,
            total: l5 + l10 + l15 + l25 + lAfter25,
            gamesInRole: Math.max(1, Math.round(gamesPlayedTogether * 0.7)),
          },
          junglerLaneMinions: {
            at5m: j5,
            at10m: j10,
            at15m: j15,
            at25m: j25,
            after25m: jAfter25,
            after15m: j25 + jAfter25,
            total: j5 + j10 + j15 + j25 + jAfter25,
            gamesInRole: Math.round(gamesPlayedTogether * 0.3),
          },
        };
      })(),
    };
  });

  const duos: DuoSynergy[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const gamesTogether = duoGames[i][j];
      const winsTogether = duoWins[i][j];
      duos.push({
        playerA: friends[i].raw,
        playerB: friends[j].raw,
        gamesTogether,
        winsTogether,
        winRate: gamesTogether > 0 ? winsTogether / gamesTogether : 0,
        ksByAFromB: stolenMatrix[j][i],
        ksByBFromA: stolenMatrix[i][j],
      });
    }
  }

  recentSteals.sort((a, b) => b.gameCreation - a.gameCreation || b.timestampMs - a.timestampMs);

  return {
    source: "demo",
    region,
    lastSyncedAt: new Date().toISOString(),
    matchesAnalyzed: TOTAL_SHARED_MATCHES,
    sharedMatchesCount: sharedMatches.length,
    totalHoursPlayed: +(totalDurationSec / 3600).toFixed(1),
    ksThreshold,
    players,
    duos,
    recentSteals,
    sharedMatches,
  };
}
