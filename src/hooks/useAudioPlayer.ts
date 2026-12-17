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

const EARLY_HANDOFF_SECONDS = 0.1;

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

    standby.pause();
    standby.oncanplaythrough = null;
    standby.onplaying = null;
    standby.onended = null;
    standby.onerror = null;
    standby.ontimeupdate = null;
    standby.removeAttribute("src");
    audioAyahRef.current.delete(standby);

    configureAudio(standby, nextAyah);
    standby.playbackRate = playbackRateRef.current;
    standby.src = getReciterAudioUrl(reciterId, nextAyah);
    standby.load();
  }, [configureAudio, getAudioPool, reciterId]);

  const playAyah = useCallback((globalAyahNumber: number, isAdvance = false) => {
    const pool = getAudioPool();
    let activeIndex = activeAudioIndexRef.current;
    const previousAudio = pool[activeIndex];
    clearAdvanceTimer();

    if (!isAdvance) {
      pool.forEach((audio) => {
        audio.pause();
        audio.oncanplaythrough = null;
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        audio.ontimeupdate = null;
        audio.removeAttribute("src");
        audioAyahRef.current.delete(audio);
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
      audio.pause();
      audio.oncanplaythrough = null;
      audio.onplaying = null;
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.removeAttribute("src");
      configureAudio(audio, globalAyahNumber);
      audio.playbackRate = playbackRateRef.current;
      audio.src = getReciterAudioUrl(reciterId, globalAyahNumber);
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
  }, [clearAdvanceTimer, configureAudio, getAudioPool, preloadNextAyah, reciterId, setPaused, setSurahPlaying]);
  playAyahRef.current = playAyah;

  const stop = useCallback(() => {
    clearAdvanceTimer();
    const pool = audioPoolRef.current;
    pool?.forEach((audio) => {
      audio.pause();
      audio.oncanplaythrough = null;
      audio.onplaying = null;
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.removeAttribute("src");
      audioAyahRef.current.delete(audio);
    });
    currentAyahRef.current = null;
    activeAudioIndexRef.current = 0;
    setPlayingAyah(null);
    setIsLoading(false);
    setPaused(false);
    setSurahPlaying(false);
  }, [clearAdvanceTimer, setPaused, setSurahPlaying]);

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
      audioPoolRef.current?.forEach((audio) => {
        audio.pause();
        audio.oncanplaythrough = null;
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        audio.ontimeupdate = null;
        audio.removeAttribute("src");
      });
    };
  }, [clearAdvanceTimer]);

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
