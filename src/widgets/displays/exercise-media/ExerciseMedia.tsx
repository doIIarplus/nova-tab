import { useEffect, useState } from "react";
import { cn } from "@/lib/cn.js";
import {
  findExerciseMedia,
  exerciseGifUrl,
  STRONG_MATCH,
  type ExerciseMatch,
} from "./exercise-match.js";

function capitalize(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/**
 * Form animation for a Hevy exercise, fuzzy-matched to ExerciseDB.
 * Renders nothing when there's no confident match or the image can't load
 * (offline, CDN down), so callers can drop it into a layout unconditionally.
 * The GIF is fetched from ExerciseDB's CDN only when this mounts.
 */
export function ExerciseMedia({
  title,
  primaryMuscle,
  className,
}: {
  title: string;
  primaryMuscle?: string | null;
  className?: string;
}) {
  // undefined = still matching; null = no match.
  const [match, setMatch] = useState<ExerciseMatch | null | undefined>(undefined);
  const [img, setImg] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let alive = true;
    setMatch(undefined);
    setImg("loading");
    findExerciseMedia(title, primaryMuscle)
      .then((m) => alive && setMatch(m))
      .catch(() => alive && setMatch(null));
    return () => {
      alive = false;
    };
  }, [title, primaryMuscle]);

  if (match === null || img === "error") return null;

  const name = match ? capitalize(match.name) : "";
  const approximate = !!match && match.score < STRONG_MATCH;

  return (
    <figure className={cn("w-32 shrink-0 flex flex-col gap-1.5", className)}>
      {/* ExerciseDB animations are drawn on white; keep the tile white in
          both themes so the figure's edges don't show. */}
      <div className="relative w-32 h-32 rounded-lg overflow-hidden bg-white ring-1 ring-surface-700/50">
        {match && (
          <img
            src={exerciseGifUrl(match.mediaId)}
            alt={`Animation: ${name}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setImg("ready")}
            onError={() => setImg("error")}
            className={cn(
              "w-full h-full object-contain transition-opacity duration-150",
              img === "ready" ? "opacity-100" : "opacity-0",
            )}
          />
        )}
        {img !== "ready" && <div className="absolute inset-0 bg-surface-800 animate-pulse" aria-hidden />}
      </div>
      {match && (
        <figcaption
          className="text-xs text-surface-400 leading-snug line-clamp-2"
          title={`Matched to ExerciseDB “${match.name}”${approximate ? " (closest match)" : ""}`}
        >
          {approximate && <span className="text-surface-500">Closest match: </span>}
          {name}
        </figcaption>
      )}
    </figure>
  );
}
