const DEFAULT_DDRAGON_VERSION = "16.24.1";

let cachedVersion: string | null = null;
let pendingFetch: Promise<string> | null = null;

export async function getLatestDdragonVersion(): Promise<string> {
  if (cachedVersion) return cachedVersion;
  if (pendingFetch) return pendingFetch;
  pendingFetch = fetch("https://ddragon.leagueoflegends.com/api/versions.json")
    .then((res) => (res.ok ? (res.json() as Promise<string[]>) : []))
    .then((versions) => {
      cachedVersion = versions[0] || DEFAULT_DDRAGON_VERSION;
      return cachedVersion;
    })
    .catch(() => DEFAULT_DDRAGON_VERSION);
  return pendingFetch;
}

const CHAMPION_ALIASES: Record<string, string> = {
  fiddlesticks: "Fiddlesticks",
  wukong: "MonkeyKing",
  renataglasc: "Renata",
  "renata glasc": "Renata",
  nunu: "Nunu",
  "nunu & willump": "Nunu",
};

const CHAMPION_DISPLAY_NAMES: Record<string, string> = {
  MonkeyKing: "Wukong",
  FiddleSticks: "Fiddlesticks",
  Chogath: "Cho'Gath",
  Khazix: "Kha'Zix",
  Kaisa: "Kai'Sa",
  Belveth: "Bel'Veth",
  KogMaw: "Kog'Maw",
  RekSai: "Rek'Sai",
  Velkoz: "Vel'Koz",
  LeeSin: "Lee Sin",
  MasterYi: "Master Yi",
  MissFortune: "Miss Fortune",
  TwistedFate: "Twisted Fate",
  TahmKench: "Tahm Kench",
  AurelionSol: "Aurelion Sol",
  DrMundo: "Dr. Mundo",
  JarvanIV: "Jarvan IV",
  XinZhao: "Xin Zhao",
  Renata: "Renata Glasc",
  Nunu: "Nunu & Willump",
};

export function displayChampionName(championName: string): string {
  return CHAMPION_DISPLAY_NAMES[championName] ?? championName;
}

export function championIconUrl(championName: string, version = cachedVersion ?? DEFAULT_DDRAGON_VERSION): string {
  if (!championName) return "";
  const trimmed = championName.trim();
  const alias = CHAMPION_ALIASES[trimmed.toLowerCase()];
  const key = alias ?? trimmed.replace(/[^a-zA-Z0-9]/g, "");
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${key}.png`;
}
