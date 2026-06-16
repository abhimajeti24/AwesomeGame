"use client";

import { useEffect, useRef, useState } from "react";
import type { AppSocket } from "@/lib/socket";
import type { CoupleProgressSummary, StrokeEvent } from "@linkup/types";
import { ProgressBanner } from "./ProgressBanner";

type Role = "drawer" | "guesser";
type Phase = "drawing" | "solved" | "timeout";

interface DrawView {
  phase: Phase;
  role?: Role;
  roundIndex: number;
  totalRounds: number;
  word?: string; // present for the drawer (live) and both on reveal
  lastGuess?: { text: string; correct: boolean };
  scores?: Record<string, number>;
}

const COLOR = "#111111";
const BRUSH = 4;
const THROTTLE_MS = 40;

export function DrawGame({
  socket,
  roomId,
  initialState,
}: {
  socket: AppSocket;
  roomId: string;
  initialState: unknown;
}) {
  const [view, setView] = useState<DrawView>(initialState as DrawView);
  const [guess, setGuess] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [over, setOver] = useState<{
    scores: Record<string, number>;
    xpAwarded: number;
    progress?: CoupleProgressSummary;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const strokeId = useRef("");
  const lastEmit = useRef(0);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const round = useRef(-1);

  const role = view.role;

  // Reset canvas + state on a new round.
  useEffect(() => {
    if (view.roundIndex !== round.current) {
      round.current = view.roundIndex;
      clearCanvas();
      setGuess("");
      setFeedback(null);
    }
  }, [view.roundIndex]);

  useEffect(() => {
    const onState = ({ state }: { state: unknown }) => {
      const s = state as DrawView;
      setView((prev) => ({ ...prev, ...s }));
      if (s.lastGuess && !s.lastGuess.correct) setFeedback(`"${s.lastGuess.text}" — nope!`);
    };
    const onStroke = ({ stroke }: { stroke: StrokeEvent }) => renderStroke(stroke);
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
    socket.on("draw_stroke", onStroke);
    socket.on("game_over", onOver);
    return () => {
      socket.off("state_update", onState);
      socket.off("draw_stroke", onStroke);
      socket.off("game_over", onOver);
    };
  }, [socket]);

  function clearCanvas() {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
    lastPoint.current = null;
  }

  // Render an incoming/local stroke segment (coords are 0..1 fractions).
  function renderStroke(s: StrokeEvent) {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const x = s.x * c.width;
    const y = s.y * c.height;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.brushSize;
    ctx.lineCap = "round";
    if (s.start || !lastPoint.current) {
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else {
      ctx.beginPath();
      ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    lastPoint.current = { x, y };
  }

  function pointerPos(e: React.PointerEvent): { x: number; y: number } {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  }

  function emitStroke(x: number, y: number, start: boolean) {
    const stroke: StrokeEvent = { x, y, color: COLOR, brushSize: BRUSH, strokeId: strokeId.current, start };
    renderStroke(stroke); // draw locally too (server never echoes to drawer)
    socket.emit("player_action", { roomId, actionType: "draw_stroke", payload: stroke });
  }

  function onPointerDown(e: React.PointerEvent) {
    if (role !== "drawer" || view.phase !== "drawing") return;
    drawing.current = true;
    strokeId.current = Math.random().toString(36).slice(2);
    lastPoint.current = null;
    const { x, y } = pointerPos(e);
    emitStroke(x, y, true);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drawing.current) return;
    const now = Date.now();
    if (now - lastEmit.current < THROTTLE_MS) return; // throttle to ~40ms (PRD §12.4)
    lastEmit.current = now;
    const { x, y } = pointerPos(e);
    emitStroke(x, y, false);
  }

  function onPointerUp() {
    drawing.current = false;
    lastPoint.current = null;
  }

  function submitGuess() {
    if (!guess.trim()) return;
    socket.emit("player_action", { roomId, actionType: "draw_guess_submit", payload: { text: guess.trim() } });
    setGuess("");
  }

  if (over) {
    const combined = Object.values(over.scores).reduce((a, b) => a + b, 0);
    return (
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-semibold">{combined} points together! 🎨</h1>
        <ProgressBanner xpAwarded={over.xpAwarded} progress={over.progress} />
      </div>
    );
  }

  const revealed = view.phase === "solved" || view.phase === "timeout";

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-3">
      <div className="flex w-full justify-between text-xs text-black/50">
        <span>Round {view.roundIndex + 1} / {view.totalRounds}</span>
        <span>{role === "drawer" ? "You draw" : "You guess"}</span>
      </div>

      {role === "drawer" && view.phase === "drawing" && (
        <p className="text-lg font-semibold">Draw: {view.word}</p>
      )}
      {role === "guesser" && view.phase === "drawing" && (
        <p className="text-sm text-black/60">Watch and guess what they&apos;re drawing!</p>
      )}

      <canvas
        ref={canvasRef}
        width={360}
        height={360}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        className={`rounded-lg border border-black/20 bg-white ${
          role === "drawer" && view.phase === "drawing" ? "cursor-crosshair touch-none" : ""
        }`}
      />

      {role === "guesser" && view.phase === "drawing" && (
        <div className="flex w-full gap-2">
          <input
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitGuess()}
            className="flex-1 rounded-md border border-black/15 px-3 py-2"
            placeholder="Your guess…"
          />
          <button onClick={submitGuess} className="rounded-md bg-black px-4 py-2 text-white">
            Guess
          </button>
        </div>
      )}

      {feedback && view.phase === "drawing" && <p className="text-sm text-black/50">{feedback}</p>}
      {revealed && (
        <p className="text-sm font-medium">
          {view.phase === "solved" ? "Guessed it! 🎉" : "Time's up!"} The word was{" "}
          <span className="font-semibold">{view.word}</span>.
        </p>
      )}
    </div>
  );
}
