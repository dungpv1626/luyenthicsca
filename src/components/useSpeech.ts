"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { speechChunks, stripAudioTags, ttsPlan } from "@/lib/tts-text";
import type { TutorMode } from "@/lib/tutor-persona";
import { ttsAvailable } from "@/app/tts-actions";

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
  /** Đoạn đang đọc (phụ đề cho bong bóng chat ở chế độ Gọi Ngưu AI). */
  const [caption, setCaption] = useState("");
  /** Tốc độ phát (nhớ theo trình duyệt); mặc định 1.25 cho nhanh, Gemini tạo giọng ở tốc độ thường. */
  const [rate, setRateState] = useState(1.25);
  const rateRef = useRef(1.25);
  useEffect(() => { try { const r = Number(localStorage.getItem("nguu-rate")); if (r >= 0.75 && r <= 2) { setRateState(r); rateRef.current = r; } } catch {} }, []);
  const setRate = useCallback((r: number) => { setRateState(r); rateRef.current = r; if (audio.current) audio.current.playbackRate = r; try { localStorage.setItem("nguu-rate", String(r)); } catch {} }, []);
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
    setSpeakingId(null); setLoadingId(null); setCaption("");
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
      u.rate = (mode === "roast" ? 1.12 : 1.02) * rateRef.current;
      u.onstart = () => { if (run.current === my) setCaption(c.text); };
      u.pitch = mode === "roast" ? 0.75 : 1;
      if (i === chunks.length - 1) u.onend = () => { if (run.current === my) { setSpeakingId(null); setCaption(""); } };
      u.onerror = () => { if (run.current === my) setSpeakingId(null); };
      synth.speak(u);
    });
  }, []);

  /** Lấy âm thanh một đoạn từ máy chủ qua /api/tts (có nhớ); trả kèm giọng máy chủ đã dùng để chốt cho các đoạn sau. */
  const fetchChunk = (chunk: string, mode: TutorMode, engine: "auto" | "gemini" | "neural2"): Promise<{ src: string; engine: "gemini" | "neural2" } | null> => {
    const key = `${mode}|${engine}|${chunk}`;
    const hit = audioCache.get(key);
    if (hit) return Promise.resolve({ src: hit, engine: engine === "neural2" ? "neural2" : "gemini" });
    return fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: chunk, mode, engine }), signal: AbortSignal.timeout(90_000) })
      .then(async (res) => {
        if (!res.ok) return null;
        const used = res.headers.get("x-tts-engine") === "neural2" ? "neural2" : "gemini";
        const src = URL.createObjectURL(await res.blob());
        audioCache.set(key, src);
        return { src, engine: used } as const;
      }).catch(() => null);
  };

  const speak = useCallback(async (id: number, text: string, mode: TutorMode) => {
    stop();
    const my = run.current;
    if (!serverTts) { speakBrowser(id, text, mode, my); return; }
    // chia đoạn: đoạn đầu ngắn để có tiếng sớm, đoạn thứ hai vừa phải để kịp tạo trong lúc đọc đoạn đầu
    const chunks = ttsPlan(text);
    if (!chunks.length) return;
    setLoadingId(id);
    // đoạn đầu chọn giọng (Gemini, lỗi thì Neural2); các đoạn sau dùng ĐÚNG giọng đó và tạo GỐI ĐẦU: chỉ tạo trước
    // đoạn kế tiếp trong lúc đang đọc (gửi dồn cùng lúc thì vượt hạn mức 429 của Google và từng đoạn chậm hơn)
    let engine: "auto" | "gemini" | "neural2" = "auto";
    const jobs: (Promise<{ src: string; engine: "gemini" | "neural2" } | null> | undefined)[] = [];
    const get = (i: number) => {
      if (i >= chunks.length) return undefined;
      jobs[i] ??= (async () => {
        let r = await fetchChunk(chunks[i], mode, engine);
        if (!r && i > 0) r = await fetchChunk(chunks[i], mode, engine); // lỗi giữa chừng: thử lại một lần, không dừng
        return r;
      })();
      return jobs[i];
    };
    get(0);
    const a = audio.current ?? (audio.current = new Audio());
    let played = 0;
    for (let i = 0; i < chunks.length; i++) {
      const got = await get(i);
      if (got && i === 0) engine = got.engine;
      get(i + 1); // tạo trước đoạn kế tiếp trong lúc đọc đoạn này
      const src = got?.src ?? null;
      if (run.current !== my) return;
      if (!src) { if (!played) { setLoadingId(null); speakBrowser(id, text, mode, my); } break; }
      if (!played) { setLoadingId(null); setSpeakingId(id); }
      setCaption(stripAudioTags(chunks[played]).trim());
      played++;
      a.src = src;
      a.playbackRate = rateRef.current;
      const ok = await new Promise<boolean>((resolve) => {
        a.onended = () => resolve(true);
        a.onerror = () => resolve(false);
        a.play().catch(() => resolve(false));
      });
      if (!ok || run.current !== my) break;
    }
    if (run.current === my) { setLoadingId(null); setSpeakingId(null); setCaption(""); }
  }, [stop, speakBrowser]);

  return { supported: server || browser, speakingId, loadingId, speak, stop, caption, rate, setRate };
}
