import { LaneRole, LeaderboardDataset, PlayerLeaderboardStats, RankedInfo } from "./types";

const TIERS = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER",
] as const;

const DIVISIONS = ["IV", "III", "II", "I"] as const;

/** Convert RankedInfo to a linear LP scale (Iron IV 0 LP = 0, Diamond I 0 LP = 2700, Master+ = 2800 + lp). */
export function rankedToTotalLp(r?: RankedInfo): number {
  if (!r) return 1200; // Default Gold IV 0 LP
  const tierIdx = TIERS.indexOf(r.tier.toUpperCase() as (typeof TIERS)[number]);
  if (tierIdx < 0) return 1200;
  if (tierIdx >= 7) {
    return 2800 + Math.max(0, r.lp);
  }
  const divIdx = Math.max(0, DIVISIONS.indexOf(r.rank.toUpperCase() as (typeof DIVISIONS)[number]));
  return tierIdx * 400 + divIdx * 100 + Math.max(0, Math.min(99, r.lp));
}

export function totalLpToRankLabel(totalLp: number): string {
  const clamped = Math.max(0, Math.round(totalLp));
  if (clamped >= 2800) {
    const masterLp = clamped - 2800;
    const tier = masterLp >= 500 ? "CHALLENGER" : masterLp >= 200 ? "GRANDMASTER" : "MASTER";
    return `${tier} ${masterLp} LP`;
  }
  const tierIdx = Math.min(6, Math.floor(clamped / 400));
  const rem = clamped - tierIdx * 400;
  const divIdx = Math.min(3, Math.floor(rem / 100));
  const lp = rem - divIdx * 100;
  return `${TIERS[tierIdx]} ${DIVISIONS[divIdx]} (${lp} LP)`;
}

/** Standard complementary error function approximation (max error ~1.5e-7). */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

/** Wilson Score 95% confidence interval for a binomial proportion. */
export function wilsonCI(wins: number, games: number, z = 1.96): {
  p: number;
  lower: number;
  upper: number;
} {
  if (games <= 0) return { p: 0.5, lower: 0, upper: 1 };
  const p = wins / games;
  const z2 = z * z;
  const denom = 1 + z2 / games;
  const center = (p + z2 / (2 * games)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * games)) / games)) / denom;
  return {
    p,
    lower: Math.max(0, center - margin),
    upper: Math.min(1, center + margin),
  };
}

export interface ChiSquareResult {
  id: string;
  label: string;
  description: string;
  withGames: number;
  withWins: number;
  withoutGames: number;
  withoutWins: number;
  wrWith: number;
  wrWithout: number;
  wrDiff: number; // wrWith - wrWithout
  chi2: number;
  pValue: number;
  significant: boolean; // p < 0.05
  trending: boolean; // p < 0.15
  ciWith: { p: number; lower: number; upper: number };
}

/** 2x2 Pearson Chi-Square test (df = 1) with Yates correction when expected cell < 5. */
export function chiSquare2x2(
  withWins: number,
  withLosses: number,
  withoutWins: number,
  withoutLosses: number
): { chi2: number; pValue: number } {
  const a = withWins;
  const b = withLosses;
  const c = withoutWins;
  const d = withoutLosses;
  const n = a + b + c + d;
  const row1 = a + b;
  const row2 = c + d;
  const col1 = a + c;
  const col2 = b + d;
  if (n === 0 || row1 === 0 || row2 === 0 || col1 === 0 || col2 === 0) {
    return { chi2: 0, pValue: 1 };
  }

  const minExpected = Math.min(
    (row1 * col1) / n,
    (row1 * col2) / n,
    (row2 * col1) / n,
    (row2 * col2) / n
  );

  const det = Math.abs(a * d - b * c);
  const adjDet = minExpected < 5 ? Math.max(0, det - n / 2) : det;
  const chi2 = (n * adjDet * adjDet) / (row1 * row2 * col1 * col2);
  const pValue = Math.min(1, Math.max(0, erfc(Math.sqrt(chi2 / 2))));
  return { chi2: +chi2.toFixed(2), pValue };
}

export interface BestChampAnalysis {
  championName: string;
  games: number;
  wins: number;
  rawWr: number;
  shrunkWr: number; // Empirical Bayes shrunk toward player's baseline WR
  ci: { p: number; lower: number; upper: number };
  pValueVsOther: number;
  significant: boolean;
}

export interface DuoAnalysis {
  riotId: string;
  games: number;
  wins: number;
  rawWr: number;
  shrunkWr: number;
  ci: { p: number; lower: number; upper: number };
  pValueVsOther: number;
  significant: boolean;
}

export function analyzePlayerPipStats(
  player: PlayerLeaderboardStats,
  data: LeaderboardDataset,
  mainRole: LaneRole,
  visTarget: number,
  csTarget: number,
  duoFilter: string = "ALL"
): {
  baselineWins: number;
  baselineGames: number;
  baselineCI: { p: number; lower: number; upper: number };
  bestChamp: BestChampAnalysis | null;
  champOptions: BestChampAnalysis[];
  duoOptions: DuoAnalysis[];
  chiTests: ChiSquareResult[];
} {
  // Prefer ALL individual games (solo + group) when available, falling back to sharedMatches
  const rawEntries =
    player.allMatchHistory && player.allMatchHistory.length > 0
      ? player.allMatchHistory.map((im) => ({
          m: {
            matchId: im.matchId,
            gameCreation: im.gameCreation,
            gameDuration: im.gameDuration,
            queueId: im.queueId,
            win: im.win,
          },
          mp: {
            championName: im.championName,
            teamPosition: im.teamPosition,
            kills: im.kills,
            deaths: im.deaths,
            assists: im.assists,
            damageShare: im.damageShare,
            visionScore: im.visionScore,
            killParticipation: im.killParticipation,
            csPerMin: im.csPerMin,
            csAt15: im.csAt15,
            earlyDeaths0to14: im.earlyDeaths0to14,
            lateDeaths14plus: im.lateDeaths14plus,
            earlyTeamJgCamps: im.earlyTeamJgCamps,
            earlyJungleGanks: im.earlyJungleGanks,
            isInt: im.isInt,
          },
          squadTeammates: im.squadTeammates,
        }))
      : data.sharedMatches
          .map((m) => {
            const mp = m.players.find((p) => p.riotId === player.riotId);
            if (!mp) return null;
            return {
              m,
              mp,
              squadTeammates: m.players
                .filter((p) => p.riotId !== player.riotId)
                .map((p) => p.riotId),
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

  const entries = rawEntries.filter((e) => {
    if (duoFilter === "SOLO") return e.squadTeammates.length === 0;
    if (duoFilter !== "ALL") return e.squadTeammates.includes(duoFilter);
    return true;
  });

  const rankInfo = player.rankedSolo ?? player.rankedFlex;
  const baselineGames =
    duoFilter === "ALL" && rankInfo && rankInfo.wins + rankInfo.losses > 0
      ? rankInfo.wins + rankInfo.losses
      : entries.length;
  const baselineWins =
    duoFilter === "ALL" && rankInfo && rankInfo.wins + rankInfo.losses > 0
      ? rankInfo.wins
      : entries.filter((e) => e.m.win).length;
  const baselineCI = wilsonCI(baselineWins, Math.max(1, baselineGames));

  // Collect champion win/loss from filtered entries (or full championStats when duoFilter === "ALL")
  const byChamp = new Map<string, { games: number; wins: number }>();
  if (duoFilter === "ALL" && player.championStats && Object.keys(player.championStats).length > 0) {
    for (const [champ, stats] of Object.entries(player.championStats)) {
      if (stats.games > 0) {
        byChamp.set(champ, { games: stats.games, wins: stats.wins });
      }
    }
  } else {
    for (const { m, mp } of entries) {
      const cur = byChamp.get(mp.championName) ?? { games: 0, wins: 0 };
      cur.games += 1;
      if (m.win) cur.wins += 1;
      byChamp.set(mp.championName, cur);
    }
  }

  // Compute Duo Options across all friends in rawEntries
  const byDuo = new Map<string, { games: number; wins: number }>();
  for (const e of rawEntries) {
    for (const mate of e.squadTeammates) {
      const cur = byDuo.get(mate) ?? { games: 0, wins: 0 };
      cur.games += 1;
      if (e.m.win) cur.wins += 1;
      byDuo.set(mate, cur);
    }
  }
  const duoOptions: DuoAnalysis[] = Array.from(byDuo.entries())
    .map(([riotId, v]) => {
      const ci = wilsonCI(v.wins, v.games);
      const otherGames = Math.max(0, rawEntries.length - v.games);
      const otherWins = rawEntries.filter(
        (e) => !e.squadTeammates.includes(riotId) && e.m.win
      ).length;
      const { pValue } =
        otherGames > 0
          ? chiSquare2x2(v.wins, v.games - v.wins, otherWins, otherGames - otherWins)
          : { pValue: 1 };
      const shrunkWr = (v.wins + 8 * baselineCI.p) / (v.games + 8);
      return {
        riotId,
        games: v.games,
        wins: v.wins,
        rawWr: v.wins / Math.max(1, v.games),
        shrunkWr,
        ci,
        pValueVsOther: pValue,
        significant: pValue < 0.05 && v.games >= 8,
      };
    })
    .sort((a, b) => b.games - a.games || b.rawWr - a.rawWr);

  let totalChampGames = 0;
  let totalChampWins = 0;
  for (const v of byChamp.values()) {
    totalChampGames += v.games;
    totalChampWins += v.wins;
  }

  const k = 8; // Shrinkage prior strength (8 games) for small-sample stability
  const toChampAnalysis = (championName: string, games: number, wins: number): BestChampAnalysis => {
    const ci = wilsonCI(wins, games);
    const otherGames = Math.max(0, totalChampGames - games);
    const otherWins = Math.max(0, totalChampWins - wins);
    const { pValue } =
      otherGames > 0
        ? chiSquare2x2(wins, games - wins, otherWins, otherGames - otherWins)
        : { pValue: 1 };
    const shrunkWr = (wins + k * baselineCI.p) / (games + k);
    return {
      championName,
      games,
      wins,
      rawWr: wins / Math.max(1, games),
      shrunkWr,
      ci,
      pValueVsOther: pValue,
      significant: pValue < 0.05 && games >= 8,
    };
  };

  const champOptions: BestChampAnalysis[] = Array.from(byChamp.entries())
    .map(([championName, v]) => toChampAnalysis(championName, v.games, v.wins))
    .sort((a, b) => b.games - a.games || b.rawWr - a.rawWr);

  const bestChamp: BestChampAnalysis | null =
    [...champOptions]
      .filter((c) => c.games >= 3)
      .sort((a, b) => b.ci.lower - a.ci.lower || b.games - a.games)[0] ??
    champOptions[0] ??
    null;

  // Build Chi-Square tests for habits/changes vs Wins/Losses
  const buildTest = (
    id: string,
    label: string,
    description: string,
    predicate: (e: (typeof entries)[number]) => boolean,
    subsetFilter?: (e: (typeof entries)[number]) => boolean
  ): ChiSquareResult | null => {
    let withWins = 0;
    let withGames = 0;
    let withoutWins = 0;
    let withoutGames = 0;
    for (const e of entries) {
      if (subsetFilter && !subsetFilter(e)) continue;
      if (predicate(e)) {
        withGames += 1;
        if (e.m.win) withWins += 1;
      } else {
        withoutGames += 1;
        if (e.m.win) withoutWins += 1;
      }
    }
    if (withGames < 2 || withoutGames < 2) return null;
    const { chi2, pValue } = chiSquare2x2(
      withWins,
      withGames - withWins,
      withoutWins,
      withoutGames - withoutWins
    );
    const wrWith = withWins / withGames;
    const wrWithout = withoutWins / withoutGames;
    return {
      id,
      label,
      description,
      withGames,
      withWins,
      withoutGames,
      withoutWins,
      wrWith,
      wrWithout,
      wrDiff: wrWith - wrWithout,
      chi2,
      pValue,
      significant: pValue < 0.05,
      trending: pValue < 0.15,
      ciWith: wilsonCI(withWins, withGames),
    };
  };

  const totalRoleGames = Object.values(player.roleStats ?? {}).reduce(
    (s, r) => s + (r?.games ?? 0),
    0
  );
  const playsJungleALot =
    mainRole === "JUNGLE" ||
    (totalRoleGames > 0 && (player.roleStats?.JUNGLE?.games ?? 0) / totalRoleGames >= 0.25);
  const playsNonSupportLaneALot =
    mainRole !== "JUNGLE" &&
    mainRole !== "UTILITY" &&
    (totalRoleGames === 0 ||
      ((player.roleStats?.TOP?.games ?? 0) +
        (player.roleStats?.MIDDLE?.games ?? 0) +
        (player.roleStats?.BOTTOM?.games ?? 0)) /
        totalRoleGames >=
        0.35);

  const tests: Array<ChiSquareResult | null> = [
    bestChamp
      ? buildTest(
          "one-trick",
          `1-Trick ${bestChamp.championName}`,
          `Playing ${bestChamp.championName} vs. all other champions`,
          (e) => e.mp.championName === bestChamp!.championName
        )
      : null,
    buildTest(
      "low-deaths",
      "Keep Deaths ≤ 4",
      "Games with 4 or fewer deaths vs. 5+ deaths",
      (e) => e.mp.deaths <= 4
    ),
    buildTest(
      "no-int",
      "Avoid Int Games",
      "Clean games vs. flagged Int/Disaster games",
      (e) => !e.mp.isInt
    ),
    buildTest(
      "vision-target",
      `Hit Vision Target (${visTarget.toFixed(1)}+/m)`,
      "Games meeting rank/role vision per minute vs. below",
      (e) => (e.mp.visionScore ?? 0) / Math.max(1, e.m.gameDuration / 60) >= visTarget
    ),
    mainRole !== "UTILITY"
      ? buildTest(
          "cs-target",
          `Hit Full-Game CS (${csTarget.toFixed(1)}+/m)`,
          "Full-game CS/min meeting rank benchmark vs. below",
          (e) => (e.mp.csPerMin ?? 0) >= csTarget,
          (e) => e.mp.teamPosition !== "UTILITY"
        )
      : null,
    mainRole !== "UTILITY"
      ? buildTest(
          "early-cs15",
          `Early Farm (0–15m): ${Math.round(csTarget * 13.5)}+ CS`,
          "Hitting early-game CS target by 15:00 vs. falling behind early",
          (e) => (e.mp.csAt15 ?? 0) >= Math.round(csTarget * 13.5),
          (e) => e.mp.csAt15 !== undefined && e.mp.teamPosition !== "UTILITY"
        )
      : null,
    buildTest(
      "early-deaths",
      "Early Deaths (0–14m): ≤ 1 Death",
      "Surviving laning phase (0–14m) with ≤ 1 death vs. 2+ early deaths",
      (e) => (e.mp.earlyDeaths0to14 ?? 0) <= 1,
      (e) => e.mp.earlyDeaths0to14 !== undefined
    ),
    buildTest(
      "late-deaths",
      "Mid/Late Deaths (14m+): ≤ 2 Deaths",
      "Limiting mid/late-game throws (14m+) to ≤ 2 deaths vs. 3+ deaths",
      (e) => (e.mp.lateDeaths14plus ?? 0) <= 2,
      (e) => e.mp.lateDeaths14plus !== undefined
    ),
    playsNonSupportLaneALot
      ? buildTest(
          "laner-early-jg",
          "Taking Team Jungle (0–15m)",
          "Laner taking 2+ allied jungle camps before 15m vs. leaving them for jungler",
          (e) => (e.mp.earlyTeamJgCamps ?? 0) >= 2,
          (e) =>
            e.mp.earlyTeamJgCamps !== undefined &&
            e.mp.teamPosition !== undefined &&
            e.mp.teamPosition !== "JUNGLE" &&
            e.mp.teamPosition !== "UTILITY"
        )
      : null,
    playsJungleALot
      ? buildTest(
          "jg-early-ganks",
          "Jungle Ganking (0–14m): 2+ Ganks",
          "While playing Jungle, landing 2+ successful lane ganks (0–14m) vs. < 2",
          (e) => (e.mp.earlyJungleGanks ?? 0) >= 2,
          (e) => e.mp.teamPosition === "JUNGLE" && e.mp.earlyJungleGanks !== undefined
        )
      : null,
    buildTest(
      "high-kp",
      mainRole === "UTILITY" || mainRole === "JUNGLE"
        ? "High Kill Participation (58%+)"
        : "High Kill Participation (50%+)",
      "Games meeting role KP% target vs. below",
      (e) =>
        (e.mp.killParticipation ?? 0) >=
        (mainRole === "UTILITY" || mainRole === "JUNGLE" ? 0.58 : 0.5)
    ),
    buildTest(
      "main-role",
      `Play Main Role (${mainRole})`,
      `Games on ${mainRole} vs. off-role`,
      (e) => e.mp.teamPosition === mainRole
    ),
    ...(duoFilter === "ALL" && duoOptions.length > 0
      ? duoOptions.slice(0, 3).map((d) =>
          buildTest(
            `duo-${d.riotId}`,
            `Duo with ${d.riotId.split("#")[0]}`,
            `Playing with ${d.riotId.split("#")[0]} vs. without them`,
            (e) => e.squadTeammates.includes(d.riotId)
          )
        )
      : []),
  ];

  const chiTests = tests
    .filter((t): t is ChiSquareResult => t !== null)
    .sort((a, b) => a.pValue - b.pValue);

  return {
    baselineWins,
    baselineGames,
    baselineCI,
    bestChamp,
    champOptions,
    duoOptions,
    chiTests,
  };
}

export function projectRankOverGames(params: {
  startTotalLp: number;
  games: number;
  winRate: number;
  wrLower: number;
  wrUpper: number;
  lpWin: number;
  lpLoss: number;
}): {
  expectedLp: number;
  lowerLp: number;
  upperLp: number;
  expectedNet: number;
  lowerNet: number;
  upperNet: number;
  expectedRank: string;
  lowerRank: string;
  upperRank: string;
} {
  const { startTotalLp, games, winRate, wrLower, wrUpper, lpWin, lpLoss } = params;
  const netForWr = (wr: number) => {
    const wins = games * wr;
    const losses = games * (1 - wr);
    return Math.round(wins * lpWin - losses * lpLoss);
  };

  // Combine binomial variance over N games with WR uncertainty
  const expectedNet = netForWr(winRate);
  const seGames = Math.sqrt(games * winRate * (1 - winRate));
  const lpSpread = Math.round(1.96 * seGames * (lpWin + lpLoss));
  const lowerNet = Math.min(netForWr(wrLower), expectedNet - lpSpread);
  const upperNet = Math.max(netForWr(wrUpper), expectedNet + lpSpread);

  const expectedLp = Math.max(0, startTotalLp + expectedNet);
  const lowerLp = Math.max(0, startTotalLp + lowerNet);
  const upperLp = Math.max(0, startTotalLp + upperNet);

  return {
    expectedLp,
    lowerLp,
    upperLp,
    expectedNet,
    lowerNet,
    upperNet,
    expectedRank: totalLpToRankLabel(expectedLp),
    lowerRank: totalLpToRankLabel(lowerLp),
    upperRank: totalLpToRankLabel(upperLp),
  };
}

