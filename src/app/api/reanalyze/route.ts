import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { analyzeMatches, ResolvedFriend } from "@/lib/analyzer";
import {
  fetchRankedEntriesByPuuid,
  getRegionalCluster,
  RiotAccount,
  RiotLeagueEntry,
  RiotMatch,
  RiotTimeline,
} from "@/lib/riot-api";
import { DEFAULT_REGION, DEFAULT_ROSTER_TEXT, parseRiotIds } from "@/lib/roster";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      rosterText?: string;
      region?: string;
      ksThreshold?: number;
      excludedQueueIds?: number[];
    };

    const region = body.region?.trim() || DEFAULT_REGION;
    const ksThreshold = Math.min(0.9, Math.max(0.1, Number(body.ksThreshold ?? 0.5)));
    const excludedQueueIds = Array.isArray(body.excludedQueueIds)
      ? body.excludedQueueIds.map(Number).filter((n) => Number.isFinite(n))
      : [];

    const friendsInput = parseRiotIds(body.rosterText || DEFAULT_ROSTER_TEXT);
    const cacheDir = path.join(process.cwd(), ".cache");
    const accountsDir = path.join(cacheDir, "accounts");
    const matchesDir = path.join(cacheDir, "matches");
    const timelinesDir = path.join(cacheDir, "timelines");
    const cluster = getRegionalCluster(region);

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

    if (resolvedFriends.length < 2) {
      return NextResponse.json(
        { error: "Not enough cached accounts for this roster. Click Sync Live Riot Data once." },
        { status: 400 }
      );
    }

    const matchFiles = await fs.readdir(matchesDir).catch(() => [] as string[]);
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

    const ranksByPuuid: Record<string, RiotLeagueEntry[]> = {};
    for (const f of resolvedFriends) {
      ranksByPuuid[f.puuid] = await fetchRankedEntriesByPuuid(f.puuid, region, "", true);
    }

    const dataset = analyzeMatches({
      friends: resolvedFriends,
      matches: fetchedMatches,
      region,
      ksThreshold,
      excludedQueueIds,
      ranksByPuuid,
    });

    return NextResponse.json(dataset);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reanalyze cache" },
      { status: 500 }
    );
  }
}

