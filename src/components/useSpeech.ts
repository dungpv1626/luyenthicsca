"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { speechChunks } from "@/lib/tts-text";
import type { TutorMode } from "@/lib/tutor-persona";

/**
 * Đọc câu trả lời của Ngưu AI bằng giọng có sẵn của trình duyệt / hệ điều hành (Web Speech API, miễn phí, không gửi dữ liệu đi đâu).
 * Giọng tiếng Việt: Chrome có "Google Tiếng Việt", Windows có "Microsoft An", iPhone/Mac có "Linh". Đoạn chữ Hán đọc bằng giọng Trung.
 * Bố Đời đọc trầm và nhanh hơn một chút.
 */
export function useSpeech() {
  const [supported, setSupported] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const voices = useRef<{ vi?: SpeechSynthesisVoice; zh?: SpeechSynthesisVoice }>({});
  const run = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const pick = () => {
      const all = window.speechSynthesis.getVoices();
      const best = (lang: string) => {
        const list = all.filter((v) => v.lang.toLowerCase().startsWith(lang));
        return list.find((v) => /google|natural|online/i.test(v.name)) ?? list[0];
      };
      voices.current = { vi: best("vi"), zh: best("zh") };
      setSupported(!!voices.current.vi);
    };
    pick();
    window.speechSynthesis.addEventListener("voiceschanged", pick);
    return () => { window.speechSynthesis.removeEventListener("voiceschanged", pick); window.speechSynthesis.cancel(); };
  }, []);

  const stop = useCallback(() => { run.current++; if ("speechSynthesis" in window) window.speechSynthesis.cancel(); setSpeakingId(null); }, []);

  const speak = useCallback((id: number, text: string, mode: TutorMode) => {
    if (!("speechSynthesis" in window) || !voices.current.vi) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const my = ++run.current;
    const chunks = speechChunks(text);
    if (!chunks.length) return;
    setSpeakingId(id);
    chunks.forEach((c, i) => {
      const u = new SpeechSynthesisUtterance(c.text);
      const v = c.lang === "zh" ? voices.current.zh ?? voices.current.vi : voices.current.vi;
      if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = mode === "roast" ? 1.12 : 1.02;
      u.pitch = mode === "roast" ? 0.75 : 1;
      if (i === chunks.length - 1) u.onend = () => { if (run.current === my) setSpeakingId(null); };
      u.onerror = () => { if (run.current === my) setSpeakingId(null); };
      synth.speak(u);
    });
  }, []);

  return { supported, speakingId, speak, stop };
}
