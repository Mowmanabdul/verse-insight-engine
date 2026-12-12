import { describe, expect, it } from "vitest";
import { DEFAULT_RECITER_ID, getReciterAudioUrl, getSupportedReciterId, QURAN_RECITERS } from "@/hooks/useAudioPlayer";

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
});