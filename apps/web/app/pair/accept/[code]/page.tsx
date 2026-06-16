"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { apiFetch, ApiError } from "@/lib/api";

const ERROR_COPY: Record<string, string> = {
  already_paired: "You're already linked with a partner.",
  cannot_accept_own_invite: "You can't accept your own invite.",
  invite_expired: "This invite has expired. Ask your partner for a new one.",
  invite_already_accepted: "This invite was already used.",
  invalid_invite_code: "That invite code isn't valid.",
};

export default function AcceptInvitePage() {
  const router = useRouter();
  const params = useParams<{ code: string }>();
  const { getToken } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function accept() {
    setError(null);
    setLoading(true);
    try {
      const token = await getToken();
      await apiFetch("/api/couples/accept", token, {
        method: "POST",
        body: JSON.stringify({ inviteCode: params.code }),
      });
      router.push("/lobby");
    } catch (err) {
      setError(err instanceof ApiError ? err.code : "something_went_wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col justify-center gap-6 p-6 text-center">
      <h1 className="text-2xl font-semibold">You&apos;ve been invited!</h1>
      <p className="text-sm text-black/60">
        Accept to link up and start playing together.
      </p>
      <p className="font-mono text-lg tracking-widest">{params.code}</p>
      <button
        onClick={accept}
        disabled={loading}
        className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "Linking…" : "Accept & link up"}
      </button>
      {error && (
        <p className="text-sm text-red-600">{ERROR_COPY[error] ?? error.replaceAll("_", " ")}</p>
      )}
    </main>
  );
}
