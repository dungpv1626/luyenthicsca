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

export function useListen() {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Rec | null>(null);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setSupported(!!(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    return () => rec.current?.abort();
  }, []);

  /** Bắt đầu nghe; nói xong (ngừng nói) thì gọi onFinal với câu đã nhận. */
  const start = useCallback((onFinal: (text: string) => void) => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    rec.current?.abort();
    const r = new Ctor();
    r.lang = "vi-VN"; r.interimResults = true; r.continuous = false;
    let final = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) final += res[0].transcript; else interim += res[0].transcript;
      }
      setHeard((final + " " + interim).trim());
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? "Trình duyệt chưa cho dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang để cho phép." : e.error === "no-speech" ? "Chưa nghe thấy gì, bấm micro và nói lại nhé." : "");
    r.onend = () => { setListening(false); const t = final.trim(); if (t) onFinal(t); };
    setHeard(""); setError(""); setListening(true);
    rec.current = r;
    r.start();
  }, []);

  const stop = useCallback(() => { rec.current?.stop(); }, []);

  return { supported, listening, heard, error, start, stop };
}
