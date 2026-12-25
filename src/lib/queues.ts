export function queueLabel(queueId: number): string {
  switch (queueId) {
    case 420:
      return "Ranked Solo/Duo";
    case 440:
      return "Ranked Flex";
    case 400:
      return "Normal Draft";
    case 430:
      return "Normal Blind";
    case 450:
      return "ARAM";
    case 480:
      return "Swiftplay";
    case 490:
      return "Quickplay";
    case 700:
    case 710:
      return "Clash";
    case 720:
      return "ARAM Clash";
    case 900:
    case 1010:
    case 1900:
      return "URF / ARURF";
    case 1020:
      return "One for All";
    case 1300:
      return "Nexus Blitz";
    case 1400:
      return "Ultimate Spellbook";
    case 1700:
    case 1710:
    case 1740:
    case 1750:
      return "Arena";
    case 2300:
      return "Brawl";
    case 2400:
      return "ARAM: Mayhem";
    default:
      return `Queue ${queueId}`;
  }
}

export const EXCLUDABLE_QUEUE_GROUPS: Array<{ label: string; queueIds: number[] }> = [
  { label: "ARAM", queueIds: [450] },
  { label: "ARAM: Mayhem", queueIds: [2400] },
  { label: "Arena", queueIds: [1700, 1710, 1740, 1750] },
  { label: "Swiftplay", queueIds: [480] },
  { label: "Quickplay", queueIds: [490] },
  { label: "Normal Draft", queueIds: [400] },
  { label: "Normal Blind", queueIds: [430] },
  { label: "Ranked Flex", queueIds: [440] },
  { label: "Ranked Solo/Duo", queueIds: [420] },
  { label: "Clash", queueIds: [700, 710, 720] },
  { label: "Brawl / Rotating", queueIds: [900, 1010, 1020, 1300, 1400, 1900, 2300] },
];

export const DEFAULT_EXCLUDED_QUEUE_IDS: number[] = [
  450, // ARAM
  2400, // ARAM: Mayhem
  1700, 1710, 1740, 1750, // Arena
  900, 1010, 1020, 1300, 1400, 1900, 2300, // URF / Rotating / Brawl
];

