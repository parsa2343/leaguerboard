"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  ClipboardList,
  Flame,
  GitCompareArrows,
  History,
  Info,
  Map as MapIcon,
  Radio,
  RefreshCw,
  Search,
  Skull,
  Swords,
  Trees,
  Trophy,
  User,
  Users,
  X,
} from "lucide-react";
import { CarryVisionView } from "@/components/CarryVisionView";
import { ChampionStolenView } from "@/components/ChampionStolenView";
import { DuoSynergyView } from "@/components/DuoSynergyView";
import { HeadToHeadView } from "@/components/HeadToHeadView";
import { KillStealsView } from "@/components/KillStealsView";
import { LeaderboardSidebar } from "@/components/LeaderboardSidebar";
import { MapLanesView } from "@/components/MapLanesView";
import { MatchHistoryView } from "@/components/MatchHistoryView";
import { PingsView } from "@/components/PingsView";
import { PipView } from "@/components/PipView";
import { PlayerSpotlightView } from "@/components/PlayerSpotlightView";
import { RosterSyncView } from "@/components/RosterSyncView";
import { StatLeadersSidebar } from "@/components/StatLeadersSidebar";
import { TaxView } from "@/components/TaxView";
import { buildDemoDataset } from "@/lib/demo-data";
import { DEFAULT_EXCLUDED_QUEUE_IDS, queueLabel } from "@/lib/queues";
import { DEFAULT_REGION, DEFAULT_ROSTER_TEXT, SECOND_ROSTER_TEXT } from "@/lib/roster";
import { LeaderboardDataset, RosterPreset, SyncProgressEvent } from "@/lib/types";

const PRESETS_STORAGE_KEY = "leaguerboard_roster_presets_v1";
const ACTIVE_PRESET_KEY = "leaguerboard_active_preset_v1";
const API_KEY_STORAGE_KEY = "leaguerboard_riot_api_key";
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "true";

const STATIC_SNAPSHOT_BY_PRESET: Record<string, string> = {
  "default-na1-squad": "default-na1-squad.json",
  "second-na1-squad": "second-na1-squad.json",
};

function createDefaultPresets(): RosterPreset[] {
  return [
    {
      id: "default-na1-squad",
      name: "Main NA1 Squad",
      rosterText: DEFAULT_ROSTER_TEXT,
      region: DEFAULT_REGION,
      ksThreshold: 0.5,
      excludedQueueIds: DEFAULT_EXCLUDED_QUEUE_IDS,
    },
    {
      id: "second-na1-squad",
      name: "Second NA1 Squad",
      rosterText: SECOND_ROSTER_TEXT,
      region: DEFAULT_REGION,
      ksThreshold: 0.5,
      excludedQueueIds: DEFAULT_EXCLUDED_QUEUE_IDS,
    },
  ];
}

type TabId =
  | "killsteals"
  | "champions"
  | "player"
  | "headtohead"
  | "matches"
  | "synergy"
  | "carry"
  | "map"
  | "pings"
  | "tax"
  | "pip"
  | "roster";

function createEmptyDataset(region: string): LeaderboardDataset {
  return {
    source: "riot",
    region,
    lastSyncedAt: "",
    matchesAnalyzed: 0,
    sharedMatchesCount: 0,
    ksThreshold: 0.5,
    players: [],
    duos: [],
    recentSteals: [],
    sharedMatches: [],
  };
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("killsteals");
  const [rosterText, setRosterText] = useState(DEFAULT_ROSTER_TEXT);
  const [region, setRegion] = useState(DEFAULT_REGION);
  const [excludedQueueIds, setExcludedQueueIds] = useState<number[]>(DEFAULT_EXCLUDED_QUEUE_IDS);
  const [presets, setPresets] = useState<RosterPreset[]>(() => createDefaultPresets());
  const [activePresetId, setActivePresetId] = useState<string>("default-na1-squad");
  const [dataset, setDataset] = useState<LeaderboardDataset>(() =>
    createEmptyDataset(DEFAULT_REGION)
  );
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [ksThresholdPct, setKsThresholdPct] = useState(50);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<SyncProgressEvent | null>(null);
  const [focusedPlayerId, setFocusedPlayerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<"ladder" | "leaders" | null>(null);
  const [allQueueGroups, setAllQueueGroups] = useState<Array<{ label: string; queueIds: number[] }>>([]);
  const captureRef = useRef<HTMLElement | null>(null);
  const syncAbortRef = useRef<AbortController | null>(null);

  const dateRange = useMemo(() => {
    if (dataset.sharedMatches.length === 0) return null;
    let minTs = Infinity;
    let maxTs = 0;
    for (const m of dataset.sharedMatches) {
      if (m.gameCreation < minTs) minTs = m.gameCreation;
      if (m.gameCreation > maxTs) maxTs = m.gameCreation;
    }
    if (!Number.isFinite(minTs) || maxTs === 0) return null;
    const fmt = (ms: number) =>
      new Date(ms).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    return { since: fmt(minTs), latest: fmt(maxTs) };
  }, [dataset.sharedMatches]);

  const registerQueuesFromDataset = (ds: LeaderboardDataset) => {
    const map = new Map<string, Set<number>>();
    for (const m of ds.sharedMatches) {
      const label = queueLabel(m.queueId);
      const set = map.get(label) ?? new Set<number>();
      set.add(m.queueId);
      map.set(label, set);
    }
    setAllQueueGroups((prev) => {
      const merged = new Map<string, Set<number>>();
      for (const g of prev) {
        merged.set(g.label, new Set(g.queueIds));
      }
      for (const [label, ids] of map.entries()) {
        const set = merged.get(label) ?? new Set<number>();
        for (const id of ids) set.add(id);
        merged.set(label, set);
      }
      return Array.from(merged.entries())
        .map(([label, ids]) => ({ label, queueIds: Array.from(ids) }))
        .sort((a, b) => a.label.localeCompare(b.label));
    });
  };

  const ksDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reanalyzeWith = async (nextExcluded: number[], nextThresholdPct: number) => {
    if (IS_STATIC_EXPORT) return;
    setIsReanalyzing(true);
    try {
      const res = await fetch("/api/reanalyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rosterText,
          region,
          ksThreshold: nextThresholdPct / 100,
          excludedQueueIds: nextExcluded,
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as LeaderboardDataset;
        setDataset(updated);
      }
    } finally {
      setIsReanalyzing(false);
    }
  };

  const handleToggleLiveQueue = async (queueIds: number[]) => {
    const allExcluded = queueIds.every((id) => excludedQueueIds.includes(id));
    const nextExcluded = allExcluded
      ? excludedQueueIds.filter((id) => !queueIds.includes(id))
      : Array.from(new Set([...excludedQueueIds, ...queueIds]));

    setExcludedQueueIds(nextExcluded);
    await reanalyzeWith(nextExcluded, ksThresholdPct);
  };

  const handleKsThresholdChange = (nextPct: number) => {
    const clamped = Math.min(80, Math.max(20, Math.round(nextPct)));
    setKsThresholdPct(clamped);
    if (ksDebounceRef.current) clearTimeout(ksDebounceRef.current);
    ksDebounceRef.current = setTimeout(() => {
      void reanalyzeWith(excludedQueueIds, clamped);
    }, 200);
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dataset.players;
    return dataset.players.filter((p) => p.riotId.toLowerCase().includes(q));
  }, [dataset.players, searchQuery]);

  const handleSelectFocusedPlayer = (riotId: string, switchToSpotlight = true) => {
    setFocusedPlayerId(riotId);
    setSearchQuery(riotId.split("#")[0]);
    setSearchOpen(false);
    if (switchToSpotlight) {
      setActiveTab("player");
    }
  };

  const handleClearFocus = () => {
    setFocusedPlayerId(null);
    setSearchQuery("");
    setSearchOpen(false);
  };

  useEffect(() => {
    try {
      const defaults = createDefaultPresets();
      const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
      const savedActive = localStorage.getItem(ACTIVE_PRESET_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RosterPreset[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Ensure both built-in squads exist even if an older single-preset list was cached
          const merged = [...parsed];
          for (const def of defaults) {
            if (!merged.some((p) => p.id === def.id)) {
              merged.push(def);
            }
          }
          setPresets(merged);
          const matched =
            savedActive && merged.find((p) => p.id === savedActive)
              ? merged.find((p) => p.id === savedActive)!
              : merged[0];
          setActivePresetId(matched.id);
          setRosterText(matched.rosterText);
          setRegion(matched.region);
          setExcludedQueueIds(
            matched.excludedQueueIds && matched.excludedQueueIds.length > 0
              ? matched.excludedQueueIds
              : DEFAULT_EXCLUDED_QUEUE_IDS
          );
        }
      }
    } catch {
      // Ignore localStorage read errors
    }
  }, []);

  const handlePersistPresets = (next: RosterPreset[], nextActiveId: string) => {
    setPresets(next);
    setActivePresetId(nextActiveId);
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(ACTIVE_PRESET_KEY, nextActiveId);
    } catch {
      // Ignore localStorage write errors
    }
  };

  const loadStaticSnapshot = async (presetId?: string): Promise<boolean> => {
    const fileName =
      (presetId && STATIC_SNAPSHOT_BY_PRESET[presetId]) || "default-na1-squad.json";
    try {
      const snapRes = await fetch(`${BASE_PATH}/data/${fileName}`);
      if (!snapRes.ok) return false;
      const snap = (await snapRes.json()) as LeaderboardDataset;
      if (snap && Array.isArray(snap.players)) {
        setDataset(snap);
        registerQueuesFromDataset(snap);
        if (snap.region) setRegion(snap.region);
        setFocusedPlayerId(null);
        setSearchQuery("");
        return true;
      }
    } catch {
      // Ignore missing static snapshot
    }
    return false;
  };

  const handleSelectPresetAndSync = async (preset: RosterPreset, autoSync = false) => {
    const effectiveExcluded =
      preset.excludedQueueIds && preset.excludedQueueIds.length > 0
        ? preset.excludedQueueIds
        : DEFAULT_EXCLUDED_QUEUE_IDS;
    setActivePresetId(preset.id);
    setRosterText(preset.rosterText);
    setRegion(preset.region);
    setExcludedQueueIds(effectiveExcluded);
    try {
      localStorage.setItem(ACTIVE_PRESET_KEY, preset.id);
    } catch {
      // Ignore
    }
    if (IS_STATIC_EXPORT && STATIC_SNAPSHOT_BY_PRESET[preset.id]) {
      setIsReanalyzing(true);
      try {
        await loadStaticSnapshot(preset.id);
      } finally {
        setIsReanalyzing(false);
      }
      return;
    }
    if (autoSync) {
      await handleSyncLive({
        rosterText: preset.rosterText,
        region: preset.region,
        matchesPerPlayer: 200,
        excludedQueueIds: effectiveExcluded,
        ksThreshold: preset.ksThreshold === 0.15 ? 0.5 : preset.ksThreshold,
      });
    }
  };

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        if (IS_STATIC_EXPORT) {
          let initialPresetId = "default-na1-squad";
          try {
            const savedActive = localStorage.getItem(ACTIVE_PRESET_KEY);
            if (savedActive && STATIC_SNAPSHOT_BY_PRESET[savedActive]) {
              initialPresetId = savedActive;
            }
          } catch {
            // Ignore
          }
          if (!cancelled) {
            await loadStaticSnapshot(initialPresetId);
          }
          return;
        }

        const res = await fetch("/api/sync", { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as { dataset?: LeaderboardDataset | null };
          if (!cancelled && json.dataset && Array.isArray(json.dataset.players)) {
            registerQueuesFromDataset(json.dataset);
            const activeRegion = json.dataset.region || DEFAULT_REGION;
            if (json.dataset.region) setRegion(json.dataset.region);

            let activeRoster = DEFAULT_ROSTER_TEXT;
            let activeExcluded = DEFAULT_EXCLUDED_QUEUE_IDS;
            try {
              const rawPresets = localStorage.getItem(PRESETS_STORAGE_KEY);
              const savedActive = localStorage.getItem(ACTIVE_PRESET_KEY);
              if (rawPresets) {
                const parsed = JSON.parse(rawPresets) as RosterPreset[];
                const matched =
                  (savedActive && parsed.find((p) => p.id === savedActive)) || parsed[0];
                if (matched) {
                  activeRoster = matched.rosterText;
                  if (matched.excludedQueueIds && matched.excludedQueueIds.length > 0) {
                    activeExcluded = matched.excludedQueueIds;
                  }
                }
              }
            } catch {
              // Ignore
            }

            // Ensure default Summoner's Rift-only filter & 50% even-share KS rule on startup
            const reRes = await fetch("/api/reanalyze", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                rosterText: activeRoster,
                region: activeRegion,
                ksThreshold: 0.5,
                excludedQueueIds: activeExcluded,
              }),
            });
            if (!cancelled && reRes.ok) {
              const filtered = (await reRes.json()) as LeaderboardDataset;
              setDataset(filtered);
            } else if (!cancelled) {
              setDataset(json.dataset);
            }
            return;
          }
        }
        // No cached dataset yet: attempt automatic initial live sync using .env.local key
        const syncRes = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rosterText: DEFAULT_ROSTER_TEXT,
            region: DEFAULT_REGION,
            matchesPerPlayer: 200,
            excludedQueueIds: DEFAULT_EXCLUDED_QUEUE_IDS,
            ksThreshold: 0.5,
          }),
        });
        if (!cancelled && syncRes.ok) {
          const live = (await syncRes.json()) as LeaderboardDataset;
          setDataset(live);
          registerQueuesFromDataset(live);
          if (live.region) setRegion(live.region);
          return;
        }
        await loadStaticSnapshot();
      } catch {
        await loadStaticSnapshot();
      } finally {
        if (!cancelled) setIsLoadingInitial(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveDemo = (
    newRoster: string,
    newRegion: string,
    ksThreshold: number,
    newExcluded: number[]
  ) => {
    setRosterText(newRoster);
    setRegion(newRegion);
    setExcludedQueueIds(newExcluded);
    setSyncError(null);
    setDataset(buildDemoDataset(newRoster, newRegion, ksThreshold, newExcluded));
    setActiveTab("killsteals");
  };

  const handleCancelSync = () => {
    syncAbortRef.current?.abort();
  };

  const handleAddPlayerAndSync = async (newRiotId: string) => {
    const updatedRoster = rosterText.trim()
      ? `${rosterText.trim()}\n${newRiotId}`
      : newRiotId;
    setRosterText(updatedRoster);

    const nextPresets = presets.map((p) =>
      p.id === activePresetId ? { ...p, rosterText: updatedRoster } : p
    );
    handlePersistPresets(nextPresets, activePresetId);

    await handleSyncLive({
      rosterText: updatedRoster,
      region,
      matchesPerPlayer: 200,
      excludedQueueIds,
      ksThreshold: dataset.ksThreshold,
    });
  };

  const handleSyncLive = async (params: {
    rosterText: string;
    region: string;
    matchesPerPlayer: number;
    fullSeason?: boolean;
    excludedQueueIds: number[];
    includedQueueIds?: number[];
    ksThreshold: number;
    apiKey?: string;
  }) => {
    syncAbortRef.current?.abort();
    const controller = new AbortController();
    syncAbortRef.current = controller;

    setIsSyncing(true);
    setSyncError(null);
    setSyncProgress(null);
    setRosterText(params.rosterText);
    setRegion(params.region);
    setExcludedQueueIds(params.excludedQueueIds);

    try {
      let savedApiKey: string | undefined;
      try {
        savedApiKey = localStorage.getItem(API_KEY_STORAGE_KEY)?.trim() || undefined;
      } catch {
        // Ignore localStorage read errors
      }
      const effectiveApiKey = params.apiKey?.trim() || savedApiKey;
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, apiKey: effectiveApiKey, stream: true }),
        signal: controller.signal,
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("ndjson") || !res.body) {
        const json = await res.json();
        if (!res.ok) {
          setSyncError(json.error || "Sync failed");
          return;
        }
        const live = json as LeaderboardDataset;
        setDataset(live);
        registerQueuesFromDataset(live);
        setActiveTab("killsteals");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalDataset: LeaderboardDataset | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const ev = JSON.parse(trimmed) as
            | SyncProgressEvent
            | { type: "done"; dataset: LeaderboardDataset }
            | { type: "error"; error: string };
          if (ev.type === "progress") {
            setSyncProgress(ev);
          } else if (ev.type === "error") {
            setSyncError(ev.error || "Sync failed");
            return;
          } else if (ev.type === "done") {
            finalDataset = ev.dataset;
          }
        }
      }

      if (finalDataset) {
        if (finalDataset.matchesAnalyzed === 0 && (finalDataset.errors?.length ?? 0) > 0) {
          setSyncError(finalDataset.errors!.slice(0, 3).join(" | "));
          return;
        }
        setDataset(finalDataset);
        registerQueuesFromDataset(finalDataset);
        setActiveTab("killsteals");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setSyncError("Sync stopped.");
      } else {
        setSyncError(err instanceof Error ? err.message : "Network error during sync");
      }
    } finally {
      if (syncAbortRef.current === controller) {
        syncAbortRef.current = null;
      }
      setIsSyncing(false);
      setSyncProgress(null);
    }
  };

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "killsteals", label: "Kill Steals & Victims", icon: <Skull className="h-4 w-4" /> },
    { id: "champions", label: "Champion Steals", icon: <Award className="h-4 w-4" /> },
    { id: "player", label: "Player Spotlight", icon: <User className="h-4 w-4" /> },
    { id: "headtohead", label: "Head-to-Head", icon: <GitCompareArrows className="h-4 w-4" /> },
    { id: "matches", label: "Match History", icon: <History className="h-4 w-4" /> },
    { id: "synergy", label: "Games & Duo Synergy", icon: <Users className="h-4 w-4" /> },
    { id: "carry", label: "Carry & Vision", icon: <Flame className="h-4 w-4" /> },
    { id: "map", label: "Rift Map & Lanes", icon: <MapIcon className="h-4 w-4" /> },
    { id: "pings", label: "Pings", icon: <Radio className="h-4 w-4" /> },
    { id: "tax", label: "Minion & Camp Tax", icon: <Trees className="h-4 w-4" /> },
    { id: "pip", label: "Improvement Plan", icon: <ClipboardList className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen overflow-x-clip bg-hextech-bg">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-hextech-border bg-hextech-panel/90 backdrop-blur lg:static">
        <div className="mx-auto flex max-w-[1680px] flex-col justify-between gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3.5 xl:flex-row xl:items-center">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hextech-gold/40 bg-hextech-card text-hextech-gold sm:h-10 sm:w-10">
                <Swords className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-hextech-goldLight sm:text-xl">
                  Leaguerboard
                </h1>
                <p className="truncate text-[11px] text-slate-400 sm:text-xs">
                  {dataset.region} &bull; {dataset.players.length} Players &bull;{" "}
                  {dataset.sharedMatchesCount} Shared
                  <span className="hidden sm:inline">
                    {dataset.matchesAnalyzed > dataset.sharedMatchesCount && (
                      <span> ({dataset.matchesAnalyzed} total analyzed)</span>
                    )}
                    {dateRange && <span> &bull; Since {dateRange.since}</span>}
                  </span>
                </p>
              </div>
            </div>

            {/* Compact mobile drawer buttons */}
            <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileDrawer("ladder")}
                title="Open Ranked Ladder"
                className="inline-flex items-center gap-1 rounded-lg border border-hextech-border bg-hextech-card px-2.5 py-1.5 text-[11px] font-medium text-hextech-goldLight"
              >
                <Trophy className="h-3.5 w-3.5 text-hextech-gold" />
                <span className="hidden sm:inline">Ladder</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileDrawer("leaders")}
                title="Open #1 Stat Leaders"
                className="inline-flex items-center gap-1 rounded-lg border border-hextech-border bg-hextech-card px-2.5 py-1.5 text-[11px] font-medium text-hextech-goldLight"
              >
                <Award className="h-3.5 w-3.5 text-hextech-blue" />
                <span className="hidden sm:inline">Leaders</span>
              </button>
            </div>
          </div>

          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {/* Global Player Search */}
            <div className="relative shrink-0">
              <div className="flex items-center rounded-lg border border-hextech-border bg-hextech-bg px-2.5 py-1.5 focus-within:border-hextech-gold">
                <Search className="mr-1.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && searchMatches[0]) {
                      e.preventDefault();
                      handleSelectFocusedPlayer(searchMatches[0].riotId);
                    }
                  }}
                  placeholder="Search player..."
                  className="w-28 bg-transparent text-xs text-hextech-goldLight placeholder:text-slate-500 focus:outline-none sm:w-44"
                />
                {(searchQuery || focusedPlayerId) && (
                  <button
                    type="button"
                    onClick={handleClearFocus}
                    title="Clear player focus"
                    className="ml-1 text-slate-400 hover:text-hextech-red"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {searchOpen && searchMatches.length > 0 && (
                <div className="fixed left-3 right-3 top-24 z-50 max-h-60 overflow-y-auto rounded-lg border border-hextech-border bg-hextech-panel py-1 shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-1 sm:w-56">
                  {searchMatches.map((p) => (
                    <button
                      key={p.riotId}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectFocusedPlayer(p.riotId);
                      }}
                      className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition hover:bg-hextech-card sm:py-1.5 ${focusedPlayerId === p.riotId
                          ? "font-semibold text-hextech-gold"
                          : "text-slate-200"
                        }`}
                    >
                      <span className="truncate">{p.riotId}</span>
                      <span className="ml-2 shrink-0 text-[11px] text-hextech-red">
                        {p.killSteals} KS
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <span
              className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium sm:inline-flex ${dataset.source === "riot"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-hextech-blue/40 bg-hextech-blue/10 text-hextech-blue"
                }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${dataset.source === "riot" ? "bg-emerald-400" : "bg-hextech-blue"
                  }`}
              />
              {dataset.source === "riot" ? "Live Riot Data" : "Demo Preview Mode"}
            </span>

            <button
              type="button"
              onClick={() => setShowGuide(true)}
              title="Definitions, formulas, and match date range"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-hextech-border bg-hextech-card px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-hextech-gold hover:text-hextech-gold sm:px-3"
            >
              <Info className="h-3.5 w-3.5 text-hextech-blue" />
              Guide
            </button>

            <select
              value={activePresetId}
              disabled={isSyncing}
              onChange={(e) => {
                const chosen = presets.find((p) => p.id === e.target.value);
                if (chosen) void handleSelectPresetAndSync(chosen, true);
              }}
              title="Switch friend group preset and auto-sync"
              className="shrink-0 rounded-lg border border-hextech-border bg-hextech-bg px-2.5 py-1.5 text-xs font-medium text-hextech-goldLight focus:border-hextech-gold focus:outline-none disabled:opacity-50"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={isSyncing}
              onClick={() =>
                void handleSyncLive({
                  rosterText,
                  region,
                  matchesPerPlayer: 200,
                  excludedQueueIds,
                  ksThreshold: dataset.ksThreshold,
                })
              }
              title="Sync live Riot data for the current group"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-hextech-gold px-2.5 py-1.5 text-xs font-semibold text-hextech-bg transition hover:bg-hextech-goldLight disabled:opacity-50 sm:px-3"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Syncing..." : "Sync"}</span>
              <span className="hidden sm:inline">{isSyncing ? "" : "Live Data"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("roster")}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${activeTab === "roster"
                  ? "border-hextech-gold bg-hextech-gold/25 text-hextech-goldLight"
                  : "border-hextech-gold/50 bg-hextech-gold/10 text-hextech-gold hover:bg-hextech-gold/20"
                }`}
            >
              <span className="sm:hidden">Settings</span>
              <span className="hidden sm:inline">Roster &amp; Settings</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="no-scrollbar mx-auto flex max-w-[1680px] flex-nowrap items-center gap-x-1 gap-y-0.5 overflow-x-auto px-3 sm:px-6 md:flex-wrap md:overflow-visible">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-medium transition-colors sm:text-sm ${active
                    ? "border-hextech-gold text-hextech-goldLight"
                    : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Layout: Left Ranked Sidebar + Active Page + Right #1 Stat Leaders */}
      <div className="mx-auto flex max-w-[1680px] flex-col gap-6 px-3 pb-24 pt-4 sm:px-6 sm:pt-6 lg:flex-row lg:pb-6">
        <div className="hidden lg:block lg:shrink-0">
          <LeaderboardSidebar
            players={dataset.players}
            sharedMatches={dataset.sharedMatches}
            excludedQueueIds={excludedQueueIds}
            totalHoursPlayed={dataset.totalHoursPlayed}
            focusedPlayerId={focusedPlayerId}
            isSyncing={isSyncing}
            onSelectPlayer={(id) => handleSelectFocusedPlayer(id, true)}
            onAddPlayer={handleAddPlayerAndSync}
          />
        </div>

        <main ref={captureRef} className="min-w-0 flex-1">
          {isLoadingInitial && dataset.players.length === 0 ? (
            <div className="rounded-xl border border-hextech-border bg-hextech-card p-10 text-center">
              <div className="text-base font-semibold text-hextech-goldLight">
                Loading your Riot match data...
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Checking local cache and syncing shared NA1 games.
              </p>
            </div>
          ) : dataset.players.length === 0 && activeTab !== "roster" ? (
            <div className="rounded-xl border border-hextech-border bg-hextech-card p-10 text-center">
              <div className="text-base font-semibold text-hextech-goldLight">
                No Riot Data Loaded Yet
              </div>
              <p className="mt-1 text-sm text-slate-400">
                Add your <code className="text-hextech-blue">RIOT_API_KEY</code> in{" "}
                <code className="text-hextech-blue">.env.local</code> or open{" "}
                <strong className="text-hextech-gold">Roster &amp; Riot Sync</strong> to pull your group&apos;s matches.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("roster")}
                className="mt-4 rounded-lg bg-hextech-gold px-4 py-2 text-sm font-semibold text-hextech-bg transition hover:bg-hextech-goldLight"
              >
                Open Roster &amp; Riot Sync
              </button>
            </div>
          ) : null}

          {dataset.errors && dataset.errors.length > 0 && (
            <div className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
              <div className="font-semibold">Some warnings occurred during sync:</div>
              <ul className="mt-1 list-disc pl-4">
                {dataset.errors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {activeTab === "player" && focusedPlayerId && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hextech-gold/40 bg-hextech-gold/10 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-hextech-goldLight">
                <User className="h-4 w-4 text-hextech-gold" />
                <span>
                  Core Player Filter:{" "}
                  <strong className="text-hextech-gold">{focusedPlayerId}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearFocus}
                className="inline-flex items-center gap-1 rounded-md border border-hextech-border bg-hextech-bg px-2.5 py-1 text-slate-300 hover:border-hextech-gold hover:text-hextech-gold"
              >
                <X className="h-3 w-3" />
                Clear Focus
              </button>
            </div>
          )}

          {(dataset.players.length > 0 || activeTab === "roster") && (
            <>
              {allQueueGroups.length > 0 && activeTab !== "roster" && (
                <div className="no-scrollbar mb-4 flex items-center justify-between gap-2 overflow-x-auto rounded-xl border border-hextech-border bg-hextech-card px-3 py-2 text-xs sm:mb-5 sm:flex-wrap sm:overflow-visible sm:px-4 sm:py-2.5">
                  <div className="flex flex-nowrap items-center gap-2 sm:flex-wrap">
                    <span className="shrink-0 font-medium uppercase tracking-wider text-slate-400">
                      Queues:
                    </span>
                    {allQueueGroups.map((group) => {
                      const isExcluded = group.queueIds.every((id) =>
                        excludedQueueIds.includes(id)
                      );
                      return (
                        <button
                          key={group.label}
                          type="button"
                          disabled={isReanalyzing}
                          onClick={() => void handleToggleLiveQueue(group.queueIds)}
                          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 font-medium transition disabled:opacity-50 ${isExcluded
                              ? "border-white/10 bg-white/5 text-slate-500 line-through"
                              : "border-hextech-gold/50 bg-hextech-gold/15 text-hextech-goldLight hover:bg-hextech-gold/25"
                            }`}
                        >
                          <span>{isExcluded ? "☐" : "☑"}</span>
                          <span>{group.label}</span>
                        </button>
                      );
                    })}
                    {isReanalyzing && (
                      <span className="ml-2 shrink-0 text-[11px] text-hextech-blue">Updating...</span>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "killsteals" && (
                <KillStealsView
                  data={dataset}
                  ksThresholdPct={ksThresholdPct}
                  onKsThresholdChange={handleKsThresholdChange}
                  isReanalyzing={isReanalyzing}
                />
              )}
              {activeTab === "champions" && <ChampionStolenView data={dataset} />}
              {activeTab === "player" && (
                <PlayerSpotlightView
                  data={dataset}
                  playerId={focusedPlayerId}
                  onSelectPlayer={(id) => handleSelectFocusedPlayer(id, false)}
                />
              )}
              {activeTab === "headtohead" && <HeadToHeadView data={dataset} />}
              {activeTab === "matches" && <MatchHistoryView data={dataset} />}
              {activeTab === "synergy" && <DuoSynergyView data={dataset} />}
              {activeTab === "carry" && <CarryVisionView data={dataset} />}
              {activeTab === "map" && <MapLanesView data={dataset} />}
              {activeTab === "pings" && <PingsView data={dataset} />}
              {activeTab === "tax" && <TaxView data={dataset} />}
              {activeTab === "pip" && <PipView data={dataset} />}
              {activeTab === "roster" && (
                <RosterSyncView
                  rosterText={rosterText}
                  region={region}
                  ksThreshold={dataset.ksThreshold}
                  excludedQueueIds={excludedQueueIds}
                  presets={presets}
                  activePresetId={activePresetId}
                  onSelectPreset={(preset) => void handleSelectPresetAndSync(preset, false)}
                  onPersistPresets={handlePersistPresets}
                  isSyncing={isSyncing}
                  syncProgress={syncProgress}
                  syncError={syncError}
                  onSaveDemo={handleSaveDemo}
                  onSyncLive={handleSyncLive}
                  onCancelSync={handleCancelSync}
                />
              )}
            </>
          )}
        </main>

        <div className="hidden lg:block lg:shrink-0">
          <StatLeadersSidebar
            data={dataset}
            excludedQueueIds={excludedQueueIds}
            onSelectPlayer={(id) => handleSelectFocusedPlayer(id, true)}
          />
        </div>
      </div>

      {/* Mobile Slide-Over Drawer for Ranked Ladder & #1 Stat Leaders */}
      {mobileDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileDrawer(null)}
        >
          <div
            className="flex h-full w-full max-w-sm flex-col bg-hextech-bg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-hextech-border bg-hextech-panel px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-bold text-hextech-goldLight">
                {mobileDrawer === "ladder" ? (
                  <>
                    <Trophy className="h-4 w-4 text-hextech-gold" />
                    <span>Ranked Ladder</span>
                  </>
                ) : (
                  <>
                    <Award className="h-4 w-4 text-hextech-blue" />
                    <span>#1 Stat Leaders</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-hextech-goldLight"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {mobileDrawer === "ladder" ? (
                <LeaderboardSidebar
                  players={dataset.players}
                  sharedMatches={dataset.sharedMatches}
                  excludedQueueIds={excludedQueueIds}
                  totalHoursPlayed={dataset.totalHoursPlayed}
                  focusedPlayerId={focusedPlayerId}
                  isSyncing={isSyncing}
                  onSelectPlayer={(id) => {
                    handleSelectFocusedPlayer(id, true);
                    setMobileDrawer(null);
                  }}
                  onAddPlayer={handleAddPlayerAndSync}
                />
              ) : (
                <StatLeadersSidebar
                  data={dataset}
                  excludedQueueIds={excludedQueueIds}
                  onSelectPlayer={(id) => {
                    handleSelectFocusedPlayer(id, true);
                    setMobileDrawer(null);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Quick-Nav Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-hextech-border bg-hextech-panel/95 px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
      >
        {(
          [
            { id: "killsteals", label: "Steals", icon: <Skull className="h-4 w-4" /> },
            { id: "player", label: "Player", icon: <User className="h-4 w-4" /> },
            { id: "matches", label: "Matches", icon: <History className="h-4 w-4" /> },
          ] as const
        ).map((item) => {
          const active = activeTab === item.id && !mobileDrawer;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileDrawer(null);
                setActiveTab(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-medium transition ${
                active ? "text-hextech-goldLight" : "text-slate-400"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileDrawer(mobileDrawer === "ladder" ? null : "ladder")}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-medium transition ${
            mobileDrawer === "ladder" ? "text-hextech-goldLight" : "text-slate-400"
          }`}
        >
          <Trophy className="h-4 w-4" />
          <span>Ladder</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawer(mobileDrawer === "leaders" ? null : "leaders")}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-medium transition ${
            mobileDrawer === "leaders" ? "text-hextech-goldLight" : "text-slate-400"
          }`}
        >
          <Award className="h-4 w-4" />
          <span>Leaders</span>
        </button>
      </nav>

      {/* Key Definitions & Data Scope Modal */}
      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-hextech-gold/40 bg-hextech-card p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-hextech-gold" />
                <h2 className="text-lg font-bold text-hextech-goldLight">
                  Definitions &amp; Data Scope
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-hextech-goldLight"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-hextech-blue/30 bg-hextech-blue/10 p-3.5 text-xs sm:grid-cols-3">
              <div>
                <div className="text-slate-400">Matches Analyzed</div>
                <div className="font-mono text-base font-bold text-hextech-goldLight">
                  {dataset.matchesAnalyzed}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Shared Group Matches</div>
                <div className="font-mono text-base font-bold text-hextech-blue">
                  {dataset.sharedMatchesCount}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Date Range</div>
                <div className="font-mono text-xs font-semibold text-hextech-gold">
                  {dateRange ? `${dateRange.since} – ${dateRange.latest}` : "No matches yet"}
                </div>
              </div>
            </div>

            <dl className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
              <div>
                <dt className="font-semibold text-hextech-goldLight">Kill Steal (KS)</dt>
                <dd className="text-slate-400">
                  Securing a kill while dealing at most{" "}
                  <strong>{Math.round(dataset.ksThreshold * 100)}% of an even team share</strong>{" "}
                  (&le;{" "}
                  <span className="text-hextech-goldLight">
                    {Math.round((dataset.ksThreshold / 2) * 100)}%
                  </span>{" "}
                  when 2 fought,{" "}
                  <span className="text-hextech-goldLight">
                    {((dataset.ksThreshold / 3) * 100).toFixed(1)}%
                  </span>{" "}
                  for 3,{" "}
                  <span className="text-hextech-goldLight">
                    {((dataset.ksThreshold / 4) * 100).toFixed(1)}%
                  </span>{" "}
                  for 4,{" "}
                  <span className="text-hextech-goldLight">
                    {Math.round((dataset.ksThreshold / 5) * 100)}%
                  </span>{" "}
                  for 5) in <code className="text-hextech-blue">victimDamageReceived</code>,
                  credited against the highest-damaging friend on your team.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-hextech-goldLight">KS Rate &amp; KS % of K+A</dt>
                <dd className="text-slate-400">
                  <strong>KS Rate</strong> = Kill Steals / Total Kills. <strong>KS % of K+A</strong>{" "}
                  = Kill Steals / (Kills + Assists).
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-hextech-goldLight">Shared / Group Games</dt>
                <dd className="text-slate-400">
                  Any match matching your active <strong>Queues</strong> filter where at least 2
                  members of your Leaguerboard roster played on the same team.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-hextech-goldLight">Carry Score (0–100)</dt>
                <dd className="text-slate-400">
                  Role-adjusted average ranking: <strong>30% Gold Share</strong>,{" "}
                  <strong>30% KDA</strong>, <strong>25% Damage Share</strong>, and{" "}
                  <strong>15% Vision/Min</strong> (no winrate or int-game penalty).
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-hextech-goldLight">Int / Disaster Game</dt>
                <dd className="text-slate-400">
                  A shared game with <strong>7+ deaths &amp; &lt; 1.35 KDA</strong>,{" "}
                  <strong>5+ deaths &amp; &lt; 0.85 KDA</strong>, or{" "}
                  <strong>&lt; 10% damage share with 5+ deaths &amp; &lt; 1.5 KDA</strong>.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-hextech-goldLight">Minion &amp; Camp Tax</dt>
                <dd className="text-slate-400">
                  Summoner&apos;s Rift <code className="text-hextech-blue">jungleMinionsKilled</code>{" "}
                  for laners and <code className="text-hextech-blue">minionsKilled</code> for
                  junglers across 0–5m, 5–10m, 10–15m, 15–25m, and 25m+.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-hextech-goldLight">
                  Ranked Ladder Sidebar (hrs &bull; G vs. LP / W-L)
                </dt>
                <dd className="text-slate-400">
                  Left-side <strong>hrs &bull; G</strong> includes all pulled solo + group games in
                  that queue; right-side <strong>LP &amp; W-L</strong> is Riot&apos;s full-season
                  Ranked record.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}

