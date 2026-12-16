// src/pages/home/components/HomeVideo.tsx
// YouTube video with a custom UI: play/pause and mute/unmute only.
// Nothing but the poster image loads from YouTube until the visitor presses play.
import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";

// ─── Minimal typings for the YouTube IFrame API ───────────────────────────────
interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  destroy(): void;
}
interface YTApi {
  Player: new (
    el: HTMLElement,
    options: {
      host?: string;
      videoId: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: () => void;
        onAutoplayBlocked?: () => void;
      };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_ENDED = 0;
const YT_PLAYING = 1;
const YT_PAUSED = 2;

// ─── API loader (one script tag, shared; a failed load can be retried) ────────
let apiPromise: Promise<YTApi> | null = null;
function loadYouTubeApi(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise<YTApi>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT!);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      script.remove();
      apiPromise = null;
      reject(new Error("YouTube API failed to load"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

/** Accepts watch, youtu.be, embed, shorts and live URLs. */
function getYouTubeId(url: string): string | null {
  return (
    url.match(
      /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|shorts\/|live\/|watch\?(?:[^#]*&)?v=))([\w-]{11})/,
    )?.[1] ?? null
  );
}

type Status = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

interface HomeVideoProps {
  url: string;
  title: string;
}

export default function HomeVideo({ url, title }: HomeVideoProps) {
  const videoId = getYouTubeId(url);
  const hostRef = useRef<HTMLDivElement>(null);
  const posterRef = useRef<HTMLImageElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const mutedRef = useRef(false);
  const mountedRef = useRef(false);
  const [status, setStatus] = useState<Status>("idle");
  const [muted, setMuted] = useState(false);
  const [hdPoster, setHdPoster] = useState(true);

  // YouTube answers a missing HD thumbnail with a 120px placeholder image.
  const checkPoster = (img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth <= 120) setHdPoster(false);
  };

  useEffect(() => {
    mountedRef.current = true;
    // The pre-rendered image may have settled before hydration.
    if (posterRef.current?.currentSrc) checkPoster(posterRef.current);
    return () => {
      mountedRef.current = false;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, []);

  if (!videoId) return null;

  const applyMuted = (next: boolean) => {
    mutedRef.current = next;
    setMuted(next);
  };

  const start = async () => {
    setStatus("loading");
    try {
      const YT = await loadYouTubeApi();
      if (!mountedRef.current || !hostRef.current) return;

      // The API replaces this node with its iframe, so keep it out of React's tree.
      const mount = document.createElement("div");
      hostRef.current.replaceChildren(mount);

      const player = new YT.Player(mount, {
        host: "https://www.youtube-nocookie.com",
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady: () => {
            // Only assigned once its methods are callable.
            playerRef.current = player;
            if (mutedRef.current) player.mute();
            player.playVideo();
          },
          onStateChange: ({ data }) => {
            if (data === YT_PLAYING) setStatus("playing");
            else if (data === YT_PAUSED) setStatus("paused");
            else if (data === YT_ENDED) setStatus("ended");
          },
          // Some browsers (notably iOS) only allow a muted start.
          onAutoplayBlocked: () => {
            applyMuted(true);
            player.mute();
            player.playVideo();
          },
          onError: () => setStatus("error"),
        },
      });
    } catch {
      if (mountedRef.current) setStatus("error");
    }
  };

  const togglePlay = () => {
    if (status === "loading") return;
    const player = playerRef.current;
    if (!player) void start();
    else if (status === "playing") player.pauseVideo();
    else player.playVideo();
  };

  const toggleMute = () => {
    const next = !mutedRef.current;
    applyMuted(next);
    if (next) playerRef.current?.mute();
    else playerRef.current?.unMute();
  };

  const isPlaying = status === "playing";
  const showPoster = status !== "playing" && status !== "paused";

  return (
    <section id="hv4-video" aria-label={title}>
      <div className="hv4-section-inner">
        <div className={`hv4-video-frame hv4-video-frame--${status}`}>
          <div ref={hostRef} className="hv4-video-host" />

          {/* Keeps pointer events off the iframe so YouTube's own UI never shows */}
          <div
            className="hv4-video-surface"
            onClick={status === "error" ? undefined : togglePlay}
            aria-hidden="true"
          >
            {showPoster && (
              <img
                ref={posterRef}
                className="hv4-video-poster"
                src={`https://i.ytimg.com/vi/${videoId}/${hdPoster ? "maxresdefault" : "hqdefault"}.jpg`}
                alt=""
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                onLoad={(e) => checkPoster(e.currentTarget)}
                onError={() => setHdPoster(false)}
              />
            )}
          </div>

          {status === "error" ? (
            <p className="hv4-video-error" role="alert">
              This video can't be played here.{" "}
              <a
                href={`https://www.youtube.com/watch?v=${videoId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Watch on YouTube
              </a>
            </p>
          ) : (
            <>
              <button
                type="button"
                className="hv4-video-btn hv4-video-btn--play"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause video" : "Play video"}
                aria-busy={status === "loading"}
              >
                {isPlaying ? (
                  <Pause fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play fill="currentColor" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className="hv4-video-btn hv4-video-btn--mute"
                onClick={toggleMute}
                aria-label={muted ? "Unmute video" : "Mute video"}
              >
                {muted ? (
                  <VolumeX aria-hidden="true" />
                ) : (
                  <Volume2 aria-hidden="true" />
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
