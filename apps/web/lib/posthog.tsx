"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import posthog from "posthog-js";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";

let initialized = false;

/**
 * Client analytics: pageviews + identify. Product/game events are emitted
 * server-side (authoritative). No-op when the key is unset (dev/local).
 * PRIVACY: never capture intimate content here either.
 */
export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { userId, isSignedIn } = useAuth();

  useEffect(() => {
    if (!KEY || initialized) return;
    posthog.init(KEY, { api_host: HOST, capture_pageview: false });
    initialized = true;
  }, []);

  useEffect(() => {
    if (!KEY || !initialized) return;
    posthog.capture("$pageview", { $current_url: pathname });
  }, [pathname]);

  useEffect(() => {
    if (!KEY || !initialized) return;
    if (isSignedIn && userId) posthog.identify(userId);
    else posthog.reset();
  }, [isSignedIn, userId]);

  return <>{children}</>;
}
