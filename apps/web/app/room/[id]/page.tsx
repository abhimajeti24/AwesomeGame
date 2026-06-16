"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useSocket } from "@/lib/useSocket";
import { WyrGame } from "@/components/games/WyrGame";
import { GmaGame } from "@/components/games/GmaGame";
import { QuizGame } from "@/components/games/QuizGame";
import { DrawGame } from "@/components/games/DrawGame";
import type { GameTypeName } from "@linkup/types";

type Phase = "joining" | "waiting_partner" | "ready" | "playing";

export default function RoomPage() {
  const { id: roomId } = useParams<{ id: string }>();
  const { socket, connected } = useSocket();
  const [phase, setPhase] = useState<Phase>("joining");
  const [gameType, setGameType] = useState<GameTypeName | null>(null);
  const [initialState, setInitialState] = useState<unknown>(null);
  const [partnerHere, setPartnerHere] = useState(false);

  useEffect(() => {
    if (!socket || !connected) return;

    socket.emit("join_room", { roomId });

    const onPartnerJoined = () => setPartnerHere(true);
    const onGameStart = ({
      gameType,
      initialState,
    }: {
      gameType: GameTypeName;
      initialState: unknown;
    }) => {
      setGameType(gameType);
      setInitialState(initialState);
      setPhase("playing");
    };
    const onRejected = ({ reason }: { reason: string }) => {
      console.warn("room rejected:", reason);
    };

    socket.on("partner_joined", onPartnerJoined);
    socket.on("game_start", onGameStart);
    socket.on("action_rejected", onRejected);

    setPhase("waiting_partner");

    return () => {
      socket.off("partner_joined", onPartnerJoined);
      socket.off("game_start", onGameStart);
      socket.off("action_rejected", onRejected);
    };
  }, [socket, connected, roomId]);

  function signalReady() {
    socket?.emit("ready", { roomId });
    setPhase("ready");
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      {phase !== "playing" ? (
        <>
          <h1 className="text-xl font-semibold">Getting the room ready…</h1>
          <p className="text-sm text-black/60">
            {partnerHere ? "Your partner is here." : "Waiting for your partner to join…"}
          </p>
          <button
            onClick={signalReady}
            disabled={phase === "ready"}
            className="rounded-md bg-black px-5 py-2.5 text-white disabled:opacity-50"
          >
            {phase === "ready" ? "Ready — waiting for partner…" : "I'm ready"}
          </button>
        </>
      ) : gameType === "wyr" && socket ? (
        <WyrGame socket={socket} roomId={roomId} initialState={initialState} />
      ) : gameType === "guess_my_answer" && socket ? (
        <GmaGame socket={socket} roomId={roomId} initialState={initialState} />
      ) : gameType === "couple_quiz" && socket ? (
        <QuizGame socket={socket} roomId={roomId} initialState={initialState} />
      ) : gameType === "drawing" && socket ? (
        <DrawGame socket={socket} roomId={roomId} initialState={initialState} />
      ) : (
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">Game started!</h1>
          <p className="text-sm text-black/60">{gameType} — gameplay UI coming next.</p>
        </div>
      )}
    </main>
  );
}
