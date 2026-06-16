"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { apiFetch, ApiError } from "@/lib/api";

interface InviteResponse {
  inviteCode: string;
  expiresAt: string;
  acceptUrl: string;
}

export default function PairPage() {
  const { getToken } = useAuth();
  const [invite, setInvite] = useState<InviteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function generate() {
    setError(null);
    setLoading(true);
    try {
      const token = await getToken();
      const data = await apiFetch<InviteResponse>("/api/couples/invite", token, {
        method: "POST",
      });
      setInvite(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.code : "something_went_wrong");
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!invite) return;
    await navigator.clipboard.writeText(invite.acceptUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Link up with your partner</h1>
      <p className="text-sm text-black/60">
        Generate an invite and send it to your partner. It works once and expires in 24 hours.
      </p>

      {!invite ? (
        <button
          onClick={generate}
          disabled={loading}
          className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
        >
          {loading ? "Generating…" : "Generate invite"}
        </button>
      ) : (
        <div className="flex flex-col gap-3 rounded-lg border border-black/15 p-4">
          <span className="text-xs uppercase tracking-wide text-black/50">Invite code</span>
          <span className="font-mono text-2xl tracking-widest">{invite.inviteCode}</span>
          <button
            onClick={copy}
            className="rounded-md border border-black/20 px-3 py-2 text-sm"
          >
            {copied ? "Copied!" : "Copy invite link"}
          </button>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-600">
          {error === "already_paired"
            ? "You're already linked with a partner."
            : error.replaceAll("_", " ")}
        </p>
      )}
    </main>
  );
}
