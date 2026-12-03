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
/** Âm thanh một đoạn: đường dẫn + khoảng lặng ở đầu/cuối (giây) để phát nối liền các đoạn, không ngắt nhịp. */
type Clip = { src: string; engine: "gemini" | "neural2" | "chirp" | "openai"; lead: number; tail: number; dur: number };
const audioCache = new Map<string, Clip>();

/**
 * Đo khoảng lặng ở đầu và cuối đoạn MP3 (Google thêm sẵn ~0,2–0,5 giây mỗi đầu, cộng lại thành chỗ "ngắt" giữa các đoạn).
 * Giữ lại một nhịp nghỉ tự nhiên ngắn. Giải mã bằng OfflineAudioContext (không cần người dùng bấm, không phát ra loa).
 */
let decoder: OfflineAudioContext | null = null;
async function silenceOf(blob: Blob): Promise<{ lead: number; tail: number; dur: number }> {
  try {
    decoder ??= new OfflineAudioContext(1, 1, 24000);
    const buf = await decoder.decodeAudioData(await blob.arrayBuffer());
    const d = buf.getChannelData(0), sr = buf.sampleRate, th = 0.02;
    let a = 0; while (a < d.length && Math.abs(d[a]) < th) a++;
    let b = d.length - 1; while (b > a && Math.abs(d[b]) < th) b--;
    if (a >= b) return { lead: 0, tail: 0, dur: 0 };
    return { lead: Math.max(0, a / sr - 0.03), tail: Math.max(0, (d.length - 1 - b) / sr - 0.12), dur: buf.duration };
  } catch { return { lead: 0, tail: 0, dur: 0 }; }
}

/** Giọng: Nhanh = Neural2 · Tự nhiên = Chirp 3 HD (tự nhiên, nhanh) · Diễn = Gemini-TTS (diễn theo lời dặn, chậm). */
export type Voice = "fast" | "natural" | "expressive";

export function useSpeech() {
  const [server, setServer] = useState<boolean>(serverTts ?? false);
  const [browser, setBrowser] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  /** Đoạn đang đọc (phụ đề cho bong bóng chat ở chế độ Gọi Ngưu AI). */
  const [caption, setCaption] = useState("");
  /** Tốc độ phát (nhớ theo trình duyệt); mặc định 1.25 cho nhanh, Gemini tạo giọng ở tốc độ thường. */
  /**
   * Giọng: "natural" = Chirp 3 HD (mặc định, có cảm xúc mà vẫn nhanh; lỗi thì máy chủ dùng Neural2) | "fast" = Neural2
   * (tạo ~1 giây/đoạn) | "expressive" = Gemini (xéo xắt, diễn cảm nhưng tạo 8–16 giây/đoạn nên có lúc ngập ngừng). Nhớ theo trình duyệt.
   */
  const [voice, setVoiceState] = useState<Voice>("natural");
  const voiceRef = useRef<Voice>("natural");
  useEffect(() => { try { const v = localStorage.getItem("nguu-voice"); if (v === "expressive" || v === "fast") { setVoiceState(v); voiceRef.current = v; } } catch {} }, []);
  const setVoice = useCallback((v: Voice) => { setVoiceState(v); voiceRef.current = v; try { localStorage.setItem("nguu-voice", v); } catch {} }, []);
  const [rate, setRateState] = useState(1.25);
  const rateRef = useRef(1.25);
  useEffect(() => { try { const r = Number(localStorage.getItem("nguu-rate")); if (r >= 0.75 && r <= 2) { setRateState(r); rateRef.current = r; } } catch {} }, []);
  const setRate = useCallback((r: number) => { setRateState(r); rateRef.current = r; audios.current.forEach((a) => { a.playbackRate = r; }); try { localStorage.setItem("nguu-rate", String(r)); } catch {} }, []);
  const voices = useRef<{ vi?: SpeechSynthesisVoice; zh?: SpeechSynthesisVoice }>({});
  const audios = useRef<HTMLAudioElement[]>([]); // hai trình phát luân phiên: đoạn sau nạp sẵn trong lúc đoạn trước đang đọc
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
    return () => { window.speechSynthesis.removeEventListener("voiceschanged", pick); window.speechSynthesis.cancel(); audios.current.forEach((a) => a.pause()); };
  }, []);

  const wakeRef = useRef<(() => void) | null>(null); // đánh thức vòng đọc đang chờ chữ (khi dừng)
  const stop = useCallback(() => {
    run.current++;
    wakeRef.current?.(); wakeRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    audios.current.forEach((a) => a.pause());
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
  const fetchChunk = (chunk: string, mode: TutorMode, engine: "auto" | "acted" | "neural2" | "chirp"): Promise<Clip | null> => {
    const key = `${mode}|${engine}|${chunk}`;
    const hit = audioCache.get(key);
    if (hit) return Promise.resolve(hit);
    return fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: chunk, mode, engine }), signal: AbortSignal.timeout(90_000) })
      .then(async (res) => {
        if (!res.ok) return null;
        const h = res.headers.get("x-tts-engine"), used = h === "neural2" || h === "chirp" || h === "openai" ? h : "gemini";
        const blob = await res.blob();
        const clip: Clip = { src: URL.createObjectURL(blob), engine: used, ...(await silenceOf(blob)) };
        audioCache.set(key, clip);
        return clip;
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
    const v = voiceRef.current, fast = v !== "expressive"; // Nhanh và Tự nhiên đều tạo giọng nhanh
    // Gemini: đoạn đầu chỉ ~1 câu khịa ngắn (tạo nhanh hơn → có tiếng sớm), các đoạn sau dài hơn (ít lần gọi, giọng liền)
    const size = fast ? { min: 100, max: 260 } : { min: 180, max: 360, firstMax: 80 };
    const MAX_TOTAL = 3000;
    const chunks: string[] = [];
    let used = 0, chars = 0, ended = false, capped = false, hungry = false, full = "", srv: boolean | null = serverTts;
    const wake = () => { const w = wakeRef.current; wakeRef.current = null; w?.(); };
    const waitMore = () => new Promise<void>((r) => { wakeRef.current = r; });

    type Got = Clip | null;
    const LIMIT = fast ? 4 : 3;
    const jobs: (Promise<Got> | undefined)[] = [];
    const waiting: { i: number; res: (g: Got) => void }[] = [];
    let active = 0;
    const pump = () => {
      while (active < LIMIT && waiting.length && run.current === my) {
        const { i, res } = waiting.shift()!;
        active++;
        const eng = v === "natural" ? "chirp" : fast ? "neural2" : i === 0 ? "auto" : "acted"; // Diễn: OpenAI nếu máy chủ có khóa, không thì Gemini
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
      let engine0: Clip["engine"] | null = null;
      while (audios.current.length < 2) audios.current.push(new Audio());
      const els = audios.current;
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
        // giọng Diễn (Gemini tạo 8–16 giây/đoạn): chờ thêm đoạn KẾ TIẾP xong rồi mới đọc đoạn này (tối đa 10 giây), để không
        // bị ngắt giữa hai đoạn; các đoạn được tạo song song nên thường chỉ chờ thêm 1–3 giây
        // đoạn đầu rất ngắn (đọc ~1 giây) mà lúc nó xong đoạn 2 thường CHƯA được cắt (chữ còn đang về) → trước đây không chờ
        // và bị ngắt 1–2 giây sau câu đầu. Nay: cắt ngay đoạn 2 từ chữ đã có (hoặc chờ thêm chữ) rồi chờ nó tạo xong.
        if (!fast && i === 0 && got && got.engine !== "neural2") {
          while (chunks.length < 2 && !ended && !capped && run.current === my) { hungry = true; plan(); if (chunks.length >= 2) break; await waitMore(); }
          hungry = false;
          if (run.current !== my) return;
        }
        const nx = jobs[i + 1];
        if (!fast && got && got.engine !== "neural2" && nx) await Promise.race([nx, new Promise((r) => setTimeout(r, 10_000))]);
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
        // phát nối liền: bỏ khoảng lặng đầu đoạn, chuyển sang đoạn sau ngay khi tới khoảng lặng cuối (không chờ hết tệp)
        const el = els[i % 2], clip = got;
        if (el.src !== clip.src) el.src = clip.src;
        el.currentTime = clip.lead;
        el.playbackRate = rateRef.current;
        const ok = await new Promise<boolean>((resolve) => {
          let raf = 0, fin = false;
          const done = (v: boolean) => { if (fin) return; fin = true; cancelAnimationFrame(raf); el.onended = el.onerror = null; resolve(v); };
          const stopAt = clip.dur ? clip.dur - clip.tail : Infinity;
          const tick = () => { if (run.current !== my) return done(false); if (el.currentTime >= stopAt) return done(true); raf = requestAnimationFrame(tick); };
          el.onended = () => done(true);
          el.onerror = () => done(false);
          el.play().then(() => { raf = requestAnimationFrame(tick); }, () => done(false));
          // nạp sẵn đoạn kế vào trình phát còn lại trong lúc đoạn này đang đọc
          jobs[i + 1]?.then((n) => { const o = els[(i + 1) % 2]; if (n && run.current === my && o.src !== n.src) { o.src = n.src; o.preload = "auto"; o.load(); } });
        });
        el.pause();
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
