"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Nói câu hỏi bằng giọng (nhận giọng có sẵn của trình duyệt, Web Speech Recognition, tiếng Việt).
 * Chrome / Edge hỗ trợ tốt (âm thanh do trình duyệt gửi tới dịch vụ nhận giọng của hãng trình duyệt); Safari iPhone có thể không ổn định.
 * Không hỗ trợ thì `supported = false` và giao diện cho gõ chữ.
 */
type Rec = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};

/** Im lặng bao lâu thì coi như nói xong và gửi; chưa nói gì bao lâu thì dừng nghe. */
const SILENCE_MS = 2500, NO_SPEECH_MS = 12000;

export function useListen() {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Rec | null>(null);
  const onFinalRef = useRef<((text: string) => void) | null>(null);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setSupported(!!(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    return () => { if (session.current) session.current.done = true; rec.current?.abort(); };
  }, []);

  /** Đang nghe một lượt: có thể trình duyệt tự ngắt (ngừng nói, mạng chập chờn) trong khi người học còn nói → mở lại. */
  const session = useRef<{ done: boolean; timer: ReturnType<typeof setTimeout> | null; text: string; interim: string } | null>(null);

  /**
   * Nghe LIÊN TỤC (continuous): không gửi khi người học ngừng nói một chút; chỉ gửi sau SILENCE_MS im lặng
   * hoặc khi bấm micro lần nữa (stop). Trình duyệt tự ngắt giữa chừng thì mở lại và nối tiếp chữ đã nghe.
   */
  const start = useCallback((onFinal: (text: string) => void) => {
    onFinalRef.current = onFinal;
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    rec.current?.abort();
    const ses = { done: false, timer: null as ReturnType<typeof setTimeout> | null, text: "", interim: "" };
    session.current = ses;
    const finish = () => {
      if (ses.done) return;
      ses.done = true;
      if (ses.timer) clearTimeout(ses.timer);
      rec.current?.stop();
      setListening(false);
      const t = (ses.text + " " + ses.interim).trim(); // gồm cả phần chưa kịp chốt
      if (t) onFinal(t);
    };
    const arm = () => { if (ses.timer) clearTimeout(ses.timer); ses.timer = setTimeout(finish, SILENCE_MS); };
    const open = () => {
      const r = new Ctor();
      r.lang = "vi-VN"; r.interimResults = true; r.continuous = true;
      let committed = ses.text; // chữ đã chốt từ các lần nghe trước (khi trình duyệt tự ngắt rồi mở lại)
      r.onresult = (e) => {
        let fin = "", interim = "";
        for (let i = 0; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) fin += res[0].transcript; else interim += res[0].transcript;
        }
        ses.text = (committed + " " + fin).trim(); ses.interim = interim;
        setHeard((ses.text + " " + interim).trim());
        arm(); // còn nói thì chưa gửi
      };
      r.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") { setError("Trình duyệt chưa cho dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang để cho phép."); ses.done = true; setListening(false); }
      };
      r.onend = () => {
        if (ses.done || session.current !== ses) return;
        committed = (ses.text + " " + ses.interim).trim(); ses.text = committed; ses.interim = "";
        try { open(); } catch { finish(); } // trình duyệt tự ngắt khi người học còn đang nói: nghe tiếp
      };
      rec.current = r;
      r.start();
    };
    setHeard(""); setError(""); setListening(true);
    open();
    ses.timer = setTimeout(() => { if (!ses.text && !ses.interim) { setError("Chưa nghe thấy gì, bấm micro và nói lại nhé."); } finish(); }, NO_SPEECH_MS);
  }, []);

  /** Bấm micro lần nữa: gửi ngay phần đã nói. */
  const stop = useCallback(() => {
    const ses = session.current;
    if (!ses || ses.done) { rec.current?.stop(); return; }
    ses.done = true;
    if (ses.timer) clearTimeout(ses.timer);
    rec.current?.stop();
    setListening(false);
    const t = (ses.text + " " + ses.interim).trim();
    if (t && onFinalRef.current) onFinalRef.current(t);
  }, []);

  return { supported, listening, heard, error, start, stop };
}
