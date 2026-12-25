import { FriendInput } from "./types";

export const DEFAULT_REGION = "NA1";

export const DEFAULT_ROSTER_TEXT = [
  "Pointy n Shooty #8961",
  "Bïg P#HELP",
  "Sheik#8008",
  "Bigger A#1234",
  "Biggest O#GPT",
  "Corkscrew#1234",
  "DR EASYMONEY#7880",
  "Snowyć#NA1",
  "Special K#1208",
].join("\n");

export const SECOND_ROSTER_TEXT = [
  "BeardedDog#3672",
  "Machiavelli#48L",
  "SKY#TRlP",
  "soony#0060",
  "zees007#zee",
].join("\n");

export function parseRiotIds(input: string): FriendInput[] {
  const seen = new Set<string>();
  const results: FriendInput[] = [];

  for (const line of input.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const hashIdx = trimmed.lastIndexOf("#");
    if (hashIdx <= 0 || hashIdx === trimmed.length - 1) continue;

    const gameName = trimmed.slice(0, hashIdx).trim();
    const tagLine = trimmed.slice(hashIdx + 1).trim();
    if (!gameName || !tagLine) continue;

    const normalizedKey = `${gameName.toLowerCase()}#${tagLine.toLowerCase()}`;
    if (seen.has(normalizedKey)) continue;
    seen.add(normalizedKey);

    results.push({
      raw: `${gameName}#${tagLine}`,
      gameName,
      tagLine,
    });
  }

  return results;
}

