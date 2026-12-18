import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RECITER_ID, getReciterAudioUrl, getSupportedReciterId, QURAN_RECITERS } from "@/hooks/useAudioPlayer";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";

class MockAudio {
  static instances: MockAudio[] = [];
  src = "";
  preload = "";
  readyState = 4;
  currentTime = 0;
  duration = 0;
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

  it("preloads the next ayah and warms one more ahead for short verses", async () => {
    vi.stubGlobal("Audio", MockAudio as unknown as typeof Audio);
    const fetchMock = vi.fn(() => Promise.resolve({
      ok: true,
      blob: () => Promise.resolve(new Blob(["audio"])),
    }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:prefetched-ayah"),
      revokeObjectURL: vi.fn(),
    });
    const { result } = renderHook(() => useAudioPlayer());

    await act(async () => {
      result.current.setPlayMode("surah");
      result.current.playSurah(10, 12);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const [first, second] = MockAudio.instances;
    expect(second.src).toBe(getReciterAudioUrl(DEFAULT_RECITER_ID, 11));
    expect(second.load).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      getReciterAudioUrl(DEFAULT_RECITER_ID, 12),
      { mode: "cors", cache: "force-cache" },
    );

    act(() => first.onended?.());

    expect(result.current.playingAyah).toBe(11);
    expect(second.play).toHaveBeenCalledTimes(1);
    expect(second.src).toBe(getReciterAudioUrl(DEFAULT_RECITER_ID, 11));
    expect(second.load).toHaveBeenCalledTimes(1);
    expect(first.src).toBe("blob:prefetched-ayah");
    expect(first.load).toHaveBeenCalledTimes(2);
  });

  it("hands off to a ready verse before the current MP3 reaches its end", () => {
    vi.stubGlobal("Audio", MockAudio as unknown as typeof Audio);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false, blob: () => Promise.resolve(new Blob()) })));
    const { result } = renderHook(() => useAudioPlayer());

    act(() => {
      result.current.setPlayMode("surah");
      result.current.playSurah(10, 11);
    });

    const [first, second] = MockAudio.instances;
    first.duration = 4;
    first.currentTime = 3.79;

    act(() => first.ontimeupdate?.());

    expect(result.current.playingAyah).toBe(11);
    expect(second.play).toHaveBeenCalledTimes(1);
  });
});