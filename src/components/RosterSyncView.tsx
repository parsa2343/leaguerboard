"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Clock,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { EXCLUDABLE_QUEUE_GROUPS } from "@/lib/queues";
import { parseRiotIds } from "@/lib/roster";
import { RosterPreset, SyncProgressEvent } from "@/lib/types";

interface RosterSyncViewProps {
  rosterText: string;
  region: string;
  ksThreshold: number;
  excludedQueueIds: number[];
  presets: RosterPreset[];
  activePresetId: string;
  onSelectPreset: (preset: RosterPreset) => void;
  onPersistPresets: (next: RosterPreset[], nextActiveId: string) => void;
  isSyncing: boolean;
  syncProgress?: SyncProgressEvent | null;
  syncError: string | null;
  onSaveDemo: (
    rosterText: string,
    region: string,
    ksThreshold: number,
    excludedQueueIds: number[]
  ) => void;
  onSyncLive: (params: {
    rosterText: string;
    region: string;
    matchesPerPlayer: number;
    fullSeason?: boolean;
    excludedQueueIds: number[];
    includedQueueIds?: number[];
    ksThreshold: number;
    apiKey?: string;
  }) => Promise<void>;
  onCancelSync: () => void;
}

const API_KEY_STORAGE_KEY = "leaguerboard_riot_api_key";
const REGIONS = ["NA1", "EUW1", "EUN1", "KR", "BR1", "LA1", "LA2", "OC1", "JP1"];

export function RosterSyncView({
  rosterText: initialRoster,
  region: initialRegion,
  ksThreshold: initialThreshold,
  excludedQueueIds: initialExcluded,
  presets,
  activePresetId,
  onSelectPreset,
  onPersistPresets,
  isSyncing,
  syncProgress,
  syncError,
  onSaveDemo,
  onSyncLive,
  onCancelSync,
}: RosterSyncViewProps) {
  const [rosterText, setRosterText] = useState(initialRoster);
  const [region, setRegion] = useState(initialRegion);
  const [matchesPerPlayer, setMatchesPerPlayer] = useState(200);
  const [fullSeason, setFullSeason] = useState(false);
  const [queueFilterMode, setQueueFilterMode] = useState<"exclude" | "include">("exclude");
  const [selectedQueueIds, setSelectedQueueIds] = useState<number[]>(initialExcluded);
  const [thresholdPct, setThresholdPct] = useState(Math.round(initialThreshold * 100));
  const [apiKey, setApiKey] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem(API_KEY_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const handleApiKeyChange = (value: string) => {
    setApiKey(value);
    try {
      const trimmed = value.trim();
      if (trimmed) {
        localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
      } else {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
      }
    } catch {
      // Ignore localStorage errors
    }
  };

  const [newPresetName, setNewPresetName] = useState("");
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  const handleSelectPreset = (preset: RosterPreset) => {
    setRosterText(preset.rosterText);
    setRegion(preset.region);
    setThresholdPct(Math.round(preset.ksThreshold * 100));
    setQueueFilterMode("exclude");
    setSelectedQueueIds(preset.excludedQueueIds);
    setPresetNotice(`Loaded "${preset.name}"`);
    onSelectPreset(preset);
  };

  const handleUpdateActivePreset = () => {
    const next = presets.map((p) =>
      p.id === activePresetId
        ? {
            ...p,
            rosterText,
            region,
            ksThreshold: thresholdPct / 100,
            excludedQueueIds: queueFilterMode === "exclude" ? selectedQueueIds : [],
          }
        : p
    );
    const current = next.find((p) => p.id === activePresetId);
    onPersistPresets(next, activePresetId);
    if (current) setPresetNotice(`Updated "${current.name}"`);
  };

  const handleSaveNewPreset = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const id = `preset-${Date.now()}`;
    const created: RosterPreset = {
      id,
      name: trimmed,
      rosterText,
      region,
      ksThreshold: thresholdPct / 100,
      excludedQueueIds: queueFilterMode === "exclude" ? selectedQueueIds : [],
    };
    onPersistPresets([...presets, created], id);
    setNewPresetName("");
    setPresetNotice(`Saved new preset "${trimmed}"`);
  };

  const handleDeletePreset = (id: string) => {
    if (presets.length <= 1) return;
    const next = presets.filter((p) => p.id !== id);
    const nextActive = id === activePresetId ? next[0].id : activePresetId;
    onPersistPresets(next, nextActive);
    if (id === activePresetId) {
      handleSelectPreset(next[0]);
    }
  };

  const toggleQueueGroup = (qIds: number[]) => {
    setSelectedQueueIds((prev) => {
      const allSelected = qIds.every((id) => prev.includes(id));
      if (allSelected) {
        return prev.filter((id) => !qIds.includes(id));
      }
      const next = new Set(prev);
      for (const id of qIds) next.add(id);
      return Array.from(next);
    });
  };

  const handleLiveSync = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSyncLive({
      rosterText,
      region,
      matchesPerPlayer,
      fullSeason,
      excludedQueueIds: queueFilterMode === "exclude" ? selectedQueueIds : [],
      includedQueueIds: queueFilterMode === "include" ? selectedQueueIds : [],
      ksThreshold: thresholdPct / 100,
      apiKey: apiKey.trim() || undefined,
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <form
        onSubmit={handleLiveSync}
        className="space-y-4 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg lg:col-span-2"
      >
        <div>
          <h2 className="text-lg font-semibold text-hextech-goldLight">
            Friend Roster &amp; Riot API Sync
          </h2>
          <p className="text-sm text-slate-400">
            Enter one Riot ID per line (<code className="text-hextech-blue">GameName#TAG</code>).
            Spaces around <code className="text-hextech-blue">#</code> are handled automatically.
          </p>
        </div>

        {/* Saved Group Presets */}
        <div className="space-y-3 rounded-lg border border-hextech-border bg-hextech-bg/70 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-hextech-gold">
              <Bookmark className="h-3.5 w-3.5" />
              Saved Group Presets
            </span>
            {presetNotice && <span className="text-xs text-hextech-blue">{presetNotice}</span>}
          </div>

          <div className="flex flex-wrap gap-2">
            {presets.map((preset) => {
              const active = preset.id === activePresetId;
              const count = parseRiotIds(preset.rosterText).length;
              return (
                <div
                  key={preset.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? "border-hextech-gold bg-hextech-gold/20 text-hextech-goldLight"
                      : "border-hextech-border bg-hextech-card text-slate-300 hover:border-hextech-gold/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className="text-left"
                  >
                    {preset.name}{" "}
                    <span className="text-[11px] text-slate-400">({count})</span>
                  </button>
                  {presets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(preset.id)}
                      title={`Delete ${preset.name}`}
                      className="ml-1 text-slate-500 hover:text-hextech-red"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleUpdateActivePreset}
              className="inline-flex items-center gap-1.5 rounded-md border border-hextech-border bg-hextech-card px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-hextech-gold hover:text-hextech-gold"
            >
              <Save className="h-3.5 w-3.5" />
              Update Current
            </button>

            <div className="flex flex-1 items-center gap-1.5 min-w-[200px]">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveNewPreset();
                  }
                }}
                placeholder="New group name (e.g. Flex 5-Stack)..."
                className="w-full rounded-md border border-hextech-border bg-hextech-card px-2.5 py-1.5 text-xs text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveNewPreset}
                disabled={!newPresetName.trim()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-hextech-blue/50 bg-hextech-blue/10 px-2.5 py-1.5 text-xs font-medium text-hextech-blue hover:bg-hextech-blue/20 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Save New
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400">
            Friend Riot IDs
          </label>
          <textarea
            rows={10}
            value={rosterText}
            onChange={(e) => setRosterText(e.target.value)}
            placeholder="Pointy n Shooty #8961&#10;Bïg P#HELP"
            className="w-full rounded-lg border border-hextech-border bg-hextech-bg p-3 font-mono text-sm text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400">
              Region
            </label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full rounded-lg border border-hextech-border bg-hextech-bg px-3 py-2 text-sm text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400">
              KS &le; {thresholdPct}% of Even Share
            </label>
            <input
              type="number"
              min={10}
              max={90}
              value={thresholdPct}
              onChange={(e) => setThresholdPct(Number(e.target.value))}
              className="w-full rounded-lg border border-hextech-border bg-hextech-bg px-3 py-2 text-sm text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Queue Filter:
              </label>
              <div className="inline-flex rounded-lg border border-hextech-border bg-hextech-bg p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setQueueFilterMode("exclude");
                    setSelectedQueueIds([]);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    queueFilterMode === "exclude"
                      ? "bg-hextech-red/20 text-hextech-red"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Exclude Selected
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQueueFilterMode("include");
                    setSelectedQueueIds([]);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    queueFilterMode === "include"
                      ? "bg-hextech-blue/20 text-hextech-blue"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Include Only Selected
                </button>
              </div>
            </div>
            {selectedQueueIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedQueueIds([])}
                className="text-xs text-hextech-blue hover:underline"
              >
                Clear ({selectedQueueIds.length})
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {EXCLUDABLE_QUEUE_GROUPS.map((group) => {
              const active = group.queueIds.every((id) => selectedQueueIds.includes(id));
              return (
                <button
                  key={group.label}
                  type="button"
                  onClick={() => toggleQueueGroup(group.queueIds)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? queueFilterMode === "exclude"
                        ? "border-hextech-red bg-hextech-red/20 text-hextech-red line-through"
                        : "border-hextech-blue bg-hextech-blue/20 text-hextech-blue"
                      : "border-hextech-border bg-hextech-bg text-slate-300 hover:border-hextech-gold/60"
                  }`}
                >
                  {group.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400">
              {fullSeason ? "Sync Scope: Full Season (up to 1000/player)" : "Recent Matches Per Player (5–200)"}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={5}
                max={200}
                disabled={fullSeason}
                value={matchesPerPlayer}
                onChange={(e) => {
                  setFullSeason(false);
                  setMatchesPerPlayer(Number(e.target.value));
                }}
                className="min-w-[70px] flex-1 rounded-lg border border-hextech-border bg-hextech-bg px-3 py-2 text-sm text-hextech-goldLight focus:border-hextech-gold focus:outline-none disabled:opacity-50"
              />
              {[25, 50, 100, 200].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setFullSeason(false);
                    setMatchesPerPlayer(preset);
                  }}
                  className={`rounded-md border px-2.5 py-2 text-xs font-medium transition ${
                    !fullSeason && matchesPerPlayer === preset
                      ? "border-hextech-gold bg-hextech-gold/20 text-hextech-gold"
                      : "border-hextech-border bg-hextech-bg text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {preset}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setFullSeason((v) => !v)}
                className={`rounded-md border px-2.5 py-2 text-xs font-semibold transition ${
                  fullSeason
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                    : "border-hextech-border bg-hextech-bg text-slate-400 hover:text-slate-200"
                }`}
                title="Fetch all matches since Jan 8 of the current season (up to 1,000 per player)"
              >
                Full Season
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-400">
              <KeyRound className="h-3.5 w-3.5 text-hextech-gold" />
              Riot API Key (overrides .env.local)
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => handleApiKeyChange(e.target.value)}
              placeholder="RGAPI-..."
              className="w-full rounded-lg border border-hextech-border bg-hextech-bg px-3 py-2 text-sm text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
            />
          </div>
        </div>

        {syncError && (
          <div className="rounded-lg border border-hextech-red/50 bg-hextech-red/10 p-3 text-sm text-red-200">
            {syncError}
          </div>
        )}

        {isSyncing && syncProgress && (
          <div className="space-y-3 rounded-xl border border-hextech-gold/35 bg-black/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-hextech-goldLight">{syncProgress.label}</span>
              <span className="inline-flex items-center gap-2 font-mono text-slate-300">
                <span className="font-bold text-hextech-blue">
                  {syncProgress.total > 0
                    ? Math.round((syncProgress.completed / syncProgress.total) * 100)
                    : 0}
                  %
                </span>
                {syncProgress.etaSeconds !== undefined && syncProgress.etaSeconds > 0 && (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Clock className="h-3 w-3 text-hextech-gold" />
                    ETA:{" "}
                    {syncProgress.etaSeconds >= 60
                      ? `${Math.floor(syncProgress.etaSeconds / 60)}m ${syncProgress.etaSeconds % 60}s`
                      : `${syncProgress.etaSeconds}s`}
                  </span>
                )}
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-hextech-blue via-hextech-gold to-emerald-400 transition-all duration-300"
                style={{
                  width: `${
                    syncProgress.total > 0
                      ? Math.min(100, Math.round((syncProgress.completed / syncProgress.total) * 100))
                      : 5
                  }%`,
                }}
              />
            </div>

            {syncProgress.players.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {syncProgress.players.map((ps) => (
                  <div
                    key={ps.riotId}
                    className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      ps.status === "done"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                        : ps.status === "syncing"
                        ? "border-hextech-gold/50 bg-hextech-gold/15 text-hextech-goldLight"
                        : ps.status === "error"
                        ? "border-hextech-red/40 bg-hextech-red/10 text-hextech-red"
                        : "border-white/10 bg-white/5 text-slate-400"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      {ps.status === "done" && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      )}
                      {ps.status === "syncing" && (
                        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-hextech-gold" />
                      )}
                      {ps.status === "error" && (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-hextech-red" />
                      )}
                      {ps.status === "pending" && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-slate-500" />
                      )}
                      <span className="truncate font-medium">{ps.riotId.split("#")[0]}</span>
                    </span>
                    {ps.detail && (
                      <span className="shrink-0 font-mono text-[10px] opacity-80">{ps.detail}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={isSyncing}
            className="inline-flex items-center gap-2 rounded-lg bg-hextech-gold px-4 py-2.5 text-sm font-semibold text-hextech-bg transition hover:bg-hextech-goldLight disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Syncing Riot Matches..." : "Sync Live Riot Data"}
          </button>

          {isSyncing && (
            <button
              type="button"
              onClick={onCancelSync}
              className="inline-flex items-center gap-2 rounded-lg border border-hextech-red/60 bg-hextech-red/15 px-4 py-2.5 text-sm font-semibold text-hextech-red transition hover:bg-hextech-red/25"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop Sync
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onSaveDemo(
                rosterText,
                region,
                thresholdPct / 100,
                queueFilterMode === "exclude" ? selectedQueueIds : []
              )
            }
            className="inline-flex items-center gap-2 rounded-lg border border-hextech-border bg-hextech-bg px-4 py-2.5 text-sm font-medium text-hextech-goldLight transition hover:border-hextech-gold"
          >
            <Sparkles className="h-4 w-4 text-hextech-blue" />
            Preview in Demo Mode
          </button>
        </div>
      </form>

      <div className="space-y-4 rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <h3 className="text-base font-semibold text-hextech-goldLight">How It Works</h3>
        <ul className="space-y-3 text-sm text-slate-300">
          <li>
            <span className="font-semibold text-hextech-gold">1. Shared Games Only:</span>{" "}
            We only fetch match &amp; timeline details for games where at least 2 friends from your list queued together on the same team.
          </li>
          <li>
            <span className="font-semibold text-hextech-gold">2. Exact KS Detection:</span>{" "}
            Every <code className="text-hextech-blue">CHAMPION_KILL</code> timeline event checks <code className="text-hextech-blue">victimDamageReceived</code>. If the killer dealt &le; {thresholdPct}% of an even team share ({Math.round(thresholdPct / 2)}% for 2, {(thresholdPct / 5).toFixed(0)}% for 5), it counts as a Kill Steal from the top-damaging friend.
          </li>
          <li>
            <span className="font-semibold text-hextech-gold">3. Local Caching:</span>{" "}
            Matches and timelines are cached in <code className="text-hextech-blue">.cache/</code> so re-syncing doesn&apos;t burn your Riot API rate limit.
          </li>
        </ul>
      </div>
    </div>
  );
}

