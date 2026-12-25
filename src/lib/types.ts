export interface FriendInput {
  raw: string;
  gameName: string;
  tagLine: string;
  puuid?: string;
}

export interface RosterPreset {
  id: string;
  name: string;
  rosterText: string;
  region: string;
  ksThreshold: number;
  excludedQueueIds: number[];
}

export interface KillStealEvent {
  matchId: string;
  gameCreation: number;
  queueId: number;
  timestampMs: number;
  killer: string;
  killerChampion: string;
  victimFrom: string;
  victimFromChampion: string;
  enemyChampion: string;
  killerDamage: number;
  totalTeammateDamage: number;
  killerDamageShare: number;
  stealAbility?: string;
  stealSpellName?: string;
  igniteUsed?: boolean;
}

export interface PingStats {
  totalPings: number;
  pingsPerGame: number;
  enemyMissing: number;
  danger: number;
  onMyWay: number;
  assistMe: number;
  allIn: number;
  getBack: number;
  push: number;
  vision: number;
}

export interface TaxGameEntry {
  matchId: string;
  queueId: number;
  championName: string;
  role: string;
  gameCreation: number;
  gameDuration: number;
  win: boolean;
  at5m: number;
  at10m: number;
  at15m: number;
  at25m: number;
  after25m: number;
  total: number;
  alliedJungle?: number;
  enemyJungle?: number;
}

export interface TaxBucketStats {
  at5m: number;
  at10m: number;
  at15m: number;
  at25m?: number;
  after25m?: number;
  after15m: number;
  total: number;
  gamesInRole: number;
  alliedJungle?: number;
  enemyJungle?: number;
  topGames?: TaxGameEntry[];
}

export interface AggressivityStats {
  diveKills: number;
  turretDeaths: number;
  killsUnderOwnTurret: number;
}

export interface LaneJungleTaxStats {
  lanerJungleCamps: TaxBucketStats;
  junglerLaneMinions: TaxBucketStats;
}

export type LaneRole = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";

export interface RoleStats {
  role: LaneRole;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  avgDamageShare: number;
  avgGoldShare: number;
  avgVisionPerMin: number;
  intGames: number;
  carryGames?: number;
  avgOpScore?: number;
  carryScore: number;
}

export interface JungleGankLaneBucket {
  success: number;
  deaths: number;
}

export interface JungleGankEvent {
  matchId: string;
  queueId: number;
  timestampMs: number;
  lane: "TOP" | "MIDDLE" | "BOTTOM";
  outcome: "success" | "death";
  championName: string;
  targetChampion: string;
}

export interface JungleGankSummary {
  jungleGames: number;
  TOP: JungleGankLaneBucket;
  MIDDLE: JungleGankLaneBucket;
  BOTTOM: JungleGankLaneBucket;
  events: JungleGankEvent[];
}

export interface VulnerabilityStats {
  lanerGames: number;
  gankedDeaths0to14: number;
  multiEnemyDeaths: number;
  totalLanerDeaths: number;
}

export interface SoloDeathEvent {
  matchId: string;
  queueId: number;
  timestampMs: number;
  victimChampion: string;
  killerChampion: string;
  victimRole?: string;
  killerRole?: string;
  isJungleVsJungle: boolean;
}

export interface SoloDeathStats {
  total: number;
  lane0to14: number;
  late14plus: number;
  junglerVsJungler: number;
  events: SoloDeathEvent[];
}

export interface SoloKillEvent {
  matchId: string;
  queueId: number;
  timestampMs: number;
  killerChampion: string;
  victimChampion: string;
  killerRole?: string;
  victimRole?: string;
  isJungleVsJungle: boolean;
}

export interface SoloKillStats {
  total: number;
  lane0to14: number;
  late14plus: number;
  junglerVsJungler: number;
  events: SoloKillEvent[];
}

export interface RankedInfo {
  tier: string;
  rank: string;
  lp: number;
  wins: number;
  losses: number;
}

export interface PlayerLeaderboardStats {
  riotId: string;
  puuid: string;
  gamesPlayedTogether: number;
  winsTogether: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  killSteals: number;
  ksRate: number;
  ksTakedownRate: number;
  ksPerGame: number;
  avgKsDamageShare: number;
  mostShamelessSteal: KillStealEvent | null;
  killsStolenFromMe: number;
  stolenByBreakdown: Record<string, number>;
  stealsByQueue: Record<number, number>;
  avgDamageShare: number;
  avgGoldShare: number;
  avgVisionPerMin: number;
  avgOpScore?: number;
  avgKillParticipation?: number;
  avgCsPerMin?: number;
  controlWardsPerGame: number;
  timeDeadMinutes: number;
  soloKills: number;
  hoursPlayed: number;
  allHoursByQueue?: Record<number, number>;
  allGamesByQueue?: Record<number, number>;
  championStats?: Record<string, { games: number; wins: number }>;
  allMatchHistory?: IndividualMatchEntry[];
  pings: PingStats;
  tax: LaneJungleTaxStats;
  rankedSolo?: RankedInfo;
  rankedFlex?: RankedInfo;
  roleStats?: Partial<Record<LaneRole, RoleStats>>;
  jungleGanks?: JungleGankSummary;
  vulnerability?: VulnerabilityStats;
  soloDeaths?: SoloDeathStats;
  soloKillsData?: SoloKillStats;
  aggressivity?: AggressivityStats;
}

export interface DuoSynergy {
  playerA: string;
  playerB: string;
  gamesTogether: number;
  winsTogether: number;
  winRate: number;
  ksByAFromB: number;
  ksByBFromA: number;
}

export interface IndividualMatchEntry {
  matchId: string;
  gameCreation: number;
  gameDuration: number;
  queueId: number;
  win: boolean;
  championName: string;
  teamPosition?: LaneRole;
  kills: number;
  deaths: number;
  assists: number;
  damageShare: number;
  visionScore: number;
  killParticipation: number;
  csPerMin: number;
  csAt15: number;
  earlyDeaths0to14: number;
  lateDeaths14plus: number;
  earlyTeamJgCamps?: number;
  earlyJungleGanks?: number;
  isInt: boolean;
  squadTeammates: string[];
}

export interface MatchPlayerSummary {
  riotId: string;
  championName: string;
  teamPosition?: LaneRole;
  kills: number;
  deaths: number;
  assists: number;
  killSteals: number;
  stolenFromMe: number;
  damageShare: number;
  goldShare?: number;
  visionScore?: number;
  opScore?: number;
  opRank?: number;
  killParticipation?: number;
  csPerMin?: number;
  csAt15?: number;
  earlyDeaths0to14?: number;
  lateDeaths14plus?: number;
  earlyTeamJgCamps?: number;
  earlyJungleGanks?: number;
  isInt?: boolean;
}

export interface SharedMatchSummary {
  matchId: string;
  gameCreation: number;
  gameDuration: number;
  queueId: number;
  win: boolean;
  players: MatchPlayerSummary[];
  steals: KillStealEvent[];
}

export interface SyncPlayerStatus {
  riotId: string;
  status: "pending" | "syncing" | "done" | "error";
  detail?: string;
}

export interface SyncProgressEvent {
  type: "progress";
  phase: "accounts" | "matchlists" | "matches" | "analyzing";
  label: string;
  completed: number;
  total: number;
  etaSeconds?: number;
  players: SyncPlayerStatus[];
}

export interface LeaderboardDataset {
  source: "demo" | "riot";
  region: string;
  lastSyncedAt: string;
  matchesAnalyzed: number;
  sharedMatchesCount: number;
  totalHoursPlayed?: number;
  ksThreshold: number;
  players: PlayerLeaderboardStats[];
  duos: DuoSynergy[];
  recentSteals: KillStealEvent[];
  sharedMatches: SharedMatchSummary[];
  errors?: string[];
}

