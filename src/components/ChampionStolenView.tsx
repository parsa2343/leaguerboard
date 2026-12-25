"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Award, Skull } from "lucide-react";
import { ChampionIcon } from "@/components/ChampionIcon";
import { ChartInfoBadge } from "@/components/ChartInfoBadge";
import { championIconUrl, displayChampionName, getLatestDdragonVersion } from "@/lib/champions";
import { KillStealEvent, LeaderboardDataset } from "@/lib/types";

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

const PLAYER_COLORS = [
  "#0AC8B9",
  "#C8AA6E",
  "#60A5FA",
  "#A78BFA",
  "#34D399",
  "#FBBF24",
  "#F472B6",
  "#FB923C",
  "#38BDF8",
  "#E84057",
];

interface ChampContributor {
  riotId: string;
  name: string;
  count: number;
  color: string;
}

interface ChampCount {
  champion: string;
  count: number;
  avgShare: number;
  contributors?: ChampContributor[];
}

export function ChampionStolenView({
  data,
  focusedPlayerId,
}: {
  data: LeaderboardDataset;
  focusedPlayerId?: string | null;
}) {
  const [ddVersion, setDdVersion] = useState<string | undefined>(undefined);
  const [hoveredChamp, setHoveredChamp] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getLatestDdragonVersion().then((v) => {
      if (active) setDdVersion(v);
    });
    return () => {
      active = false;
    };
  }, []);

  const { globalTopChamps, perPlayerChamps } = useMemo(() => {
    const allSteals: KillStealEvent[] =
      data.sharedMatches.length > 0
        ? data.sharedMatches.flatMap((m) => m.steals)
        : data.recentSteals;

    const globalMap = new Map<
      string,
      { count: number; shareSum: number; byPlayer: Map<string, number> }
    >();
    const playerMap = new Map<string, Map<string, { count: number; shareSum: number }>>();
    const playerColorMap = new Map<string, string>();
    data.players.forEach((p, idx) => {
      playerMap.set(p.riotId, new Map());
      playerColorMap.set(p.riotId, PLAYER_COLORS[idx % PLAYER_COLORS.length]);
    });

    for (const ev of allSteals) {
      const g = globalMap.get(ev.killerChampion) ?? {
        count: 0,
        shareSum: 0,
        byPlayer: new Map<string, number>(),
      };
      g.count += 1;
      g.shareSum += ev.killerDamageShare;
      g.byPlayer.set(ev.killer, (g.byPlayer.get(ev.killer) ?? 0) + 1);
      globalMap.set(ev.killerChampion, g);

      const pChamps = playerMap.get(ev.killer) ?? new Map();
      const pc = pChamps.get(ev.killerChampion) ?? { count: 0, shareSum: 0 };
      pc.count += 1;
      pc.shareSum += ev.killerDamageShare;
      pChamps.set(ev.killerChampion, pc);
      playerMap.set(ev.killer, pChamps);
    }

    const globalTopChamps: ChampCount[] = Array.from(globalMap.entries())
      .map(([champion, v]) => ({
        champion,
        count: v.count,
        avgShare: v.shareSum / v.count,
        contributors: Array.from(v.byPlayer.entries())
          .map(([riotId, count], idx) => ({
            riotId,
            name: shortName(riotId),
            count,
            color: playerColorMap.get(riotId) ?? PLAYER_COLORS[idx % PLAYER_COLORS.length],
          }))
          .sort((a, b) => b.count - a.count),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);

    const perPlayerChamps = data.players
      .filter((p) => !focusedPlayerId || p.riotId === focusedPlayerId)
      .map((p) => {
        const map = playerMap.get(p.riotId) ?? new Map();
        const champs: ChampCount[] = Array.from(map.entries())
          .map(([champion, v]) => ({
            champion,
            count: v.count,
            avgShare: v.shareSum / v.count,
          }))
          .sort((a, b) => b.count - a.count);
        const totalSteals = champs.reduce((sum, c) => sum + c.count, 0);
        return {
          riotId: p.riotId,
          totalSteals,
          champs,
        };
      })
      .sort((a, b) => b.totalSteals - a.totalSteals);

    return { globalTopChamps, perPlayerChamps };
  }, [data.players, data.recentSteals, data.sharedMatches, focusedPlayerId]);

  const hoveredEntry = useMemo(
    () => (hoveredChamp ? globalTopChamps.find((c) => c.champion === hoveredChamp) ?? null : null),
    [hoveredChamp, globalTopChamps]
  );

  return (
    <div className="space-y-6">
      {/* Group Top KS Champions Chart */}
      <div className="relative rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Award className="h-5 w-5 text-hextech-gold" />
            Champions With the Most Stolen Kills (Group-Wide)
            <ChartInfoBadge
              formula="Counts kills where the killer dealt ≤ threshold% of an even team damage share (excluding kills taken from Supports)."
              scope="Shared group games only (2+ Leaguerboard friends on the same team)."
            />
          </h2>
          <p className="text-sm text-slate-400">
            Top champions used to secure &le; {Math.round(data.ksThreshold * 100)}% of even team damage share across all shared matches.
          </p>
        </div>

        {hoveredEntry && (
          <div className="pointer-events-none absolute right-5 top-5 z-30 min-w-[210px]">
            <ChampionHoverTooltip active payload={[{ payload: hoveredEntry }]} />
          </div>
        )}

        {globalTopChamps.length === 0 ? (
          <p className="text-sm text-slate-400">No kill steals recorded yet.</p>
        ) : (
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={globalTopChamps}
                margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
                onMouseMove={(state) => {
                  const label = state?.activeLabel;
                  setHoveredChamp(label ? String(label) : null);
                }}
                onMouseLeave={() => setHoveredChamp(null)}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis
                  dataKey="champion"
                  stroke="#94A3B8"
                  interval={0}
                  height={48}
                  tick={(props) => (
                    <ChampionXAxisTick
                      x={Number(props.x)}
                      y={Number(props.y)}
                      champion={String(props.payload?.value ?? "")}
                      version={ddVersion}
                    />
                  )}
                />
                <YAxis
                  stroke="#94A3B8"
                  tick={{ fill: "#CBD5E1", fontSize: 12 }}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255, 255, 255, 0.04)" }}
                  content={() => null}
                />
                <Bar
                  dataKey="count"
                  name="Kill Steals"
                  fill="#E84057"
                  shape={(barProps: unknown) => {
                    const p = barProps as {
                      x?: number;
                      y?: number;
                      width?: number;
                      height?: number;
                      payload?: ChampCount;
                    };
                    return (
                      <ContributorBarShape
                        x={p.x ?? 0}
                        y={p.y ?? 0}
                        width={p.width ?? 0}
                        height={p.height ?? 0}
                        payload={p.payload}
                        isHovered={p.payload?.champion === hoveredChamp}
                      />
                    );
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Per-Person Champion Breakdown */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {perPlayerChamps.map((entry) => {
          const topChamp = entry.champs[0];
          return (
            <div
              key={entry.riotId}
              className="rounded-xl border border-hextech-border bg-hextech-card p-5 shadow-lg"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h3 className="font-semibold text-hextech-goldLight">
                    {shortName(entry.riotId)}
                  </h3>
                  <div className="text-xs text-slate-400">
                    {entry.totalSteals} total kill {entry.totalSteals === 1 ? "steal" : "steals"}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-hextech-red/40 bg-hextech-red/15 px-2.5 py-0.5 text-xs font-semibold text-hextech-red">
                  <Skull className="h-3.5 w-3.5" />
                  {entry.champs.length} champs
                </span>
              </div>

              {!topChamp ? (
                <p className="mt-4 text-xs text-slate-400">No kill steals recorded yet.</p>
              ) : (
                <>
                  {/* #1 Signature KS Champion */}
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-hextech-gold/30 bg-white/5 p-3">
                    <div className="flex items-center gap-3">
                      <ChampionIcon championName={topChamp.champion} size={40} />
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-hextech-gold">
                          #1 KS Champ
                        </div>
                        <div className="font-semibold text-hextech-goldLight">
                          {topChamp.champion}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-base font-bold text-hextech-red">
                        {topChamp.count} KS
                      </div>
                      <div className="text-[11px] text-slate-400">
                        avg {(topChamp.avgShare * 100).toFixed(1)}% dmg
                      </div>
                    </div>
                  </div>

                  {/* Remaining Champions */}
                  {entry.champs.length > 1 && (
                    <div className="mt-3 space-y-1.5">
                      {entry.champs.slice(1, 6).map((c) => (
                        <div
                          key={c.champion}
                          className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <ChampionIcon championName={c.champion} size={22} />
                            <span className="text-slate-200">{c.champion}</span>
                          </div>
                          <div className="font-mono text-slate-300">
                            <span className="font-semibold text-hextech-gold">{c.count}</span>{" "}
                            <span className="text-[11px] text-slate-400">
                              ({(c.avgShare * 100).toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChampionXAxisTick({
  x,
  y,
  champion,
  version,
}: {
  x: number;
  y: number;
  champion: string;
  version?: string;
}) {
  const url = championIconUrl(champion, version);
  const label = displayChampionName(champion);
  const clipId = `champ-tick-${champion.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <g transform={`translate(${x},${y})`}>
      <title>{label}</title>
      <defs>
        <clipPath id={clipId}>
          <rect x={-15} y={6} width={30} height={30} rx={6} ry={6} />
        </clipPath>
      </defs>
      <rect
        x={-16}
        y={5}
        width={32}
        height={32}
        rx={7}
        ry={7}
        fill="rgba(15, 23, 42, 0.9)"
        stroke="rgba(200, 170, 110, 0.45)"
        strokeWidth={1}
      />
      {url ? (
        <image
          href={url}
          x={-15}
          y={6}
          width={30}
          height={30}
          clipPath={`url(#${clipId})`}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <text
          x={0}
          y={25}
          textAnchor="middle"
          fill="#F0E6D2"
          fontSize={10}
          fontWeight={700}
        >
          {label.slice(0, 2).toUpperCase()}
        </text>
      )}
    </g>
  );
}

function ContributorBarShape({
  x,
  y,
  width,
  height,
  payload,
  isHovered,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  payload?: ChampCount;
  isHovered: boolean;
}) {
  if (width <= 0 || height <= 0) return null;
  const contributors = payload?.contributors ?? [];
  const total = payload?.count ?? 0;

  if (!isHovered || contributors.length === 0 || total <= 0) {
    const r = Math.min(6, width / 2, height);
    const d = `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`;
    return <path d={d} fill="#E84057" />;
  }

  const clipId = `bar-clip-${(payload?.champion ?? "x").replace(/[^a-zA-Z0-9]/g, "")}`;
  const r = Math.min(6, width / 2, height);
  const clipPathD = `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`;

  let cursorY = y + height;
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <path d={clipPathD} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {contributors.map((c) => {
          const segH = (c.count / total) * height;
          cursorY -= segH;
          return (
            <rect
              key={c.riotId}
              x={x}
              y={cursorY}
              width={width}
              height={segH + 0.5}
              fill={c.color}
            />
          );
        })}
      </g>
      <path d={clipPathD} fill="none" stroke="rgba(240, 230, 210, 0.7)" strokeWidth={1.2} />
    </g>
  );
}

function ChampionHoverTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ChampCount }>;
}) {
  const entry = active ? payload?.[0]?.payload : undefined;
  if (!entry) return null;

  const contributors = entry.contributors ?? [];
  return (
    <div className="rounded-xl border border-hextech-gold/60 bg-hextech-bg/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-xl">
      <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-white/10 pb-1">
        <span className="font-semibold text-hextech-goldLight">
          {displayChampionName(entry.champion)}
        </span>
        <span className="font-mono font-bold text-hextech-red">
          {entry.count} {entry.count === 1 ? "steal" : "steals"}
        </span>
      </div>
      {contributors.length > 0 && (
        <div className="space-y-1">
          {contributors.map((c) => (
            <div key={c.riotId} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-200">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: c.color }}
                />
                {c.name}
              </span>
              <span className="font-mono text-slate-300">
                {c.count} ({Math.round((c.count / Math.max(1, entry.count)) * 100)}%)
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

