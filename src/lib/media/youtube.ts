const YT_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts a clean 11-character YouTube video ID from any standard URL format:
 * - https://www.youtube.com/watch?v=ID
 * - https://youtu.be/ID
 * - https://www.youtube.com/shorts/ID
 * - https://www.youtube.com/embed/ID
 * - https://m.youtube.com/watch?v=ID
 */
export function extractYouTubeVideoId(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (YT_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, "").replace(/^m\./, "");

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id && YT_ID_REGEX.test(id) ? id : null;
    }

    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const vParam = parsed.searchParams.get("v");
      if (vParam && YT_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const segments = parsed.pathname.split("/").filter(Boolean);
      if (
        (segments[0] === "shorts" ||
          segments[0] === "embed" ||
          segments[0] === "live") &&
        segments[1] &&
        YT_ID_REGEX.test(segments[1])
      ) {
        return segments[1];
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function buildYouTubeEmbedUrl(options: {
  videoId: string;
  autoPlay?: boolean;
  muted?: boolean;
  loop?: boolean;
  startSec?: number | null;
  endSec?: number | null;
}): string {
  const {
    videoId,
    autoPlay = false,
    muted = true,
    loop = true,
    startSec,
    endSec,
  } = options;

  const params = new URLSearchParams({
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    autoplay: autoPlay ? "1" : "0",
    mute: muted ? "1" : "0",
  });

  if (loop) {
    params.set("loop", "1");
    params.set("playlist", videoId);
  }
  if (typeof startSec === "number" && startSec > 0) {
    params.set("start", String(Math.floor(startSec)));
  }
  if (typeof endSec === "number" && endSec > 0) {
    params.set("end", String(Math.floor(endSec)));
  }

  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}
