import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RECITER_ID, getReciterAudioUrl, getSupportedReciterId, QURAN_RECITERS } from "@/hooks/useAudioPlayer";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";

class MockAudio {
  static instances: MockAudio[] = [];
  src = "";
  preload = "";
  readyState = 4;
  oncanplaythrough: (() => void) | null = null;
  onplaying: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  load = vi.fn();

  constructor() {
    MockAudio.instances.push(this);
  }

  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  MockAudio.instances = [];
});

describe("Quran reciter audio sources", () => {
  it.each(QURAN_RECITERS)("uses the correct stream for $label", (reciter) => {
    expect(getReciterAudioUrl(reciter.id, 7)).toBe(
      `https://cdn.islamic.network/quran/audio/${reciter.bitrate}/${reciter.id}/7.mp3`,
    );
  });

  it("falls back to Al-Afasy for an unknown saved reciter", () => {
    expect(getSupportedReciterId("unknown-reciter")).toBe(DEFAULT_RECITER_ID);
    expect(getReciterAudioUrl("unknown-reciter", 1)).toBe(
      "https://cdn.islamic.network/quran/audio/128/ar.alafasy/1.mp3",
    );
  });

  it("preloads the next ayah and starts it without reloading at the verse boundary", () => {
    vi.stubGlobal("Audio", MockAudio as unknown as typeof Audio);
    const { result } = renderHook(() => useAudioPlayer());

    act(() => {
      result.current.setPlayMode("surah");
      result.current.playSurah(10, 12);
    });

    const [first, second] = MockAudio.instances;
    expect(second.src).toBe(getReciterAudioUrl(DEFAULT_RECITER_ID, 11));
    expect(second.load).toHaveBeenCalledTimes(1);

    act(() => first.onended?.());

    expect(result.current.playingAyah).toBe(11);
    expect(second.play).toHaveBeenCalledTimes(1);
    expect(second.src).toBe(getReciterAudioUrl(DEFAULT_RECITER_ID, 11));
    expect(second.load).toHaveBeenCalledTimes(1);
    expect(first.src).toBe(getReciterAudioUrl(DEFAULT_RECITER_ID, 12));
  });
});