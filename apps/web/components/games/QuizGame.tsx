"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { apiFetch } from "@/lib/api";
import type { AppSocket } from "@/lib/socket";
import type { CoupleProgressSummary } from "@linkup/types";
import { ProgressBanner } from "./ProgressBanner";

interface AnswerRecord {
  selectedOption: number;
  correct: boolean;
  bonus: number;
  points: number;
}

interface QuizView {
  phase: "answering" | "revealed";
  roundIndex: number;
  totalRounds: number;
  question: { id: string; prompt: string; options: string[] };
  correctOptionIndex?: number;
  answers?: Record<string, AnswerRecord>;
  scores?: Record<string, number>;
}

export function QuizGame({
  socket,
  roomId,
  initialState,
}: {
  socket: AppSocket;
  roomId: string;
  initialState: unknown;
}) {
  const { getToken } = useAuth();
  const [me, setMe] = useState<{ id: string; partnerName: string } | null>(null);
  const [view, setView] = useState<QuizView>(initialState as QuizView);
  const [picked, setPicked] = useState<number | null>(null);
  const [over, setOver] = useState<{
    scores: Record<string, number>;
    winner: string | null;
    xpAwarded: number;
    progress?: CoupleProgressSummary;
  } | null>(null);
  const [countdown, setCountdown] = useState(15);
  const lastRound = useRef(-1);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      const data = await apiFetch<{ self: { id: string }; partner: { displayName: string } | null }>(
        "/api/couples/me",
        token,
      );
      setMe({ id: data.self.id, partnerName: data.partner?.displayName ?? "Partner" });
    })();
  }, [getToken]);

  useEffect(() => {
    const onState = ({ state }: { state: unknown }) => setView(state as QuizView);
    const onOver = ({
      results,
      xpAwarded,
      progress,
    }: {
      results: unknown;
      xpAwarded: number;
      progress?: CoupleProgressSummary;
    }) => {
      const r = results as { scores: Record<string, number>; winner: string | null };
      setOver({ scores: r.scores, winner: r.winner, xpAwarded, progress });
    };
    socket.on("state_update", onState);
    socket.on("game_over", onOver);
    return () => {
      socket.off("state_update", onState);
      socket.off("game_over", onOver);
    };
  }, [socket]);

  useEffect(() => {
    if (view.phase !== "answering") return;
    if (view.roundIndex !== lastRound.current) {
      lastRound.current = view.roundIndex;
      setPicked(null);
      setCountdown(15);
    }
    const t = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [view]);

  function answer(i: number) {
    if (picked !== null) return;
    setPicked(i);
    socket.emit("player_action", {
      roomId,
      actionType: "quiz_answer_submit",
      payload: { questionId: view.question.id, selectedOption: i },
    });
  }

  function scoreLine(scores: Record<string, number>) {
    const myScore = me ? (scores[me.id] ?? 0) : 0;
    const partnerScore = me
      ? Object.entries(scores).find(([id]) => id !== me.id)?.[1] ?? 0
      : 0;
    return (
      <div className="flex justify-center gap-6 text-sm">
        <span>You: {myScore}</span>
        <span>{me?.partnerName}: {partnerScore}</span>
      </div>
    );
  }

  if (over) {
    const youWon = me && over.winner === me.id;
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-2xl font-semibold">
          {over.winner === null ? "It's a tie!" : youWon ? "You won! 🏆" : `${me?.partnerName} won! 🏆`}
        </h1>
        {scoreLine(over.scores)}
        <ProgressBanner xpAwarded={over.xpAwarded} progress={over.progress} />
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-5">
      <div className="flex w-full justify-between text-xs text-black/50">
        <span>Round {view.roundIndex + 1} / {view.totalRounds}</span>
        {view.phase === "answering" && <span>{countdown}s</span>}
      </div>

      <h2 className="text-center text-lg font-medium">{view.question.prompt}</h2>

      <div className="grid w-full grid-cols-1 gap-2">
        {view.question.options.map((opt, i) => {
          const revealed = view.phase === "revealed";
          const isCorrect = revealed && view.correctOptionIndex === i;
          const isPicked = picked === i;
          return (
            <button
              key={i}
              disabled={view.phase !== "answering" || picked !== null}
              onClick={() => answer(i)}
              className={`rounded-md border px-4 py-2 text-left transition ${
                isCorrect
                  ? "border-green-600 bg-green-50"
                  : isPicked
                    ? "border-black ring-2 ring-black"
                    : "border-black/15"
              } disabled:cursor-default`}
            >
              {opt}
            </button>
          );
        })}
      </div>

      {view.phase === "answering" && picked !== null && (
        <p className="text-sm text-black/60">Answer locked. Waiting…</p>
      )}
      {view.phase === "revealed" && view.scores && scoreLine(view.scores)}
    </div>
  );
}
