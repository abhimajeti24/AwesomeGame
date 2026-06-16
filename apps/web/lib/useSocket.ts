"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { getSocket, disconnectSocket, type AppSocket } from "./socket";

/**
 * Connect the singleton Socket.IO client using the current Clerk token.
 * Returns the socket once connected (null while authenticating).
 */
export function useSocket(): { socket: AppSocket | null; connected: boolean } {
  const { getToken, isSignedIn } = useAuth();
  const [socket, setSocket] = useState<AppSocket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;

    (async () => {
      const token = await getToken();
      if (!active || !token) return;
      const s = getSocket(token);
      setSocket(s);
      setConnected(s.connected);
      s.on("connect", () => setConnected(true));
      s.on("disconnect", () => setConnected(false));
    })();

    return () => {
      active = false;
    };
  }, [isSignedIn, getToken]);

  // Tear down on full unmount (sign-out handled by Clerk separately).
  useEffect(() => () => disconnectSocket(), []);

  return { socket, connected };
}
