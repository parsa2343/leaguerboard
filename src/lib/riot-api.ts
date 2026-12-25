import fs from "node:fs/promises";
import path from "node:path";

const CACHE_DIR = path.join(process.cwd(), ".cache");

export function getRegionalCluster(platform: string): "americas" | "europe" | "asia" | "sea" {
  const upper = platform.toUpperCase();
  if (["NA1", "BR1", "LA1", "LA2", "OC1"].includes(upper)) return "americas";
  if (["EUW1", "EUN1", "TR1", "RU"].includes(upper)) return "europe";
  if (["KR", "JP1"].includes(upper)) return "asia";
  return "sea";
}

async function readCache<T>(subdir: string, key: string): Promise<T | null> {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const filePath = path.join(CACHE_DIR, subdir, `${safeKey}.json`);
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeCache(subdir: string, key: string, data: unknown): Promise<void> {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const dirPath = path.join(CACHE_DIR, subdir);
    await fs.mkdir(dirPath, { recursive: true });
    await fs.writeFile(path.join(dirPath, `${safeKey}.json`), JSON.stringify(data), "utf8");
  } catch {
    // Non-fatal if cache write fails
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Respect Riot Development API rate limits (20 req/1s and 100 req/2m)
const RECENT_CALL_TIMESTAMPS: number[] = [];
let rateLock: Promise<void> = Promise.resolve();

async function waitForRiotRateSlot(): Promise<void> {
  const prev = rateLock;
  let release!: () => void;
  rateLock = new Promise<void>((r) => {
    release = r;
  });
  await prev;
  try {
    const now = Date.now();
    // Prune timestamps older than 122 seconds
    while (RECENT_CALL_TIMESTAMPS.length > 0 && now - RECENT_CALL_TIMESTAMPS[0] > 122_000) {
      RECENT_CALL_TIMESTAMPS.shift();
    }
    // Enforce 2-minute window (max 94 calls per 122s)
    if (RECENT_CALL_TIMESTAMPS.length >= 94) {
      const waitMs = 122_000 - (now - RECENT_CALL_TIMESTAMPS[0]) + 150;
      if (waitMs > 0) await sleep(waitMs);
    }
    // Enforce 1-second window (max 18 calls per 1.05s)
    const afterLongWait = Date.now();
    const lastSecCalls = RECENT_CALL_TIMESTAMPS.filter((t) => afterLongWait - t < 1050);
    if (lastSecCalls.length >= 18) {
      const waitMs = 1050 - (afterLongWait - lastSecCalls[0]) + 50;
      if (waitMs > 0) await sleep(waitMs);
    }
    RECENT_CALL_TIMESTAMPS.push(Date.now());
  } finally {
    release();
  }
}

async function riotFetch<T>(url: string, apiKey: string, retries = 5): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    await waitForRiotRateSlot();
    const res = await fetch(url, {
      headers: {
        "X-Riot-Token": apiKey,
      },
      cache: "no-store",
    });

    if (res.status === 429) {
      const retryAfterSec = Number(res.headers.get("Retry-After") ?? "5");
      const waitMs = Math.max(1500, retryAfterSec * 1000 + 300);
      if (attempt < retries) {
        await sleep(waitMs);
        continue;
      }
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Riot API ${res.status} (${url}): ${body.slice(0, 200)}`);
    }

    return (await res.json()) as T;
  }

  throw new Error(`Riot API failed after retries: ${url}`);
}

export interface RiotAccount {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export async function fetchAccountByRiotId(
  gameName: string,
  tagLine: string,
  region: string,
  apiKey: string
): Promise<RiotAccount> {
  const cluster = getRegionalCluster(region);
  const cacheKey = `${cluster}_${gameName.toLowerCase()}_${tagLine.toLowerCase()}`;
  const cached = await readCache<RiotAccount>("accounts", cacheKey);
  if (cached?.puuid) return cached;

  const url = `https://${cluster}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
    gameName
  )}/${encodeURIComponent(tagLine)}`;

  const account = await riotFetch<RiotAccount>(url, apiKey);
  await writeCache("accounts", cacheKey, account);
  return account;
}

export async function fetchMatchIdsByPuuid(
  puuid: string,
  region: string,
  apiKey: string,
  count = 100,
  queue?: number,
  startTimeSeconds?: number
): Promise<string[]> {
  const cluster = getRegionalCluster(region);
  const allIds: string[] = [];
  let start = 0;

  while (allIds.length < count) {
    const batchCount = Math.min(100, count - allIds.length);
    const params = new URLSearchParams({
      start: String(start),
      count: String(batchCount),
    });
    if (queue && queue > 0) {
      params.set("queue", String(queue));
    }
    if (startTimeSeconds && startTimeSeconds > 0) {
      params.set("startTime", String(startTimeSeconds));
    }
    const url = `https://${cluster}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(
      puuid
    )}/ids?${params.toString()}`;
    const batch = await riotFetch<string[]>(url, apiKey);
    allIds.push(...batch);
    if (batch.length < batchCount) break;
    start += batch.length;
  }

  return allIds;
}

export interface RiotMatchParticipant {
  puuid: string;
  participantId: number;
  teamId: number;
  teamPosition?: string;
  championName: string;
  riotIdGameName?: string;
  riotIdTagline?: string;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  totalDamageDealtToChampions: number;
  damageDealtToObjectives?: number;
  damageDealtToTurrets?: number;
  damageSelfMitigated?: number;
  totalMinionsKilled?: number;
  neutralMinionsKilled?: number;
  goldEarned: number;
  visionScore: number;
  visionWardsBoughtInGame: number;
  totalTimeSpentDead: number;
  allInPings?: number;
  assistMePings?: number;
  dangerPings?: number;
  enemyMissingPings?: number;
  enemyVisionPings?: number;
  getBackPings?: number;
  needVisionPings?: number;
  onMyWayPings?: number;
  pushPings?: number;
  visionClearedPings?: number;
  challenges?: {
    soloKills?: number;
    damagePerMinute?: number;
    killParticipation?: number;
    alliedJungleMonsterKills?: number;
    enemyJungleMonsterKills?: number;
    killsNearEnemyTurret?: number;
    killsUnderOwnTurret?: number;
  };
}

export interface RiotMatch {
  metadata: {
    matchId: string;
    participants: string[];
  };
  info: {
    gameCreation: number;
    gameDuration: number;
    queueId: number;
    participants: RiotMatchParticipant[];
  };
}

export interface DamageReceivedEntry {
  participantId: number;
  magicDamage: number;
  physicalDamage: number;
  trueDamage: number;
  spellName?: string;
  spellSlot?: number;
  name?: string;
  type?: string;
}

export interface TimelineEvent {
  type: string;
  timestamp: number;
  killerId?: number;
  victimId?: number;
  assistingParticipantIds?: number[];
  victimDamageReceived?: DamageReceivedEntry[];
  position?: { x: number; y: number };
}

export interface TimelineParticipantFrame {
  participantId: number;
  minionsKilled?: number;
  jungleMinionsKilled?: number;
}

export interface RiotTimeline {
  metadata: {
    matchId: string;
  };
  info: {
    frames: Array<{
      timestamp: number;
      events: TimelineEvent[];
      participantFrames?: Record<string, TimelineParticipantFrame>;
    }>;
  };
}

export async function fetchMatch(matchId: string, region: string, apiKey: string): Promise<RiotMatch> {
  const cached = await readCache<RiotMatch>("matches", matchId);
  if (cached?.info) return cached;

  const cluster = getRegionalCluster(region);
  const url = `https://${cluster}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}`;
  const data = await riotFetch<RiotMatch>(url, apiKey);
  await writeCache("matches", matchId, data);
  return data;
}

export async function fetchMatchTimeline(
  matchId: string,
  region: string,
  apiKey: string
): Promise<RiotTimeline> {
  const cached = await readCache<RiotTimeline>("timelines", matchId);
  if (cached?.info) return cached;

  const cluster = getRegionalCluster(region);
  const url = `https://${cluster}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
    matchId
  )}/timeline`;
  const data = await riotFetch<RiotTimeline>(url, apiKey);
  await writeCache("timelines", matchId, data);
  return data;
}

export interface RiotLeagueEntry {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
}

export async function fetchRankedEntriesByPuuid(
  puuid: string,
  region: string,
  apiKey: string,
  useCacheOnly = false
): Promise<RiotLeagueEntry[]> {
  const platform = region.toLowerCase();
  const cacheKey = `${platform}_${puuid}`;
  if (useCacheOnly) {
    return (await readCache<RiotLeagueEntry[]>("ranks", cacheKey)) ?? [];
  }

  const url = `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${encodeURIComponent(
    puuid
  )}`;
  try {
    const entries = await riotFetch<RiotLeagueEntry[]>(url, apiKey);
    await writeCache("ranks", cacheKey, entries);
    return entries;
  } catch {
    return (await readCache<RiotLeagueEntry[]>("ranks", cacheKey)) ?? [];
  }
}

