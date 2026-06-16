"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { apiFetch } from "@/lib/api";
import type { AppSocket } from "@/lib/socket";
import type { CoupleProgressSummary } from "@linkup/types";
import { ProgressBanner } from "./ProgressBanner";

type Role = "A" | "B";
type Choice = "A" | "B";

interface Question {
  id: string;
  optionA: string;
  optionB: string;
}

interface AnsweringState {
  phase: "answering";
  roundIndex: number;
  totalRounds: number;
  question: Question;
}

interface RevealedState {
  phase: "revealed";
  roundIndex: number;
  totalRounds: number;
  question: Question;
  answers: { A: Choice | null; B: Choice | null };
  matched: boolean;
  syncPoints: number;
}

type WyrView = AnsweringState | RevealedState;

export function WyrGame({
  socket,
  roomId,
  initialState,
}: {
  socket: AppSocket;
  roomId: string;
  initialState: unknown;
}) {
  const { getToken } = useAuth();
  const [role, setRole] = useState<Role | null>(null);
  const [view, setView] = useState<WyrView>(initialState as WyrView);
  const [myChoice, setMyChoice] = useState<Choice | null>(null);
  const [over, setOver] = useState<{
    syncPoints: number;
    xpAwarded: number;
    progress?: CoupleProgressSummary;
  } | null>(null);
  const [countdown, setCountdown] = useState(15);
  const lastRound = useRef<number>(-1);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      const me = await apiFetch<{ self: { role: Role } }>("/api/couples/me", token);
      setRole(me.self.role);
    })();
  }, [getToken]);

  useEffect(() => {
    const onState = ({ state }: { state: unknown }) => setView(state as WyrView);
    const onOver = ({
      results,
      xpAwarded,
      progress,
    }: {
      results: unknown;
      xpAwarded: number;
      progress?: CoupleProgressSummary;
    }) => setOver({ syncPoints: (results as { syncPoints: number }).syncPoints, xpAwarded, progress });
    socket.on("state_update", onState);
    socket.on("game_over", onOver);
    return () => {
      socket.off("state_update", onState);
      socket.off("game_over", onOver);
    };
  }, [socket]);

  // Reset per-round local state + restart the cosmetic countdown.
  useEffect(() => {
    if (view.phase !== "answering") return;
    if (view.roundIndex !== lastRound.current) {
      lastRound.current = view.roundIndex;
      setMyChoice(null);
      setCountdown(15);
    }
    const t = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [view]);

  function submit(choice: Choice) {
    if (myChoice) return;
    setMyChoice(choice);
    socket.emit("player_action", {
      roomId,
      actionType: "wyr_answer_submit",
      payload: { questionId: view.question.id, choice },
    });
  }

  if (over) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-2xl font-semibold">In sync {over.syncPoints} times! 💞</h1>
        <ProgressBanner xpAwarded={over.xpAwarded} progress={over.progress} />
      </div>
    );
  }

  const partnerRole: Role = role === "A" ? "B" : "A";

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-6">
      <div className="flex w-full justify-between text-xs text-black/50">
        <span>
          Round {view.roundIndex + 1} / {view.totalRounds}
        </span>
        {view.phase === "answering" && <span>{countdown}s</span>}
      </div>

      <h2 className="text-center text-lg font-medium">Would you rather…</h2>

      {(["A", "B"] as const).map((opt) => {
        const text = opt === "A" ? view.question.optionA : view.question.optionB;
        const picked = myChoice === opt;
        const revealed = view.phase === "revealed";
        const mineHere = revealed && role && view.answers[role] === opt;
        const partnerHere = revealed && view.answers[partnerRole] === opt;
        return (
          <button
            key={opt}
            disabled={view.phase !== "answering" || myChoice !== null}
            onClick={() => submit(opt)}
            className={`w-full rounded-lg border p-4 text-left transition ${
              picked || mineHere ? "border-black ring-2 ring-black" : "border-black/15"
            } disabled:cursor-default`}
          >
            <span className="block">{text}</span>
            {revealed && (
              <span className="mt-1 block text-xs text-black/50">
                {mineHere && "You"}
                {mineHere && partnerHere && " & "}
                {partnerHere && "Partner"}
              </span>
            )}
          </button>
        );
      })}

      {view.phase === "answering" && myChoice && (
        <p className="text-sm text-black/60">Locked in. Waiting for your partner…</p>
      )}
      {view.phase === "revealed" && (
        <p className="text-sm font-medium">
          {view.matched ? "Matched! 💞 +1 sync point" : "Different picks!"}
        </p>
      )}
    </div>
  );
}
