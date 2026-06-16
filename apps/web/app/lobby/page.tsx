"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { apiFetch } from "@/lib/api";
import { useSocket } from "@/lib/useSocket";

interface GameType {
  id: string;
  name: string;
  category: string;
}

interface Progress {
  level: number;
  totalXp: number;
  currentStreakDays: number;
  xpToNextLevel: number;
}

const GAME_LABELS: Record<string, string> = {
  wyr: "Would You Rather",
  guess_my_answer: "Guess My Answer",
  couple_quiz: "Couple Quiz",
  drawing: "Drawing & Guessing",
};

export default function LobbyPage() {
  const router = useRouter();
  const { getToken } = useAuth();
  const { socket, connected } = useSocket();
  const [games, setGames] = useState<GameType[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      const [g, p] = await Promise.all([
        apiFetch<{ games: GameType[] }>("/api/game-types", token),
        apiFetch<Progress>("/api/progress/me", token).catch(() => null),
      ]);
      setGames(g.games);
      setProgress(p);
    })();
  }, [getToken]);

  // Partner started a game — jump into the same room.
  useEffect(() => {
    if (!socket) return;
    const onInvite = ({ roomId }: { roomId: string }) => router.push(`/room/${roomId}`);
    socket.on("game_invite", onInvite);
    return () => {
      socket.off("game_invite", onInvite);
    };
  }, [socket, router]);

  async function startGame(gameTypeId: string) {
    setStarting(gameTypeId);
    try {
      const token = await getToken();
      const { roomId } = await apiFetch<{ roomId: string }>("/api/sessions", token, {
        method: "POST",
        body: JSON.stringify({ gameTypeId }),
      });
      router.push(`/room/${roomId}`);
    } finally {
      setStarting(null);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Pick a game</h1>
        <span className={`text-xs ${connected ? "text-green-600" : "text-black/40"}`}>
          {connected ? "● connected" : "○ connecting…"}
        </span>
      </header>

      {progress && (
        <div className="flex items-center justify-between rounded-lg border border-black/10 bg-black/[.02] px-4 py-3 text-sm">
          <span className="font-medium">Level {progress.level}</span>
          <span className="text-black/60">{progress.totalXp} XP · {progress.xpToNextLevel} to next</span>
          <span>{progress.currentStreakDays > 0 ? `🔥 ${progress.currentStreakDays}-day streak` : "No streak yet"}</span>
        </div>
      )}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {games.map((g) => (
          <li key={g.id}>
            <button
              onClick={() => startGame(g.id)}
              disabled={starting !== null}
              className="w-full rounded-lg border border-black/15 p-4 text-left transition hover:border-black/40 disabled:opacity-50"
            >
              <span className="block font-medium">{GAME_LABELS[g.name] ?? g.name}</span>
              <span className="text-xs text-black/50">{g.category}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
