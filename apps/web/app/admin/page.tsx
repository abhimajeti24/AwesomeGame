"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { apiFetch, ApiError } from "@/lib/api";

interface Overview {
  counts: { users: number; couples: number; activeCouples: number; sessions: number; completed: number };
  recentSessions: {
    id: string;
    gameType: string;
    status: string;
    startedAt: string;
    endedAt: string | null;
    coupleLinkId: string;
  }[];
}

interface Couple {
  id: string;
  status: string;
  createdAt: string;
  pairedAt: string | null;
  userA: { displayName: string } | null;
  userB: { displayName: string } | null;
  progress: { level: number; totalXp: number; currentStreakDays: number } | null;
}

export default function AdminPage() {
  const { getToken } = useAuth();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [couples, setCouples] = useState<Couple[]>([]);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const token = await getToken();
        const [o, c] = await Promise.all([
          apiFetch<Overview>("/api/admin/overview", token),
          apiFetch<{ couples: Couple[] }>("/api/admin/couples", token),
        ]);
        setOverview(o);
        setCouples(c.couples);
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) setDenied(true);
        else throw err;
      }
    })();
  }, [getToken]);

  if (denied) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <p className="text-black/60">Not authorized.</p>
      </main>
    );
  }
  if (!overview) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <p className="text-black/40">Loading…</p>
      </main>
    );
  }

  const { counts } = overview;
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : "—");

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 p-6">
      <h1 className="text-2xl font-semibold">Admin</h1>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Users", counts.users],
          ["Couples", counts.couples],
          ["Active", counts.activeCouples],
          ["Sessions", counts.sessions],
          ["Completed", counts.completed],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-black/10 p-3 text-center">
            <div className="text-2xl font-semibold">{value}</div>
            <div className="text-xs text-black/50">{label}</div>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Recent sessions</h2>
        <div className="overflow-x-auto rounded-lg border border-black/10">
          <table className="w-full text-sm">
            <thead className="bg-black/[.03] text-left text-xs text-black/50">
              <tr>
                <th className="p-2">Game</th>
                <th className="p-2">Status</th>
                <th className="p-2">Started</th>
                <th className="p-2">Ended</th>
              </tr>
            </thead>
            <tbody>
              {overview.recentSessions.map((s) => (
                <tr key={s.id} className="border-t border-black/5">
                  <td className="p-2">{s.gameType}</td>
                  <td className="p-2">{s.status}</td>
                  <td className="p-2">{fmt(s.startedAt)}</td>
                  <td className="p-2">{fmt(s.endedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Couples</h2>
        <div className="overflow-x-auto rounded-lg border border-black/10">
          <table className="w-full text-sm">
            <thead className="bg-black/[.03] text-left text-xs text-black/50">
              <tr>
                <th className="p-2">Partners</th>
                <th className="p-2">Status</th>
                <th className="p-2">Signed up</th>
                <th className="p-2">Paired</th>
                <th className="p-2">Level</th>
                <th className="p-2">Streak</th>
              </tr>
            </thead>
            <tbody>
              {couples.map((c) => (
                <tr key={c.id} className="border-t border-black/5">
                  <td className="p-2">
                    {c.userA?.displayName ?? "?"} & {c.userB?.displayName ?? "—"}
                  </td>
                  <td className="p-2">{c.status}</td>
                  <td className="p-2">{fmt(c.createdAt)}</td>
                  <td className="p-2">{fmt(c.pairedAt)}</td>
                  <td className="p-2">{c.progress?.level ?? "—"}</td>
                  <td className="p-2">{c.progress?.currentStreakDays ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
