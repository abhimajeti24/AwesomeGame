import Link from "next/link";
import { SignedIn, SignedOut } from "@clerk/nextjs";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-lg flex-1 flex-col items-center justify-center gap-8 p-6 text-center">
      <div className="flex flex-col gap-3">
        <h1 className="text-4xl font-bold tracking-tight">LinkUp</h1>
        <p className="text-black/60">
          Play together, anywhere. Real-time games for long-distance couples.
        </p>
      </div>

      <div className="flex gap-3">
        <SignedOut>
          <Link href="/signup" className="rounded-md bg-black px-5 py-2.5 text-white">
            Get started
          </Link>
          <Link href="/login" className="rounded-md border border-black/20 px-5 py-2.5">
            Log in
          </Link>
        </SignedOut>
        <SignedIn>
          <Link href="/lobby" className="rounded-md bg-black px-5 py-2.5 text-white">
            Open lobby
          </Link>
        </SignedIn>
      </div>
    </main>
  );
}
