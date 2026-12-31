import * as React from "react"
import { motion } from "motion/react"
import { AudioLines, Check, Copy, Download, Loader2, Pause, Play, X } from "lucide-react"

import {
  activity,
  ActivityButton,
  ActivityCollapse,
  ActivityCompact,
  ActivityExpanded,
  ActivityGlyph,
  ActivityReveal,
  ActivityShared,
  ActivityTrigger,
  createActivityState,
  useActivityState,
  type ActivityViewHandle,
} from "@/src/components/ui/activity"

export type FeatureMetadata = {
  id?: string
  name: string
  category?: string
  badge?: string
  tags?: string[]
  description?: string
  deducting_amount?: number
  image?: string
  loading_messages?: string[]
  shaderColors?: string[]
}

export type PlayerFeature = {
  id: string
  metadata: FeatureMetadata
  data?: string
}

export type SongActivityState = {
  feature: PlayerFeature | null
  loading: boolean
  generating: boolean
  audioUrl: string | null
  audioMimeType: string | null
  coverUrl: string | null
  lyrics: string
  error: string | null
  onClose?: () => void
}

export const songState = createActivityState<SongActivityState>({
  feature: null,
  loading: true,
  generating: false,
  audioUrl: null,
  audioMimeType: null,
  coverUrl: null,
  lyrics: "",
  error: null,
  onClose: undefined,
})

const EQUALIZER = [0.9, 1.3, 0.7, 1.1]

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00"
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

function formatLyrics(raw: string): string {
  const sections: string[] = []
  let current: string[] = []

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      if (current.length > 0) {
        sections.push(current.join("\n"))
        current = []
      }
      continue
    }
    if (/^\[\[[A-Z0-9_-]+\]\]$/i.test(line)) {
      if (current.length > 0) {
        sections.push(current.join("\n"))
        current = []
      }
      continue
    }
    const cleaned = line.replace(/^\[:\]\s*/, "").trim()
    if (cleaned) current.push(cleaned)
  }

  if (current.length > 0) {
    sections.push(current.join("\n"))
  }

  return sections.join("\n\n")
}

function Rings({ large }: { large: boolean }) {
  return (
    <ActivityShared
      name="art"
      radius={999}
      className={`relative grid shrink-0 place-items-center ${large ? "size-20" : "size-9"}`}
    >
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          className="absolute inset-0 rounded-full border border-white/40"
          animate={{ scale: [1, large ? 1.65 : 1.28], opacity: [0.6, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, delay: index * 0.6, ease: "easeOut" }}
        />
      ))}
      <span className="relative grid size-full place-items-center rounded-full bg-[radial-gradient(circle_at_32%_24%,rgb(255_255_255/32%),rgb(255_255_255/7%)_38%,#0a0a0d_74%,#000000_100%)] text-white ring-1 ring-white/20 shadow-[inset_0_1px_1px_rgb(255_255_255/55%),inset_0_-2px_6px_rgb(0_0_0/90%),0_6px_16px_rgb(0_0_0/55%)]">
        <AudioLines className={large ? "size-8" : "size-4"} aria-hidden />
      </span>
    </ActivityShared>
  )
}

function Cover({ large, coverUrl, alt }: { large: boolean; coverUrl: string | null; alt: string }) {
  return (
    <ActivityShared
      name="art"
      radius={large ? 18 : 10}
      className={`shrink-0 overflow-hidden ring-1 ring-white/20 shadow-[0_8px_20px_rgb(0_0_0/60%),inset_0_1px_0_rgb(255_255_255/45%)] ${large ? "size-20" : "size-9"}`}
    >
      {coverUrl ? (
        <span className="relative block size-full">
          <img src={coverUrl} alt={alt} className="block size-full object-cover" />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgb(255_255_255/24%)_0%,rgb(255_255_255/3%)_36%,transparent_56%)]"
          />
        </span>
      ) : (
        <span
          aria-hidden
          className="relative grid size-full place-items-center bg-[radial-gradient(circle_at_28%_22%,#34343b_0%,#111114_48%,#030304_100%)]"
        >
          <span className="size-[68%] rounded-full border border-white/12 bg-[radial-gradient(circle_at_50%_50%,#050506_0%,#050506_28%,rgb(255_255_255/12%)_30%,#0b0b0e_46%,rgb(255_255_255/6%)_64%,#060608_100%)]" />
          <span className="absolute size-[18%] rounded-full bg-gradient-to-b from-white/75 to-white/20 ring-1 ring-black/60" />
          <span className="absolute inset-0 bg-[linear-gradient(135deg,rgb(255_255_255/28%)_0%,rgb(255_255_255/4%)_34%,transparent_54%)]" />
        </span>
      )}
    </ActivityShared>
  )
}

function Equalizer() {
  return (
    <span className="flex h-4 items-center gap-[3px] text-white/90" aria-hidden>
      {EQUALIZER.map((speed, index) => (
        <motion.span
          key={index}
          className="h-full w-[3px] rounded-full bg-current"
          animate={{ scaleY: [0.3, 1, 0.45, 0.8, 0.3] }}
          transition={{ duration: speed, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </span>
  )
}

export function SongActivity() {
  const { feature, loading, generating, audioUrl, audioMimeType, coverUrl, lyrics, error, onClose } =
    useActivityState(songState)
  const audioRef = React.useRef<HTMLAudioElement | null>(null)
  const copyTimerRef = React.useRef<number | null>(null)
  const [playing, setPlaying] = React.useState(false)
  const [copied, setCopied] = React.useState(false)
  const [currentTime, setCurrentTime] = React.useState(0)
  const [duration, setDuration] = React.useState(0)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  React.useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    if (!audioUrl) {
      audio.pause()
      audio.currentTime = 0
      setPlaying(false)
      setCurrentTime(0)
      setDuration(0)
      return
    }

    setCurrentTime(0)
    setDuration(0)
    audio.load()
    void audio.play().catch(() => {
      setPlaying(false)
    })
  }, [audioUrl])

  const togglePlay = React.useCallback(() => {
    const audio = audioRef.current
    if (!audio || !audioUrl) return
    if (audio.paused) {
      void audio.play().catch(() => {
        setPlaying(false)
      })
    } else {
      audio.pause()
    }
  }, [audioUrl])

  const handleSeek = React.useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current
    const next = Number(event.target.value)
    if (!audio || !Number.isFinite(next)) return
    audio.currentTime = next
    setCurrentTime(next)
  }, [])

  const title = feature
    ? feature.metadata.name
    : generating
      ? "Generating…"
      : loading
        ? "Loading…"
        : "Select a feature"
  const subtitle = generating ? "Creating your song…" : feature?.metadata.category
  const ext = audioMimeType === "audio/wav" ? "wav" : "mp3"
  const downloadName = `${(feature?.metadata.name || "song").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "song"}.${ext}`
  const displayLyrics = React.useMemo(() => formatLyrics(lyrics), [lyrics])

  const handleCopyLyrics = React.useCallback(() => {
    if (!displayLyrics) return
    void navigator.clipboard.writeText(displayLyrics).then(() => {
      setCopied(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false)
        copyTimerRef.current = null
      }, 1500)
    })
  }, [displayLyrics])

  return (
    <>
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
      />

      <ActivityGlyph label={title}>
        {audioUrl || coverUrl ? <Cover large={false} coverUrl={coverUrl} alt={title} /> : <Rings large={false} />}
      </ActivityGlyph>

      <ActivityCompact className="pr-2.5">
        <ActivityTrigger className="min-w-0">
          {audioUrl || coverUrl ? <Cover large={false} coverUrl={coverUrl} alt={title} /> : <Rings large={false} />}
          <ActivityShared name="title" text className="min-w-0 truncate text-sm font-medium tracking-[-0.01em] text-white">
            {title}
            {subtitle && <span className="font-normal text-white/55"> · {subtitle}</span>}
          </ActivityShared>
        </ActivityTrigger>
        <span className="ml-auto shrink-0 pl-2">
          {generating ? (
            <Loader2 className="size-4 animate-spin text-white/85" aria-hidden />
          ) : audioUrl ? (
            <ActivityButton
              variant="solid"
              size="icon-sm"
              aria-label={playing ? `Pause ${title}` : `Play ${title}`}
              onClick={togglePlay}
            >
              {playing ? (
                <Pause className="fill-current" />
              ) : (
                <Play className="translate-x-px fill-current" />
              )}
            </ActivityButton>
          ) : (
            <Equalizer />
          )}
        </span>
      </ActivityCompact>

      <ActivityExpanded className="gap-4 p-1.5">
        <div className="flex items-center gap-4">
          {audioUrl || coverUrl ? <Cover large coverUrl={coverUrl} alt={title} /> : <Rings large />}
          <span className="flex min-w-0 flex-col gap-0.5">
            <ActivityShared name="title" text className="truncate text-lg font-medium tracking-[-0.015em] text-white">
              {title}
            </ActivityShared>
            {subtitle && <span className="truncate text-sm text-white/60">{subtitle}</span>}
            {error && <span className="text-xs text-red-300">{error}</span>}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-1 self-start">
            <ActivityCollapse />
          </span>
        </div>

        {generating && !audioUrl && (
          <ActivityReveal className="flex justify-center py-4">
            <Loader2 className="size-6 animate-spin text-white/80" aria-hidden />
          </ActivityReveal>
        )}

        {audioUrl && (
          <ActivityReveal className="flex flex-col gap-1.5">
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              onChange={handleSeek}
              aria-label="Seek track"
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-white"
            />
            <div className="flex justify-between text-[11px] font-medium tabular-nums text-white/55">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </ActivityReveal>
        )}

        {displayLyrics && (
          <ActivityReveal>
            <div className="relative rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
              <button
                type="button"
                onClick={handleCopyLyrics}
                aria-label={copied ? "Lyrics copied" : "Copy lyrics"}
                className="absolute top-2 right-2 z-10 grid size-7 cursor-pointer place-items-center rounded-full bg-black/45 text-white/80 backdrop-blur-sm transition-colors hover:bg-black/70 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              </button>
              <div className="max-h-[min(18rem,40svh)] overflow-y-auto px-3.5 py-2.5 pr-11 text-[13px] leading-relaxed whitespace-pre-wrap text-white/88">
                {displayLyrics}
              </div>
            </div>
          </ActivityReveal>
        )}

        {!displayLyrics && !generating && feature?.metadata.description && (
          <ActivityReveal>
            <p className="text-xs leading-relaxed text-white/65">{feature.metadata.description}</p>
          </ActivityReveal>
        )}

        <ActivityReveal className="flex gap-2">
          <ActivityButton
            variant="solid"
            size="lg"
            className="flex-1"
            disabled={!audioUrl || generating}
            onClick={togglePlay}
          >
            {generating ? (
              <Loader2 className="animate-spin" />
            ) : playing ? (
              <Pause className="fill-current" />
            ) : (
              <Play className="fill-current" />
            )}
            {generating ? "Generating…" : playing ? "Pause" : "Play"}
          </ActivityButton>
          {audioUrl && (
            <a
              href={audioUrl}
              download={downloadName}
              aria-label={`Download ${title}`}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/12 text-white ring-1 ring-white/15 transition-colors hover:bg-white/20"
            >
              <Download className="size-4" aria-hidden />
            </a>
          )}
          {onClose && (
            <ActivityButton
              variant="soft"
              size="icon-lg"
              aria-label="Close player"
              onClick={onClose}
            >
              <X />
            </ActivityButton>
          )}
        </ActivityReveal>
      </ActivityExpanded>
    </>
  )
}

export function showSong(onDismiss?: () => void): ActivityViewHandle {
  return activity.show({
    id: "song",
    view: SongActivity,
    onDismiss,
  })
}
