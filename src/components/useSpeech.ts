"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { speechChunks } from "@/lib/tts-text";
import type { TutorMode } from "@/lib/tutor-persona";
import { speakReply, ttsAvailable } from "@/app/tts-actions";

/**
 * Đọc câu trả lời của Ngưu AI:
 * 1) Ưu tiên giọng Google Cloud TTS trên máy chủ (tts-actions.ts): máy nào cũng nghe được, Bố Đời giọng nam trầm, Nghiêm túc giọng nữ.
 * 2) Máy chủ chưa có khóa hoặc lỗi thì dùng giọng có sẵn của trình duyệt (Web Speech API), nếu máy có giọng tiếng Việt.
 * Âm thanh đã đọc được nhớ theo nội dung để nghe lại không phải gọi máy chủ.
 */
let serverTts: boolean | null = null, checking: Promise<boolean> | null = null;
const audioCache = new Map<string, string>();

export function useSpeech() {
  const [server, setServer] = useState<boolean>(serverTts ?? false);
  const [browser, setBrowser] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const voices = useRef<{ vi?: SpeechSynthesisVoice; zh?: SpeechSynthesisVoice }>({});
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0);

  useEffect(() => {
    if (serverTts === null) { checking ??= ttsAvailable().catch(() => false); checking.then((ok) => { serverTts = ok; setServer(ok); }); }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const pick = () => {
      const all = window.speechSynthesis.getVoices();
      const best = (lang: string) => {
        const list = all.filter((v) => v.lang.toLowerCase().startsWith(lang));
        return list.find((v) => /google|natural|online/i.test(v.name)) ?? list[0];
      };
      voices.current = { vi: best("vi"), zh: best("zh") };
      setBrowser(!!voices.current.vi);
    };
    pick();
    window.speechSynthesis.addEventListener("voiceschanged", pick);
    return () => { window.speechSynthesis.removeEventListener("voiceschanged", pick); window.speechSynthesis.cancel(); audio.current?.pause(); };
  }, []);

  const stop = useCallback(() => {
    run.current++;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    audio.current?.pause();
    setSpeakingId(null); setLoadingId(null);
  }, []);

  // thẻ nổi đóng lại thì phát sự kiện "nguu-stop" (TutorDock) để dừng mọi giọng đọc
  useEffect(() => { window.addEventListener("nguu-stop", stop); return () => window.removeEventListener("nguu-stop", stop); }, [stop]);

  const speakBrowser = useCallback((id: number, text: string, mode: TutorMode, my: number) => {
    if (!("speechSynthesis" in window) || !voices.current.vi) { setSpeakingId(null); return; }
    const synth = window.speechSynthesis;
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

  const speak = useCallback(async (id: number, text: string, mode: TutorMode) => {
    stop();
    const my = run.current;
    if (!serverTts) { speakBrowser(id, text, mode, my); return; }
    const key = `${mode}|${text}`;
    let src = audioCache.get(key);
    if (!src) {
      setLoadingId(id);
      const r = await speakReply(text, mode).catch(() => ({ error: "x" }) as { audio?: string; error?: string });
      if (run.current !== my) return;
      setLoadingId(null);
      if (!r.audio) { speakBrowser(id, text, mode, my); return; }
      src = `data:audio/mpeg;base64,${r.audio}`;
      audioCache.set(key, src);
    }
    const a = audio.current ?? (audio.current = new Audio());
    a.src = src;
    a.onended = () => { if (run.current === my) setSpeakingId(null); };
    setSpeakingId(id);
    a.play().catch(() => { if (run.current === my) setSpeakingId(null); });
  }, [stop, speakBrowser]);

  return { supported: server || browser, speakingId, loadingId, speak, stop };
}
