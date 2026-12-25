"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Swords, Users } from "lucide-react";
import { DuoSynergy, LeaderboardDataset } from "@/lib/types";

function shortName(riotId: string): string {
  return riotId.split("#")[0];
}

export function DuoSynergyView({
  data,
  focusedPlayerId,
}: {
  data: LeaderboardDataset;
  focusedPlayerId?: string | null;
}) {
  const [selectedPlayer, setSelectedPlayer] = useState<string>(focusedPlayerId ?? "ALL");

  useEffect(() => {
    if (focusedPlayerId) {
      setSelectedPlayer(focusedPlayerId);
    } else {
      setSelectedPlayer("ALL");
    }
  }, [focusedPlayerId]);

  const filteredDuos = useMemo(() => {
    return [...data.duos]
      .filter((d) => d.gamesTogether > 0)
      .filter(
        (d) =>
          selectedPlayer === "ALL" ||
          d.playerA === selectedPlayer ||
          d.playerB === selectedPlayer
      )
      .sort((a, b) => b.gamesTogether - a.gamesTogether || b.winRate - a.winRate);
  }, [data.duos, selectedPlayer]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-hextech-border bg-hextech-card p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-hextech-goldLight">
            <Users className="h-5 w-5 text-hextech-gold" />
            Games Played Together &amp; Duo Synergy
          </h2>
          <p className="text-sm text-slate-400">
            Every pair of friends who queued on the same team, their winrate together, and their mutual KS rivalry.
          </p>
        </div>
        <select
          value={selectedPlayer}
          onChange={(e) => setSelectedPlayer(e.target.value)}
          className="rounded-lg border border-hextech-border bg-hextech-bg px-3 py-2 text-sm text-hextech-goldLight focus:border-hextech-gold focus:outline-none"
        >
          <option value="ALL">All Friends</option>
          {data.players.map((p) => (
            <option key={p.riotId} value={p.riotId}>
              {p.riotId}
            </option>
          ))}
        </select>
      </div>

      {filteredDuos.length === 0 ? (
        <div className="rounded-xl border border-hextech-border bg-hextech-card p-8 text-center text-sm text-slate-400">
          No shared duo games found for this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredDuos.map((duo: DuoSynergy) => {
            const winPct = Math.round(duo.winRate * 100);
            return (
              <div
                key={`${duo.playerA}-${duo.playerB}`}
                className="rounded-xl border border-hextech-border bg-hextech-card p-4 shadow transition-colors hover:border-hextech-gold/50"
              >
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-hextech-goldLight">
                    {shortName(duo.playerA)}{" "}
                    <span className="text-xs font-normal text-slate-400">&amp;</span>{" "}
                    {shortName(duo.playerB)}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      winPct >= 55
                        ? "bg-emerald-500/15 text-emerald-300"
                        : winPct <= 45
                        ? "bg-hextech-red/15 text-hextech-red"
                        : "bg-slate-700/60 text-slate-200"
                    }`}
                  >
                    {winPct}% WR
                  </span>
                </div>

                <div className="mt-2 text-xs text-slate-400">
                  <span className="font-medium text-slate-200">{duo.gamesTogether}</span> games
                  together ({duo.winsTogether}W - {duo.gamesTogether - duo.winsTogether}L)
                </div>

                <div className="mt-3 flex items-center justify-between rounded-lg bg-hextech-bg/80 px-3 py-2 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Swords className="h-3.5 w-3.5 text-hextech-red" />
                    <span>KS Rivalry:</span>
                  </div>
                  <div className="font-mono text-slate-200">
                    <span className="text-hextech-gold">{shortName(duo.playerA)}</span>{" "}
                    {duo.ksByAFromB} &ndash; {duo.ksByBFromA}{" "}
                    <span className="text-hextech-blue">{shortName(duo.playerB)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

