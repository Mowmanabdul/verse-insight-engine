import { useState, useRef, useEffect, useCallback } from "react";
import { useSurahVerses, TranslatedAyah } from "@/hooks/useQuranData";
import { useAudioPlayer, PlayMode } from "@/hooks/useAudioPlayer";
import { motion } from "framer-motion";
import { Play, Pause, Loader2, Volume2, Square, SkipBack, SkipForward } from "lucide-react";
import VerseMarkdown from "@/components/VerseMarkdown";

type DisplayMode = "both" | "arabic" | "english";

interface VerseDisplayProps {
  surahNumber: number;
  reciterId: string;
  onAyahClick: (ayah: TranslatedAyah) => void;
  selectedAyah: number | null;
  notedAyahs?: Set<number>;
}

const VerseDisplay = ({ surahNumber, reciterId, onAyahClick, selectedAyah, notedAyahs }: VerseDisplayProps) => {
  const { verses, loading, surahInfo } = useSurahVerses(surahNumber);
  const {
    playingAyah, isLoading: audioLoading, isPaused, playMode, setPlayMode,
    isPlayingSurah, playbackRate, canGoNext, play, playSurah, stop,
    togglePlayback, setPlaybackRate, nextAyah, previousAyah, setSurahRange,
  } = useAudioPlayer(reciterId);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("both");
  const [scrollProgress, setScrollProgress] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const verseRefs = useRef<Map<number, HTMLElement>>(new Map());

  // Thin gold reading-progress bar
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setScrollProgress(max > 0 ? Math.min(1, el.scrollTop / max) : 0);
  }, []);

  // Set surah range when verses load
  useEffect(() => {
    if (verses.length > 0) {
      setSurahRange(verses[0].number, verses[verses.length - 1].number);
    }
  }, [verses, setSurahRange]);

  // Stop audio & scroll to top when surah changes
  useEffect(() => {
    stop();
    setScrollProgress(0);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [surahNumber]);

  // Auto-scroll to currently playing ayah
  useEffect(() => {
    if (!playingAyah || !scrollRef.current) return;
    const el = verseRefs.current.get(playingAyah);
    if (el) {
      const container = scrollRef.current;
      const elTop = el.offsetTop - container.offsetTop;
      const scrollTarget = elTop - container.clientHeight / 4;
      container.scrollTo({ top: scrollTarget, behavior: "smooth" });
    }
  }, [playingAyah]);

  // Keyboard: Escape to deselect
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selectedAyah) {
        onAyahClick({ numberInSurah: selectedAyah } as TranslatedAyah);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedAyah, onAyahClick]);

  const setVerseRef = useCallback((globalNumber: number, el: HTMLElement | null) => {
    if (el) verseRefs.current.set(globalNumber, el);
    else verseRefs.current.delete(globalNumber);
  }, []);

  const displayModes: { value: DisplayMode; label: string }[] = [
    { value: "both", label: "Both" },
    { value: "arabic", label: "عربي" },
    { value: "english", label: "English" },
  ];

  const playModes: { value: PlayMode; label: string }[] = [
    { value: "ayah", label: "Per Ayah" },
    { value: "surah", label: "Full Surah" },
  ];

  const handlePlaySurah = () => {
    if (verses.length === 0) return;
    playSurah(verses[0].number, verses[verses.length - 1].number);
  };

  const currentPlayingVerse = verses.find((ayah) => ayah.number === playingAyah);
  const playbackSpeeds = [0.75, 1, 1.25, 1.5];

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto" />
          <p className="text-sm text-muted-foreground">Loading verses...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full">
      {/* Compact surah header + controls in one bar */}
      <div className="px-3 py-1.5 sm:py-2 border-b border-border flex flex-nowrap items-center gap-x-2 sm:gap-x-3 overflow-x-auto">
        {surahInfo && (
          <div className="flex items-center gap-1.5 sm:gap-2 mr-auto min-w-0">
            <h2 className="font-arabic text-base sm:text-lg text-primary gold-glow shrink-0">{surahInfo.name}</h2>
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-muted-foreground min-w-0 truncate">
              <span className="hidden sm:inline truncate">{surahInfo.englishName}</span>
              <span className="hidden sm:inline text-border">·</span>
              <span className={`hidden sm:inline px-1.5 py-px rounded font-medium ${
                surahInfo.revelationType === "Meccan"
                  ? "bg-primary/10 text-primary/70"
                  : "bg-accent/30 text-accent-foreground/70"
              }`}>
                {surahInfo.revelationType}
              </span>
              <span className="whitespace-nowrap">{surahInfo.numberOfAyahs} <span className="hidden sm:inline">Ayahs</span><span className="sm:hidden">āyāt</span></span>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div className="hidden md:flex items-center bg-secondary/50 rounded-md p-px">
            {displayModes.map((m) => (
              <button
                key={m.value}
                onClick={() => setDisplayMode(m.value)}
                className={`px-2 py-1 text-[11px] rounded transition-all ${
                  displayMode === m.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Verse display mode"
            value={displayMode}
            onChange={(event) => setDisplayMode(event.target.value as DisplayMode)}
            className="md:hidden h-7 w-[4.25rem] rounded-md border border-border bg-background px-1 text-[10px] text-foreground outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="both">Both</option>
            <option value="arabic">Arabic</option>
            <option value="english">English</option>
          </select>

          <div className="hidden md:flex items-center bg-secondary/50 rounded-md p-px">
            {playModes.map((m) => (
              <button
                key={m.value}
                onClick={() => { setPlayMode(m.value); if (isPlayingSurah) stop(); }}
                className={`px-2 py-1 text-[11px] rounded transition-all ${
                  playMode === m.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Playback mode"
            value={playMode}
            onChange={(event) => {
              const mode = event.target.value as PlayMode;
              setPlayMode(mode);
              if (isPlayingSurah) stop();
            }}
            className="md:hidden h-7 w-[4.5rem] rounded-md border border-border bg-background px-1 text-[10px] text-foreground outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="ayah">Per Ayah</option>
            <option value="surah">Full Surah</option>
          </select>

          {playMode === "surah" && (
            <button
              onClick={handlePlaySurah}
              aria-label={isPlayingSurah ? "Stop full surah playback" : "Play full surah"}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] rounded-md transition-all ${
                isPlayingSurah
                  ? "bg-destructive text-destructive-foreground"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              }`}
            >
              {isPlayingSurah ? <><Square className="w-2.5 h-2.5" /><span className="hidden md:inline">Stop</span></> : <><Volume2 className="w-2.5 h-2.5" /><span className="hidden md:inline">Play</span></>}
            </button>
          )}
        </div>
      </div>

      {/* Reading progress bar */}
      <div className="h-[2px] shrink-0 bg-transparent" aria-hidden="true">
        <div
          className="h-full bg-primary/70 origin-left transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${scrollProgress})` }}
        />
      </div>

      {/* Verses */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto scrollbar-thin px-4 sm:px-8 pb-10"
      >
        <div className="max-w-3xl mx-auto">
          {/* Bismillah scrolls away naturally as the reader moves through the surah. */}
          {surahNumber !== 1 && surahNumber !== 9 && (
            <div className="py-3 sm:py-6 border-b border-border/20">
              <div className="bismillah-ornament">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>
              <div className="verse-ornament mt-2"><span>۞</span></div>
            </div>
          )}

          {verses.map((ayah, i) => {
            const isCurrentAudio = playingAyah === ayah.number;
            const isPlaying = isCurrentAudio && !isPaused;
            const isSelected = selectedAyah === ayah.numberInSurah;
            const hasNote = notedAyahs?.has(ayah.numberInSurah) ?? false;
            const isHighlighted = isCurrentAudio || isSelected;

            return (
              <motion.article
                key={ayah.number}
                ref={(el) => setVerseRef(ayah.number, el)}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.015, 0.6) }}
                onClick={() => onAyahClick(ayah)}
                className={`group relative cursor-pointer px-4 sm:px-6 py-6 rounded-xl transition-all active:scale-[0.995] ${
                  isHighlighted
                    ? "bg-primary/[0.04] ring-1 ring-primary/20"
                    : "hover:bg-secondary/30 active:bg-primary/[0.06]"
                }`}
              >
                {/* Top meta row: ayah disc + actions */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5">
                    <span className={`ayah-number-disc ${isHighlighted ? "is-active" : ""}`}>
                      {ayah.numberInSurah}
                    </span>
                    {hasNote && (
                      <span
                        className="flex items-center gap-1 text-[10px] font-medium text-primary/70 uppercase tracking-wider"
                        title="You have a personal note on this ayah"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                        Note
                      </span>
                    )}
                    <span className="hidden sm:inline text-[10px] text-muted-foreground/60 uppercase tracking-wider">
                      Juz {ayah.juz} · Page {ayah.page}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {playMode === "ayah" && (
                      <button
                        onClick={(e) => { e.stopPropagation(); play(ayah.number); }}
                        className={`w-7 h-7 flex items-center justify-center rounded-full transition-all ${
                          isPlaying
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground/50 hover:bg-primary/15 hover:text-primary opacity-0 group-hover:opacity-100"
                        }`}
                        aria-label={isPlaying ? "Pause" : "Play"}
                      >
                        {isPlaying && audioLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isPlaying ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5 ml-px" />
                        )}
                      </button>
                    )}
                    {playMode === "surah" && isCurrentAudio && !isPaused && (
                      <Volume2 className="w-3.5 h-3.5 text-primary animate-pulse" />
                    )}
                  </div>
                </div>

                {/* Arabic */}
                {(displayMode === "both" || displayMode === "arabic") && (
                  <p
                    dir="rtl"
                    className={`text-arabic text-right transition-colors ${
                      isHighlighted ? "text-primary" : "text-foreground"
                    }`}
                  >
                    {ayah.text}
                    <span className="ayah-marker mx-1" aria-hidden="true">
                      {ayah.numberInSurah}
                    </span>
                  </p>
                )}

                {/* Translation — editorial serif, markdown-aware */}
                {(displayMode === "both" || displayMode === "english") && (
                  <VerseMarkdown
                    content={ayah.translation}
                    className={`mt-4 transition-colors ${isHighlighted ? "text-foreground" : ""}`}
                  />
                )}

                {/* Subtle ornamental divider between verses */}
                {i < verses.length - 1 && (
                  <div className="verse-ornament mt-6" aria-hidden="true">
                    <span>۩</span>
                  </div>
                )}
              </motion.article>
            );
          })}
        </div>
      </div>

      {playingAyah !== null && (
        <div
          data-testid="audio-mini-player"
          className="shrink-0 border-t border-border bg-card/95 backdrop-blur-sm px-3 py-2"
        >
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Volume2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">
                  {surahInfo?.englishName ?? "Quran recitation"}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  Ayah {currentPlayingVerse?.numberInSurah ?? playingAyah}
                  {isPaused ? " · Paused" : isPlayingSurah ? " · Full Surah" : ""}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={previousAyah}
                aria-label="Previous ayah"
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={togglePlayback}
                aria-label={isPaused ? "Resume recitation" : "Pause recitation"}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95"
              >
                {audioLoading && !isPaused ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPaused ? (
                  <Play className="ml-0.5 h-4 w-4" />
                ) : (
                  <Pause className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={nextAyah}
                disabled={!canGoNext}
                aria-label="Next ayah"
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <select
                aria-label="Playback speed"
                value={playbackRate}
                onChange={(event) => setPlaybackRate(Number(event.target.value))}
                className="ml-1 h-8 rounded-md border border-border bg-background px-1.5 text-[11px] text-foreground outline-none focus:ring-1 focus:ring-ring"
              >
                {playbackSpeeds.map((speed) => (
                  <option key={speed} value={speed}>{speed}x</option>
                ))}
              </select>
              <button
                type="button"
                onClick={stop}
                aria-label="Stop recitation"
                className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VerseDisplay;
