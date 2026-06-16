"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useUser } from "@clerk/nextjs";
import { apiFetch, ApiError } from "@/lib/api";

export default function OnboardingPage() {
  const router = useRouter();
  const { getToken } = useAuth();
  const { user } = useUser();

  const [displayName, setDisplayName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const token = await getToken();
      const email = user?.primaryEmailAddress?.emailAddress ?? "";
      await apiFetch("/api/users/profile", token, {
        method: "POST",
        body: JSON.stringify({ email, displayName, dateOfBirth }),
      });
      router.push("/pair");
    } catch (err) {
      setError(err instanceof ApiError ? err.code : "something_went_wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Tell us about you</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Display name
          <input
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="rounded-md border border-black/15 px-3 py-2"
            placeholder="What should your partner see?"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Date of birth
          <input
            required
            type="date"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="rounded-md border border-black/15 px-3 py-2"
          />
        </label>
        {error && <p className="text-sm text-red-600">{error.replaceAll("_", " ")}</p>}
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? "Saving…" : "Continue"}
        </button>
      </form>
    </main>
  );
}
