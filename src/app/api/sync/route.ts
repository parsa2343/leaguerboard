import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { analyzeMatches, ResolvedFriend } from "@/lib/analyzer";
import {
  fetchAccountByRiotId,
  fetchMatch,
  fetchMatchIdsByPuuid,
  fetchMatchTimeline,
  fetchRankedEntriesByPuuid,
  getRegionalCluster,
  RiotAccount,
  RiotLeagueEntry,
  RiotMatch,
  RiotTimeline,
} from "@/lib/riot-api";
import { DEFAULT_EXCLUDED_QUEUE_IDS } from "@/lib/queues";
import { DEFAULT_REGION, DEFAULT_ROSTER_TEXT, parseRiotIds } from "@/lib/roster";
import { LeaderboardDataset, SyncPlayerStatus, SyncProgressEvent } from "@/lib/types";

const LATEST_CACHE_PATH = path.join(process.cwd(), ".cache", "latest-dataset.json");

async function readEnvLocalRiotKey(): Promise<string | undefined> {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      if (trimmed.slice(0, eq).trim() === "RIOT_API_KEY") {
        const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
        if (val) return val;
      }
    }
  } catch {
    // .env.local absent
  }
  return undefined;
}

async function readLatestDataset(): Promise<LeaderboardDataset | null> {
  try {
    const raw = await fs.readFile(LATEST_CACHE_PATH, "utf8");
    return JSON.parse(raw) as LeaderboardDataset;
  } catch {
    return null;
  }
}

async function writeLatestDataset(dataset: LeaderboardDataset): Promise<void> {
  try {
    await fs.mkdir(path.dirname(LATEST_CACHE_PATH), { recursive: true });
    await fs.writeFile(LATEST_CACHE_PATH, JSON.stringify(dataset), "utf8");
  } catch {
    // Non-fatal
  }
}

async function rebuildFromLocalCache(excludedQueueIds?: number[]): Promise<LeaderboardDataset | null> {
  try {
    const cacheDir = path.join(process.cwd(), ".cache");
    const accountsDir = path.join(cacheDir, "accounts");
    const matchesDir = path.join(cacheDir, "matches");
    const timelinesDir = path.join(cacheDir, "timelines");

    const cluster = getRegionalCluster(DEFAULT_REGION);
    const friendsInput = parseRiotIds(DEFAULT_ROSTER_TEXT);
    const resolvedFriends: ResolvedFriend[] = [];

    for (const f of friendsInput) {
      const safeKey = `${cluster}_${f.gameName.toLowerCase()}_${f.tagLine.toLowerCase()}`.replace(
        /[^a-zA-Z0-9_.-]/g,
        "_"
      );
      try {
        const rawAcc = await fs.readFile(path.join(accountsDir, `${safeKey}.json`), "utf8");
        const acc = JSON.parse(rawAcc) as RiotAccount;
        if (acc?.puuid) {
          resolvedFriends.push({
            riotId: `${acc.gameName}#${acc.tagLine}`,
            puuid: acc.puuid,
          });
        }
      } catch {
        // Account not cached
      }
    }

    if (resolvedFriends.length < 2) return null;

    const matchFiles = await fs.readdir(matchesDir).catch(() => [] as string[]);
    if (matchFiles.length === 0) return null;

    const fetchedMatches: Array<{ match: RiotMatch; timeline: RiotTimeline }> = [];
    for (const file of matchFiles) {
      if (!file.endsWith(".json")) continue;
      try {
        const rawM = await fs.readFile(path.join(matchesDir, file), "utf8");
        const match = JSON.parse(rawM) as RiotMatch;
        if (!match?.info) continue;
        let timeline: RiotTimeline = {
          metadata: { matchId: match.metadata.matchId },
          info: { frames: [] },
        };
        try {
          const rawT = await fs.readFile(path.join(timelinesDir, file), "utf8");
          const parsedT = JSON.parse(rawT) as RiotTimeline;
          if (parsedT?.info) timeline = parsedT;
        } catch {
          // Solo match without timeline; still used for individual hours
        }
        fetchedMatches.push({ match, timeline });
      } catch {
        // Skip corrupt file
      }
    }

    if (fetchedMatches.length === 0) return null;

    const ranksByPuuid: Record<string, RiotLeagueEntry[]> = {};
    for (const f of resolvedFriends) {
      ranksByPuuid[f.puuid] = await fetchRankedEntriesByPuuid(f.puuid, DEFAULT_REGION, "", true);
    }

    const dataset = analyzeMatches({
      friends: resolvedFriends,
      matches: fetchedMatches,
      region: DEFAULT_REGION,
      ksThreshold: 0.5,
      excludedQueueIds: excludedQueueIds ?? DEFAULT_EXCLUDED_QUEUE_IDS,
      ranksByPuuid,
    });
    await writeLatestDataset(dataset);
    return dataset;
  } catch {
    return null;
  }
}

export async function GET() {
  const latest = await readLatestDataset();
  const isStaleSchema =
    !latest ||
    latest.players.some(
      (p) =>
        p.gamesPlayedTogether > 0 &&
        (p.avgOpScore === undefined ||
          p.championStats === undefined ||
          p.allMatchHistory === undefined)
    );
  if (latest && !isStaleSchema) {
    return NextResponse.json({ dataset: latest });
  }
  const rebuilt = await rebuildFromLocalCache();
  if (rebuilt) {
    return NextResponse.json({ dataset: rebuilt });
  }
  return NextResponse.json({ dataset: latest ?? null });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      rosterText?: string;
      region?: string;
      matchesPerPlayer?: number;
      fullSeason?: boolean;
      queueId?: number;
      excludedQueueIds?: number[];
      includedQueueIds?: number[];
      ksThreshold?: number;
      apiKey?: string;
      stream?: boolean;
    };

    const apiKey =
      body.apiKey?.trim() || (await readEnvLocalRiotKey()) || process.env.RIOT_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Missing RIOT_API_KEY. Add it to .env.local or paste a Riot API key in the Sync panel.",
        },
        { status: 400 }
      );
    }

    const region = body.region?.trim() || DEFAULT_REGION;
    const fullSeason = Boolean(body.fullSeason);
    const matchesPerPlayer = fullSeason
      ? 2000
      : Math.min(200, Math.max(5, Number(body.matchesPerPlayer ?? 200)));
    const seasonStartSeconds = fullSeason
      ? Math.floor(Date.UTC(new Date().getUTCFullYear(), 0, 8) / 1000)
      : undefined;
    const excludedQueueIds = Array.isArray(body.excludedQueueIds)
      ? body.excludedQueueIds.map(Number).filter((n) => Number.isFinite(n))
      : [];
    const includedQueueIds = Array.isArray(body.includedQueueIds)
      ? body.includedQueueIds.map(Number).filter((n) => Number.isFinite(n))
      : [];
    const ksThreshold = Math.min(0.9, Math.max(0.1, Number(body.ksThreshold ?? 0.5)));

    const friendsInput = parseRiotIds(body.rosterText ?? "");
    if (friendsInput.length < 2) {
      return NextResponse.json(
        { error: "Please provide at least 2 valid Riot IDs (Name#TAG)." },
        { status: 400 }
      );
    }

    const wantStream = Boolean(body.stream);
    const encoder = new TextEncoder();

    const runSync = async (
      emit?: (ev: SyncProgressEvent | { type: "done"; dataset: LeaderboardDataset } | { type: "error"; error: string; details?: string[] }) => void
    ): Promise<LeaderboardDataset | { error: string; status: number; details?: string[] }> => {
      const errors: string[] = [];
      const resolvedFriends: ResolvedFriend[] = [];
      const playerStatuses: SyncPlayerStatus[] = friendsInput.map((f) => ({
        riotId: f.raw,
        status: "pending",
      }));

      const accStartMs = Date.now();
      for (let idx = 0; idx < friendsInput.length; idx++) {
        const f = friendsInput[idx];
        if (req.signal.aborted) {
          return { error: "Sync cancelled.", status: 499 };
        }
        playerStatuses[idx] = { riotId: f.raw, status: "syncing", detail: "Resolving ID..." };
        emit?.({
          type: "progress",
          phase: "accounts",
          label: `Resolving accounts (${idx}/${friendsInput.length})...`,
          completed: idx,
          total: friendsInput.length,
          players: [...playerStatuses],
        });
        try {
          const account = await fetchAccountByRiotId(f.gameName, f.tagLine, region, apiKey);
          const resolvedId = `${account.gameName}#${account.tagLine}`;
          resolvedFriends.push({
            riotId: resolvedId,
            puuid: account.puuid,
          });
          playerStatuses[idx] = { riotId: resolvedId, status: "pending", detail: "Queued" };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`Failed to resolve ${f.raw}: ${msg}`);
          playerStatuses[idx] = { riotId: f.raw, status: "error", detail: "Failed" };
        }
      }

      if (resolvedFriends.length < 2) {
        return {
          error: "Could not resolve at least 2 Riot IDs. Check your API key, region, and Riot IDs.",
          status: 400,
          details: errors,
        };
      }

      // Count how many friends share each matchId so we only fetch timelines for shared games
      const matchOccurrences = new Map<string, number>();
      const soloCandidateSet = new Set<string>();
      const ranksByPuuid: Record<string, RiotLeagueEntry[]> = {};
      const listStartMs = Date.now();

      for (let idx = 0; idx < resolvedFriends.length; idx++) {
        const f = resolvedFriends[idx];
        if (req.signal.aborted) {
          return { error: "Sync cancelled.", status: 499 };
        }
        const stIdx = playerStatuses.findIndex((p) => p.riotId === f.riotId);
        if (stIdx >= 0) {
          playerStatuses[stIdx] = { riotId: f.riotId, status: "syncing", detail: "Fetching match list..." };
        }
        const doneBefore = idx;
        const elapsedSec = (Date.now() - listStartMs) / 1000;
        const etaSec =
          doneBefore > 0
            ? Math.ceil((elapsedSec / doneBefore) * (resolvedFriends.length - doneBefore))
            : undefined;
        emit?.({
          type: "progress",
          phase: "matchlists",
          label: `Fetching match lists (${idx + 1}/${resolvedFriends.length}: ${f.riotId.split("#")[0]})...`,
          completed: idx,
          total: resolvedFriends.length,
          etaSeconds: etaSec,
          players: [...playerStatuses],
        });

        ranksByPuuid[f.puuid] = await fetchRankedEntriesByPuuid(f.puuid, region, apiKey);
        try {
          const ids = await fetchMatchIdsByPuuid(
            f.puuid,
            region,
            apiKey,
            matchesPerPlayer,
            undefined,
            seasonStartSeconds
          );
          for (const id of ids) {
            matchOccurrences.set(id, (matchOccurrences.get(id) ?? 0) + 1);
          }
          for (const id of ids) {
            soloCandidateSet.add(id);
          }
          if (stIdx >= 0) {
            playerStatuses[stIdx] = {
              riotId: f.riotId,
              status: "done",
              detail: `${ids.length}G`,
            };
          }
        } catch (err) {
          errors.push(
            `Match list failed for ${f.riotId}: ${err instanceof Error ? err.message : String(err)}`
          );
          if (stIdx >= 0) {
            playerStatuses[stIdx] = { riotId: f.riotId, status: "error", detail: "List failed" };
          }
        }
      }

      const sharedCandidateIds = Array.from(matchOccurrences.entries())
        .filter(([, count]) => count >= 2)
        .map(([id]) => id);
      const sharedSet = new Set(sharedCandidateIds);
      const soloOnlyIds = Array.from(soloCandidateSet).filter((id) => !sharedSet.has(id));
      const totalMatchesToProcess = sharedCandidateIds.length + soloOnlyIds.length;
      let completedMatches = 0;
      const matchesStartMs = Date.now();
      void accStartMs;

      const emitMatchProgress = (phaseLabel: string) => {
        const elapsedSec = (Date.now() - matchesStartMs) / 1000;
        const etaSec =
          completedMatches >= 3
            ? Math.max(
                0,
                Math.ceil((elapsedSec / completedMatches) * (totalMatchesToProcess - completedMatches))
              )
            : undefined;
        emit?.({
          type: "progress",
          phase: "matches",
          label: phaseLabel,
          completed: completedMatches,
          total: Math.max(1, totalMatchesToProcess),
          etaSeconds: etaSec,
          players: [...playerStatuses],
        });
      };

      emitMatchProgress(`Fetching 0/${totalMatchesToProcess} matches...`);

      const fetchedMatches: Array<{ match: RiotMatch; timeline: RiotTimeline }> = [];
      const BATCH_SIZE = 3;

      for (let i = 0; i < sharedCandidateIds.length; i += BATCH_SIZE) {
        if (req.signal.aborted) {
          return { error: "Sync cancelled.", status: 499 };
        }
        const batch = sharedCandidateIds.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(
          batch.map(async (matchId) => {
            const [match, timeline] = await Promise.all([
              fetchMatch(matchId, region, apiKey),
              fetchMatchTimeline(matchId, region, apiKey),
            ]);
            return { match, timeline };
          })
        );

        for (let idx = 0; idx < settled.length; idx++) {
          const res = settled[idx];
          if (res.status === "fulfilled") {
            fetchedMatches.push(res.value);
          } else {
            errors.push(`Failed match ${batch[idx]}: ${res.reason}`);
          }
        }
        completedMatches += batch.length;
        emitMatchProgress(
          `Fetching shared matches & timelines (${Math.min(completedMatches, totalMatchesToProcess)}/${totalMatchesToProcess})...`
        );
      }

      for (let i = 0; i < soloOnlyIds.length; i += BATCH_SIZE) {
        if (req.signal.aborted) {
          return { error: "Sync cancelled.", status: 499 };
        }
        const batch = soloOnlyIds.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(
          batch.map((matchId) => fetchMatch(matchId, region, apiKey))
        );
        for (let idx = 0; idx < settled.length; idx++) {
          const res = settled[idx];
          if (res.status === "fulfilled") {
            fetchedMatches.push({
              match: res.value,
              timeline: { metadata: { matchId: batch[idx] }, info: { frames: [] } },
            });
          } else if (errors.length < 15) {
            errors.push(`Failed solo match ${batch[idx]}: ${res.reason}`);
          }
        }
        completedMatches += batch.length;
        emitMatchProgress(
          `Fetching solo/season matches (${Math.min(completedMatches, totalMatchesToProcess)}/${totalMatchesToProcess})...`
        );
      }

      emit?.({
        type: "progress",
        phase: "analyzing",
        label: `Analyzing ${fetchedMatches.length} matches & timelines...`,
        completed: totalMatchesToProcess,
        total: Math.max(1, totalMatchesToProcess),
        etaSeconds: 0,
        players: [...playerStatuses],
      });

      const dataset = analyzeMatches({
        friends: resolvedFriends,
        matches: fetchedMatches,
        region,
        ksThreshold,
        excludedQueueIds,
        includedQueueIds,
        ranksByPuuid,
        errors,
      });

      if (fetchedMatches.length > 0 || errors.length === 0) {
        await writeLatestDataset(dataset);
      }
      return dataset;
    };

    if (wantStream) {
      const stream = new ReadableStream({
        async start(controller) {
          const emit = (obj: unknown) => {
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
            } catch {
              // Stream closed
            }
          };
          try {
            const result = await runSync((ev) => emit(ev));
            if ("error" in result) {
              emit({ type: "error", error: result.error, details: result.details });
            } else {
              emit({ type: "done", dataset: result });
            }
          } catch (err) {
            emit({
              type: "error",
              error: err instanceof Error ? err.message : "Unexpected server error",
            });
          } finally {
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "application/x-ndjson",
          "Cache-Control": "no-cache",
        },
      });
    }

    const result = await runSync();
    if ("error" in result) {
      return NextResponse.json(
        { error: result.error, details: result.details },
        { status: result.status }
      );
    }
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      { status: 500 }
    );
  }
}

