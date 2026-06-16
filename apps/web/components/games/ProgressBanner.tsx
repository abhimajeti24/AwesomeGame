import type { CoupleProgressSummary } from "@linkup/types";

/** Shared XP / level-up / streak line shown on every game-over screen. */
export function ProgressBanner({
  xpAwarded,
  progress,
}: {
  xpAwarded: number;
  progress?: CoupleProgressSummary;
}) {
  return (
    <div className="flex flex-col items-center gap-1 text-sm text-black/60">
      <span>+{xpAwarded} couple XP</span>
      {progress && (
        <>
          {progress.leveledUp && (
            <span className="font-medium text-black">🎉 Level up! You&apos;re now level {progress.level}</span>
          )}
          {progress.streakIncreased && progress.streakDays > 0 && (
            <span>🔥 {progress.streakDays}-day streak</span>
          )}
        </>
      )}
    </div>
  );
}
