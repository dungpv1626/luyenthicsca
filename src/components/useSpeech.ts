"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { nextChunk, speechChunks, speechSentences, stripAudioTags } from "@/lib/tts-text";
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
  /**
   * Giọng: "fast" = Neural2 (tạo ~1 giây/đoạn, đọc liền mạch, mặc định) | "expressive" = Gemini (xéo xắt, diễn cảm nhưng
   * tạo 8–16 giây/đoạn nên có lúc ngập ngừng). Nhớ theo trình duyệt.
   */
  const [voice, setVoiceState] = useState<"fast" | "expressive">("fast");
  const voiceRef = useRef<"fast" | "expressive">("fast");
  useEffect(() => { try { if (localStorage.getItem("nguu-voice") === "expressive") { setVoiceState("expressive"); voiceRef.current = "expressive"; } } catch {} }, []);
  const setVoice = useCallback((v: "fast" | "expressive") => { setVoiceState(v); voiceRef.current = v; try { localStorage.setItem("nguu-voice", v); } catch {} }, []);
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

  const wakeRef = useRef<(() => void) | null>(null); // đánh thức vòng đọc đang chờ chữ (khi dừng)
  const stop = useCallback(() => {
    run.current++;
    wakeRef.current?.(); wakeRef.current = null;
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

  /**
   * Đọc theo dòng chữ đang chảy về: push(toànBộChữ) mỗi khi có thêm, end(chữCuối) khi xong.
   * Chia đoạn TĂNG DẦN (speechSentences + nextChunk): đoạn đã cắt thì cố định; câu đầu tiên được cắt và tạo giọng ngay khi
   * viết xong (có tiếng sớm), các đoạn sau gom vừa đủ; nếu máy đọc xong mà chưa có đoạn kế thì cắt ngay câu đã có (không im lặng).
   * Tạo giọng song song tối đa LIMIT đoạn; đoạn đầu chọn giọng (Gemini, lỗi thì Neural2), các đoạn sau dùng đúng giọng đó.
   */
  const speakLive = useCallback((id: number, mode: TutorMode) => {
    stop();
    const my = run.current;
    const fast = voiceRef.current === "fast";
    const size = fast ? { min: 100, max: 260 } : { min: 180, max: 360 }; // Gemini chậm theo số lần gọi → đoạn dài hơn
    const MAX_TOTAL = 3000;
    const chunks: string[] = [];
    let used = 0, chars = 0, ended = false, capped = false, hungry = false, full = "", srv: boolean | null = serverTts;
    const wake = () => { const w = wakeRef.current; wakeRef.current = null; w?.(); };
    const waitMore = () => new Promise<void>((r) => { wakeRef.current = r; });

    type Got = { src: string; engine: "gemini" | "neural2" } | null;
    const LIMIT = fast ? 4 : 3;
    const jobs: (Promise<Got> | undefined)[] = [];
    const waiting: { i: number; res: (g: Got) => void }[] = [];
    let active = 0;
    const pump = () => {
      while (active < LIMIT && waiting.length && run.current === my) {
        const { i, res } = waiting.shift()!;
        active++;
        const eng = fast ? "neural2" : i === 0 ? "auto" : "gemini";
        (async () => {
          let r = await fetchChunk(chunks[i], mode, eng);
          if (!r && i > 0) r = await fetchChunk(chunks[i], mode, eng); // lỗi giữa chừng: thử lại một lần
          return r;
        })().then(res, () => res(null)).finally(() => { active--; pump(); });
      }
    };
    const schedule = (i: number) => {
      if (jobs[i] || i >= chunks.length || !srv) return;
      jobs[i] = new Promise<Got>((res) => { waiting.push({ i, res }); });
      pump();
    };
    /** Cắt thêm đoạn từ chữ hiện có (đoạn đã cắt không đổi), gửi tạo giọng ngay. */
    const plan = () => {
      if (run.current !== my || capped) return;
      const sents = speechSentences(full, ended, size.max);
      for (;;) {
        const c = nextChunk(sents, used, { first: chunks.length === 0, hungry, done: ended, ...size });
        if (!c) break;
        const text = c.text.slice(0, MAX_TOTAL - chars);
        chunks.push(text); used = c.to; chars += text.length; hungry = false;
        schedule(chunks.length - 1);
        if (chars >= MAX_TOTAL) { capped = true; break; }
      }
      wake();
    };
    const update = (t: string, done: boolean) => {
      if (run.current !== my) return;
      full = t; ended = done;
      plan();
      if (done) wake();
    };
    (async () => {
      // lần đầu mở trang có thể chưa biết máy chủ có giọng đọc không: chờ kiểm tra xong (trước đây câu đầu bị im lặng)
      if (srv === null) {
        checking ??= ttsAvailable().catch(() => false);
        srv = await checking; serverTts = srv; setServer(srv);
        if (run.current !== my) return;
      }
      if (!srv) { while (!ended && run.current === my) await waitMore(); if (run.current === my) speakBrowser(id, full, mode, my); return; }
      setLoadingId(id);
      for (let k = 0; k < chunks.length; k++) schedule(k);
      let engine0: "gemini" | "neural2" | null = null;
      const a = audio.current ?? (audio.current = new Audio());
      let played = 0;
      for (let i = 0; ; i++) {
        // máy đọc rảnh mà chưa có đoạn kế: cắt ngay những câu đã viết xong thay vì chờ gom đủ đoạn
        while (i >= chunks.length && !ended && !capped && run.current === my) { hungry = true; plan(); if (i < chunks.length) break; await waitMore(); }
        hungry = false;
        if (run.current !== my || i >= chunks.length) break;
        schedule(i);
        // chờ đoạn chưa tạo xong quá 0,6 giây: báo "đang lấy giọng" nhưng GIỮ phụ đề câu vừa đọc (không để bong bóng nhảy lùi)
        let waitingShown = false;
        const slow = played ? setTimeout(() => { if (run.current === my) { waitingShown = true; setLoadingId(id); } }, 600) : null;
        let got = await jobs[i];
        if (i === 0 && got) engine0 = got.engine;
        // đoạn đầu ra Neural2 (Gemini lỗi) mà đoạn này là Gemini: tạo lại bằng Neural2 cho cả câu một giọng
        if (i > 0 && got && engine0 === "neural2" && got.engine !== "neural2") got = await fetchChunk(chunks[i], mode, "neural2");
        if (slow) clearTimeout(slow);
        if (waitingShown && run.current === my) setLoadingId(null);
        if (run.current !== my) return;
        if (!got) {
          if (!played) { setLoadingId(null); while (!ended && run.current === my) await waitMore(); if (run.current === my) speakBrowser(id, full, mode, my); break; }
          console.warn("Ngưu AI: bỏ qua đoạn giọng lỗi", i);
          continue; // một đoạn giữa chừng lỗi (sau khi đã thử lại): bỏ qua đoạn đó, đọc tiếp đoạn sau thay vì dừng hẳn
        }
        if (!played) { setLoadingId(null); setSpeakingId(id); }
        setCaption(stripAudioTags(chunks[i]).trim());
        played++;
        a.src = got.src;
        a.playbackRate = rateRef.current;
        const ok = await new Promise<boolean>((resolve) => {
          a.onended = () => resolve(true);
          a.onerror = () => resolve(false);
          a.play().catch(() => resolve(false));
        });
        if (!ok || run.current !== my) break;
      }
      // đọc xong: giữ câu cuối trong bong bóng (dừng / hỏi câu mới mới xóa)
      if (run.current === my) { setLoadingId(null); setSpeakingId(null); }
    })();
    return { push: (t: string) => update(t, false), end: (t: string) => update(t, true) };
  }, [stop, speakBrowser]);

  /** Đọc một câu trả lời đã có đủ chữ. */
  const speak = useCallback((id: number, text: string, mode: TutorMode) => { speakLive(id, mode).end(text); }, [speakLive]);

  return { supported: server || browser, speakingId, loadingId, speak, speakLive, stop, caption, rate, setRate, voice, setVoice };
}
