"use client";

import { useEffect, useState } from "react";
import type { AppSocket } from "@/lib/socket";
import type { CoupleProgressSummary } from "@linkup/types";
import { ProgressBanner } from "./ProgressBanner";

type Role = "answerer" | "guesser";
type Phase = "starting" | "answering" | "guessing" | "waiting" | "revealed";

interface GmaView {
  phase: Phase;
  role?: Role;
  roundIndex?: number;
  totalRounds?: number;
  question?: { id: string; prompt: string };
  answer?: string;
  guess?: string;
  result?: "exact" | "close" | "miss";
  scores?: Record<string, number>;
}

const RESULT_COPY: Record<string, string> = {
  exact: "Spot on! +2",
  close: "So close! +1",
  miss: "Not quite!",
};

export function GmaGame({
  socket,
  roomId,
  initialState,
}: {
  socket: AppSocket;
  roomId: string;
  initialState: unknown;
}) {
  const [view, setView] = useState<GmaView>(initialState as GmaView);
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [over, setOver] = useState<{
    scores: Record<string, number>;
    xpAwarded: number;
    progress?: CoupleProgressSummary;
  } | null>(null);

  useEffect(() => {
    const onState = ({ state }: { state: unknown }) => {
      setView(state as GmaView);
      setText("");
      setSubmitted(false);
    };
    const onOver = ({
      results,
      xpAwarded,
      progress,
    }: {
      results: unknown;
      xpAwarded: number;
      progress?: CoupleProgressSummary;
    }) => setOver({ scores: (results as { scores: Record<string, number> }).scores, xpAwarded, progress });
    socket.on("state_update", onState);
    socket.on("game_over", onOver);
    return () => {
      socket.off("state_update", onState);
      socket.off("game_over", onOver);
    };
  }, [socket]);

  function submit(actionType: "guess_answer_submit" | "guess_guess_submit") {
    if (!view.question || !text.trim()) return;
    setSubmitted(true);
    socket.emit("player_action", {
      roomId,
      actionType,
      payload: { questionId: view.question.id, text: text.trim() },
    });
  }

  if (over) {
    const total = Object.values(over.scores).reduce((a, b) => a + b, 0);
    return (
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-semibold">{total} points guessed right! 🎯</h1>
        <ProgressBanner xpAwarded={over.xpAwarded} progress={over.progress} />
      </div>
    );
  }

  const meta =
    view.totalRounds != null && view.roundIndex != null
      ? `Round ${view.roundIndex + 1} / ${view.totalRounds}`
      : "";

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-5 text-center">
      {meta && <span className="text-xs text-black/50">{meta}</span>}

      {view.phase === "starting" && <p>Getting ready…</p>}

      {view.phase === "waiting" && (
        <p className="text-black/60">
          {view.role === "guesser" ? "Your partner is answering…" : "Your partner is guessing…"}
        </p>
      )}

      {view.phase === "answering" && view.role === "answerer" && view.question && (
        <>
          <h2 className="text-lg font-medium">{view.question.prompt}</h2>
          <p className="text-xs text-black/50">Answer honestly — your partner will guess this.</p>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={submitted}
            className="w-full rounded-md border border-black/15 px-3 py-2"
            placeholder="Your answer…"
          />
          <button
            onClick={() => submit("guess_answer_submit")}
            disabled={submitted || !text.trim()}
            className="rounded-md bg-black px-5 py-2 text-white disabled:opacity-50"
          >
            {submitted ? "Sent" : "Lock in answer"}
          </button>
        </>
      )}

      {view.phase === "guessing" && view.role === "guesser" && view.question && (
        <>
          <h2 className="text-lg font-medium">{view.question.prompt}</h2>
          <p className="text-xs text-black/50">What did your partner say?</p>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={submitted}
            className="w-full rounded-md border border-black/15 px-3 py-2"
            placeholder="Your guess…"
          />
          <button
            onClick={() => submit("guess_guess_submit")}
            disabled={submitted || !text.trim()}
            className="rounded-md bg-black px-5 py-2 text-white disabled:opacity-50"
          >
            {submitted ? "Sent" : "Submit guess"}
          </button>
        </>
      )}

      {view.phase === "revealed" && (
        <div className="flex flex-col items-center gap-2">
          <h2 className="text-lg font-medium">{view.question?.prompt}</h2>
          <p className="text-sm">
            Answer: <span className="font-medium">{view.answer}</span>
          </p>
          <p className="text-sm">
            Guess: <span className="font-medium">{view.guess}</span>
          </p>
          <p className="text-sm font-semibold">{view.result && RESULT_COPY[view.result]}</p>
        </div>
      )}
    </div>
  );
}
