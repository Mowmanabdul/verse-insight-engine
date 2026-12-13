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
  const [playingAyah, setPlayingAyah] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>("ayah");
  const [isPlayingSurah, setIsPlayingSurah] = useState(false);

  // Store surah range for continuous playback
  const surahRangeRef = useRef<SurahRange | null>(null);
  const playModeRef = useRef<PlayMode>("ayah");
  playModeRef.current = playMode;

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
      }
    };
    audio.onerror = () => {
      if (audio !== audioPoolRef.current?.[activeAudioIndexRef.current] || currentAyahRef.current !== globalAyahNumber) return;
      currentAyahRef.current = null;
      setPlayingAyah(null);
      setIsLoading(false);
      setIsPlayingSurah(false);
    };
    audio.onended = () => {
      if (audio !== audioPoolRef.current?.[activeAudioIndexRef.current] || currentAyahRef.current !== globalAyahNumber) return;

      const range = surahRangeRef.current;
      if (playModeRef.current === "surah" && range && globalAyahNumber < range.lastGlobal) {
        playAyahRef.current(globalAyahNumber + 1, true);
      } else {
        currentAyahRef.current = null;
        setPlayingAyah(null);
        setIsLoading(false);
        setIsPlayingSurah(false);
      }
    };
  }, []);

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
    standby.removeAttribute("src");
    audioAyahRef.current.delete(standby);

    configureAudio(standby, nextAyah);
    standby.src = getReciterAudioUrl(reciterId, nextAyah);
    standby.load();
  }, [configureAudio, getAudioPool, reciterId]);

  const playAyah = useCallback((globalAyahNumber: number, isAdvance = false) => {
    const pool = getAudioPool();
    let activeIndex = activeAudioIndexRef.current;

    if (!isAdvance) {
      pool.forEach((audio) => {
        audio.pause();
        audio.oncanplaythrough = null;
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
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
      audio.removeAttribute("src");
      configureAudio(audio, globalAyahNumber);
      audio.src = getReciterAudioUrl(reciterId, globalAyahNumber);
      audio.load();
    } else {
      configureAudio(audio, globalAyahNumber);
    }

    currentAyahRef.current = globalAyahNumber;
    setIsLoading(audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
    setPlayingAyah(globalAyahNumber);

    audio.play().catch(() => {
      if (currentAyahRef.current !== globalAyahNumber || audio !== pool[activeAudioIndexRef.current]) return;
      currentAyahRef.current = null;
      setPlayingAyah(null);
      setIsLoading(false);
      setIsPlayingSurah(false);
    });

    preloadNextAyah(globalAyahNumber);
  }, [configureAudio, getAudioPool, preloadNextAyah, reciterId]);
  playAyahRef.current = playAyah;

  const stop = useCallback(() => {
    const pool = audioPoolRef.current;
    pool?.forEach((audio) => {
      audio.pause();
      audio.oncanplaythrough = null;
      audio.onplaying = null;
      audio.onended = null;
      audio.onerror = null;
      audio.removeAttribute("src");
      audioAyahRef.current.delete(audio);
    });
    currentAyahRef.current = null;
    activeAudioIndexRef.current = 0;
    setPlayingAyah(null);
    setIsLoading(false);
    setIsPlayingSurah(false);
  }, []);

  const play = useCallback((globalAyahNumber: number) => {
    // If same ayah, toggle off
    if (playingAyah === globalAyahNumber) {
      stop();
      return;
    }
    playAyah(globalAyahNumber);
  }, [playingAyah, stop, playAyah]);

  const playSurah = useCallback((firstGlobal: number, lastGlobal: number) => {
    if (isPlayingSurah) {
      stop();
      return;
    }
    surahRangeRef.current = { firstGlobal, lastGlobal };
    setIsPlayingSurah(true);
    playAyah(firstGlobal);
  }, [isPlayingSurah, stop, playAyah]);

  // Update surah range when verses change
  const setSurahRange = useCallback((firstGlobal: number, lastGlobal: number) => {
    surahRangeRef.current = { firstGlobal, lastGlobal };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      audioPoolRef.current?.forEach((audio) => {
        audio.pause();
        audio.oncanplaythrough = null;
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        audio.removeAttribute("src");
      });
    };
  }, []);

  return {
    playingAyah,
    isLoading,
    playMode,
    setPlayMode,
    isPlayingSurah,
    play,
    playSurah,
    stop,
    setSurahRange,
  };
}
