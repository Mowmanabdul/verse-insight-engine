import { useState, useRef, useCallback, useEffect } from "react";

const AUDIO_CDN_BASE = "https://cdn.islamic.network/quran/audio";

export const QURAN_RECITERS = [
  { id: "ar.alafasy", label: "Mishary Rashid Alafasy", bitrate: 128 },
  { id: "ar.husary", label: "Mahmoud Khalil Al-Husary", bitrate: 128 },
  { id: "ar.abdulbasitmurattal", label: "Abdul Basit Abdul Samad (Murattal)", bitrate: 192 },
  { id: "ar.shaatree", label: "Abu Bakr Ash-Shaatree", bitrate: 128 },
  { id: "ar.mahermuaiqly", label: "Maher Al-Muaiqly", bitrate: 128 },
  { id: "ar.minshawi", label: "Muhammad Siddiq al-Minshawi", bitrate: 128 },
] as const;

export type ReciterId = (typeof QURAN_RECITERS)[number]["id"];
export const DEFAULT_RECITER_ID: ReciterId = "ar.alafasy";

export function getSupportedReciterId(reciterId?: string | null): ReciterId {
  return QURAN_RECITERS.find((reciter) => reciter.id === reciterId)?.id ?? DEFAULT_RECITER_ID;
}

export function getReciterAudioUrl(reciterId: string | null | undefined, ayahNumber: number): string {
  const selected = QURAN_RECITERS.find((reciter) => reciter.id === reciterId) ?? QURAN_RECITERS[0];
  return `${AUDIO_CDN_BASE}/${selected.bitrate}/${selected.id}/${ayahNumber}.mp3`;
}

export type PlayMode = "ayah" | "surah";

// Start the standby stream near the reciter's natural phrase ending, before MP3 tail padding.
const EARLY_HANDOFF_SECONDS = 0.22;

interface SurahRange {
  firstGlobal: number; // global ayah number of first ayah in surah
  lastGlobal: number;  // global ayah number of last ayah in surah
}

export function useAudioPlayer(reciterId: string = DEFAULT_RECITER_ID) {
  const audioPoolRef = useRef<[HTMLAudioElement, HTMLAudioElement] | null>(null);
  const audioAyahRef = useRef(new WeakMap<HTMLAudioElement, number>());
  const activeAudioIndexRef = useRef(0);
  const currentAyahRef = useRef<number | null>(null);
  const playAyahRef = useRef<(globalAyahNumber: number, isAdvance?: boolean) => void>(() => {});
  const isPlayingSurahRef = useRef(false);
  const isPausedRef = useRef(false);
  const playbackRateRef = useRef(1);
  const advanceTimerRef = useRef<number | null>(null);
  const playbackSessionRef = useRef(0);
  const prefetchedAudioBlobsRef = useRef(new Map<string, Blob>());
  const pendingPrefetchesRef = useRef(new Set<string>());
  const objectUrlsByAudioRef = useRef(new WeakMap<HTMLAudioElement, string>());
  const [playingAyah, setPlayingAyah] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>("ayah");
  const playModeRef = useRef<PlayMode>("ayah");
  const [isPlayingSurah, setIsPlayingSurah] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState(1);

  const surahRangeRef = useRef<SurahRange | null>(null);

  const updatePlayMode = useCallback((mode: PlayMode) => {
    playModeRef.current = mode;
    setPlayMode(mode);
  }, []);

  const getAudioPool = useCallback((): [HTMLAudioElement, HTMLAudioElement] => {
    if (!audioPoolRef.current) {
      const first = new Audio();
      const second = new Audio();
      first.preload = "auto";
      second.preload = "auto";
      audioPoolRef.current = [first, second];
    }
    return audioPoolRef.current;
  }, []);

  const clearAudioElement = useCallback((audio: HTMLAudioElement) => {
    audio.pause();
    audio.oncanplaythrough = null;
    audio.onplaying = null;
    audio.onended = null;
    audio.onerror = null;
    audio.ontimeupdate = null;
    audio.removeAttribute("src");
    const objectUrl = objectUrlsByAudioRef.current.get(audio);
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrlsByAudioRef.current.delete(audio);
    }
    audioAyahRef.current.delete(audio);
  }, []);

  const setAudioSource = useCallback((audio: HTMLAudioElement, globalAyahNumber: number) => {
    const cacheKey = `${reciterId}:${globalAyahNumber}`;
    const cachedBlob = prefetchedAudioBlobsRef.current.get(cacheKey);
    if (cachedBlob) {
      try {
        const objectUrl = URL.createObjectURL(cachedBlob);
        objectUrlsByAudioRef.current.set(audio, objectUrl);
        prefetchedAudioBlobsRef.current.delete(cacheKey);
        audio.src = objectUrl;
        return;
      } catch {
        // Keep normal CDN playback as a fallback if local blob URLs are unavailable.
      }
    }
    audio.src = getReciterAudioUrl(reciterId, globalAyahNumber);
  }, [reciterId]);

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearInterval(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const setSurahPlaying = useCallback((value: boolean) => {
    isPlayingSurahRef.current = value;
    setIsPlayingSurah(value);
  }, []);

  const setPaused = useCallback((value: boolean) => {
    isPausedRef.current = value;
    setIsPaused(value);
  }, []);

  // Warm one additional verse beyond the standby audio element. The two audio
  // elements still handle playback; this small bounded cache helps short verses
  // whose next stream has less time to download.
  const prefetchBeyondStandby = useCallback((globalAyahNumber: number) => {
    const range = surahRangeRef.current;
    if (!isPlayingSurahRef.current || !range) return;

    const nextBeyondStandby = globalAyahNumber + 2;
    if (nextBeyondStandby > range.lastGlobal) return;

    const pool = getAudioPool();
    if (pool.some((audio) => audioAyahRef.current.get(audio) === nextBeyondStandby)) return;

    const cacheKey = `${reciterId}:${nextBeyondStandby}`;
    if (prefetchedAudioBlobsRef.current.has(cacheKey) || pendingPrefetchesRef.current.has(cacheKey)) return;

    const session = playbackSessionRef.current;
    pendingPrefetchesRef.current.add(cacheKey);
    void fetch(getReciterAudioUrl(reciterId, nextBeyondStandby), { mode: "cors", cache: "force-cache" })
      .then((response) => response.ok ? response.blob() : null)
      .then((blob) => {
        if (!blob || session !== playbackSessionRef.current || !isPlayingSurahRef.current) return;

        const currentAyah = currentAyahRef.current ?? globalAyahNumber;
        const reciterPrefix = `${reciterId}:`;
        for (const key of prefetchedAudioBlobsRef.current.keys()) {
          const cachedAyah = Number(key.slice(reciterPrefix.length));
          if (!key.startsWith(reciterPrefix) || cachedAyah <= currentAyah || cachedAyah > currentAyah + 3) {
            prefetchedAudioBlobsRef.current.delete(key);
          }
        }
        prefetchedAudioBlobsRef.current.set(cacheKey, blob);

        // If the standby element is already requesting this verse and still
        // lacks future data, switch it to the completed in-memory download.
        const standby = pool[1 - activeAudioIndexRef.current];
        if (
          audioAyahRef.current.get(standby) === nextBeyondStandby &&
          standby.readyState < HTMLMediaElement.HAVE_FUTURE_DATA &&
          !objectUrlsByAudioRef.current.has(standby)
        ) {
          standby.pause();
          standby.removeAttribute("src");
          setAudioSource(standby, nextBeyondStandby);
          standby.load();
        }
      })
      .catch(() => {
        // Native audio streaming remains available when this optional warm-up fails.
      })
      .finally(() => pendingPrefetchesRef.current.delete(cacheKey));
  }, [getAudioPool, reciterId, setAudioSource]);

  const maybeAdvanceAtBoundary = useCallback((audio: HTMLAudioElement, globalAyahNumber: number) => {
    const pool = audioPoolRef.current;
    if (
      !pool ||
      audio !== pool[activeAudioIndexRef.current] ||
      currentAyahRef.current !== globalAyahNumber ||
      !isPlayingSurahRef.current
    ) return;

    const range = surahRangeRef.current;
    if (!range || globalAyahNumber >= range.lastGlobal || !Number.isFinite(audio.duration)) return;

    const nextAyah = globalAyahNumber + 1;
    const standby = pool[1 - activeAudioIndexRef.current];
    if (
      audioAyahRef.current.get(standby) !== nextAyah ||
      standby.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
      audio.duration - audio.currentTime > EARLY_HANDOFF_SECONDS
    ) return;

    playAyahRef.current(nextAyah, true);
  }, []);

  const configureAudio = useCallback((audio: HTMLAudioElement, globalAyahNumber: number) => {
    audioAyahRef.current.set(audio, globalAyahNumber);
    audio.oncanplaythrough = () => {
      if (currentAyahRef.current === globalAyahNumber && audio === audioPoolRef.current?.[activeAudioIndexRef.current]) {
        setIsLoading(false);
      }
    };
    audio.onplaying = () => {
      if (currentAyahRef.current === globalAyahNumber && audio === audioPoolRef.current?.[activeAudioIndexRef.current]) {
        setIsLoading(false);
        setPaused(false);
        clearAdvanceTimer();
        advanceTimerRef.current = window.setInterval(
          () => maybeAdvanceAtBoundary(audio, globalAyahNumber),
          30,
        );
      }
    };
    audio.onerror = () => {
      if (audio !== audioPoolRef.current?.[activeAudioIndexRef.current] || currentAyahRef.current !== globalAyahNumber) return;
      clearAdvanceTimer();
      currentAyahRef.current = null;
      setPlayingAyah(null);
      setIsLoading(false);
      setPaused(false);
      setSurahPlaying(false);
      playbackSessionRef.current += 1;
      prefetchedAudioBlobsRef.current.clear();
    };
    audio.onended = () => {
      if (audio !== audioPoolRef.current?.[activeAudioIndexRef.current] || currentAyahRef.current !== globalAyahNumber) return;

      const range = surahRangeRef.current;
      if (isPlayingSurahRef.current && range && globalAyahNumber < range.lastGlobal) {
        playAyahRef.current(globalAyahNumber + 1, true);
      } else {
        clearAdvanceTimer();
        currentAyahRef.current = null;
        setPlayingAyah(null);
        setIsLoading(false);
        setPaused(false);
        setSurahPlaying(false);
        playbackSessionRef.current += 1;
        prefetchedAudioBlobsRef.current.clear();
      }
    };
    audio.ontimeupdate = () => maybeAdvanceAtBoundary(audio, globalAyahNumber);
  }, [clearAdvanceTimer, maybeAdvanceAtBoundary, setPaused, setSurahPlaying]);

  const preloadNextAyah = useCallback((globalAyahNumber: number) => {
    const range = surahRangeRef.current;
    if (playModeRef.current !== "surah" || !range || globalAyahNumber >= range.lastGlobal) return;

    const pool = getAudioPool();
    const standbyIndex = 1 - activeAudioIndexRef.current;
    const standby = pool[standbyIndex];
    const nextAyah = globalAyahNumber + 1;
    if (audioAyahRef.current.get(standby) === nextAyah) return;

    clearAudioElement(standby);

    configureAudio(standby, nextAyah);
    standby.playbackRate = playbackRateRef.current;
    setAudioSource(standby, nextAyah);
    standby.load();
  }, [clearAudioElement, configureAudio, getAudioPool, setAudioSource]);

  const playAyah = useCallback((globalAyahNumber: number, isAdvance = false) => {
    const pool = getAudioPool();
    let activeIndex = activeAudioIndexRef.current;
    const previousAudio = pool[activeIndex];
    clearAdvanceTimer();

    if (!isAdvance) {
      playbackSessionRef.current += 1;
      prefetchedAudioBlobsRef.current.clear();
      pool.forEach((audio) => {
        clearAudioElement(audio);
      });
      activeIndex = 0;
      activeAudioIndexRef.current = activeIndex;
    } else {
      const preloadedIndex = 1 - activeIndex;
      if (audioAyahRef.current.get(pool[preloadedIndex]) === globalAyahNumber) {
        activeIndex = preloadedIndex;
        activeAudioIndexRef.current = activeIndex;
      }
    }

    const audio = pool[activeIndex];
    const alreadyPreloaded = audioAyahRef.current.get(audio) === globalAyahNumber;
    if (!alreadyPreloaded) {
      clearAudioElement(audio);
      configureAudio(audio, globalAyahNumber);
      audio.playbackRate = playbackRateRef.current;
      setAudioSource(audio, globalAyahNumber);
      audio.load();
    } else {
      configureAudio(audio, globalAyahNumber);
    }

    currentAyahRef.current = globalAyahNumber;
    setIsLoading(audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
    setPaused(false);
    setPlayingAyah(globalAyahNumber);

    void audio.play().then(() => {
      if (
        isAdvance &&
        previousAudio !== audio &&
        currentAyahRef.current === globalAyahNumber &&
        audio === pool[activeAudioIndexRef.current]
      ) previousAudio.pause();
    }).catch(() => {
      if (currentAyahRef.current !== globalAyahNumber || audio !== pool[activeAudioIndexRef.current]) return;
      currentAyahRef.current = null;
      setPlayingAyah(null);
      setIsLoading(false);
      setPaused(false);
      setSurahPlaying(false);
    });

    preloadNextAyah(globalAyahNumber);
    prefetchBeyondStandby(globalAyahNumber);
  }, [clearAdvanceTimer, clearAudioElement, configureAudio, getAudioPool, prefetchBeyondStandby, preloadNextAyah, setAudioSource, setPaused, setSurahPlaying]);
  playAyahRef.current = playAyah;

  const stop = useCallback(() => {
    clearAdvanceTimer();
    playbackSessionRef.current += 1;
    prefetchedAudioBlobsRef.current.clear();
    const pool = audioPoolRef.current;
    pool?.forEach(clearAudioElement);
    currentAyahRef.current = null;
    activeAudioIndexRef.current = 0;
    setPlayingAyah(null);
    setIsLoading(false);
    setPaused(false);
    setSurahPlaying(false);
  }, [clearAdvanceTimer, clearAudioElement, setPaused, setSurahPlaying]);

  const pause = useCallback(() => {
    if (currentAyahRef.current === null) return;
    audioPoolRef.current?.[activeAudioIndexRef.current].pause();
    clearAdvanceTimer();
    setIsLoading(false);
    setPaused(true);
  }, [clearAdvanceTimer, setPaused]);

  const resume = useCallback(() => {
    const globalAyahNumber = currentAyahRef.current;
    const audio = audioPoolRef.current?.[activeAudioIndexRef.current];
    if (globalAyahNumber === null || !audio) return;

    setPaused(false);
    setIsLoading(audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
    void audio.play().catch(() => {
      if (currentAyahRef.current !== globalAyahNumber || audio !== audioPoolRef.current?.[activeAudioIndexRef.current]) return;
      currentAyahRef.current = null;
      setPlayingAyah(null);
      setIsLoading(false);
      setPaused(false);
      setSurahPlaying(false);
      playbackSessionRef.current += 1;
      prefetchedAudioBlobsRef.current.clear();
    });
  }, [setPaused, setSurahPlaying]);

  const togglePlayback = useCallback(() => {
    if (currentAyahRef.current === null) return;
    if (isPausedRef.current) resume();
    else pause();
  }, [pause, resume]);

  const setPlaybackRate = useCallback((rate: number) => {
    if (!Number.isFinite(rate) || rate < 0.5 || rate > 2) return;
    playbackRateRef.current = rate;
    setPlaybackRateState(rate);
    audioPoolRef.current?.forEach((audio) => { audio.playbackRate = rate; });
  }, []);

  const nextAyah = useCallback(() => {
    const current = currentAyahRef.current;
    const range = surahRangeRef.current;
    if (current === null || !range || current >= range.lastGlobal) return;
    playAyahRef.current(current + 1, true);
  }, []);

  const previousAyah = useCallback(() => {
    const current = currentAyahRef.current;
    const range = surahRangeRef.current;
    if (current === null || !range) return;
    const audio = audioPoolRef.current?.[activeAudioIndexRef.current];
    if (audio && audio.currentTime > 3) {
      playAyahRef.current(current, true);
      return;
    }
    playAyahRef.current(Math.max(range.firstGlobal, current - 1), true);
  }, []);

  const play = useCallback((globalAyahNumber: number) => {
    if (playingAyah === globalAyahNumber) {
      togglePlayback();
      return;
    }
    setSurahPlaying(false);
    playAyah(globalAyahNumber);
  }, [playAyah, playingAyah, setSurahPlaying, togglePlayback]);

  const playSurah = useCallback((firstGlobal: number, lastGlobal: number) => {
    if (isPlayingSurah) {
      stop();
      return;
    }
    surahRangeRef.current = { firstGlobal, lastGlobal };
    setSurahPlaying(true);
    playAyah(firstGlobal);
  }, [isPlayingSurah, playAyah, setSurahPlaying, stop]);

  // Update surah range when verses change
  const setSurahRange = useCallback((firstGlobal: number, lastGlobal: number) => {
    surahRangeRef.current = { firstGlobal, lastGlobal };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearAdvanceTimer();
      playbackSessionRef.current += 1;
      prefetchedAudioBlobsRef.current.clear();
      audioPoolRef.current?.forEach(clearAudioElement);
    };
  }, [clearAdvanceTimer, clearAudioElement]);

  const canGoNext = playingAyah !== null && (
    !surahRangeRef.current || playingAyah < surahRangeRef.current.lastGlobal
  );

  return {
    playingAyah,
    isLoading,
    isPaused,
    playMode,
    setPlayMode: updatePlayMode,
    isPlayingSurah,
    playbackRate,
    canGoNext,
    play,
    playSurah,
    stop,
    pause,
    resume,
    togglePlayback,
    setPlaybackRate,
    nextAyah,
    previousAyah,
    setSurahRange,
  };
}
