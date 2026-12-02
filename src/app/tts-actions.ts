"use server";
import { getMe } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { speechSegments } from "@/lib/tts-text";
import { isTutorMode, type TutorMode } from "@/lib/tutor-persona";

/**
 * Giọng đọc Ngưu AI bằng Google Cloud Text-to-Speech (khóa API trong secret GOOGLE_TTS_KEY).
 * Bố Đời: giọng nam trầm, nhanh hơn; Nghiêm túc: giọng nữ. Chữ Hán đọc bằng giọng tiếng Trung.
 * Mỗi lần đọc tối đa MAX_CHARS ký tự; mỗi học viên tối đa PER_DAY lần/ngày (đếm trong bộ nhớ Worker, gần đúng);
 * kết quả nhớ trong bộ nhớ Worker để đọc lại cùng câu không tốn tiền lần nữa. Chi phí ước tính ghi vào ai_spend.
 */
const MAX_CHARS = 1500, PER_DAY = 40;
const VOICES: Record<TutorMode, { name: string; rate: number; pitch: number }> = {
  roast: { name: "vi-VN-Neural2-D", rate: 1.12, pitch: -3 },
  serious: { name: "vi-VN-Neural2-A", rate: 1.0, pitch: 0 },
};
const ZH_VOICE = "cmn-CN-Wavenet-A";
/** Giá ước tính sau hạn mức miễn phí (USD / 1 triệu ký tự) để ghi sổ; kiểm tra lại bảng giá Google khi đổi giọng. */
const USD_PER_M = 16;

const cache = new Map<string, string>(); // khóa = chế độ + văn bản, giá trị = mp3 base64
const daily = new Map<string, number>();  // `${user}|${ngày}` → số lần đọc

const ttsKey = () => (process.env.GOOGLE_TTS_KEY ?? "").trim().replace(/^["']|["']$/g, "");

export async function ttsAvailable(): Promise<boolean> {
  return !!ttsKey();
}

async function synth(text: string, voice: string, languageCode: string, rate: number, pitch: number): Promise<Uint8Array> {
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(ttsKey())}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input: { text }, voice: { languageCode, name: voice }, audioConfig: { audioEncoding: "MP3", speakingRate: rate, pitch } }),
  });
  if (!res.ok) throw new Error(`Google TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const { audioContent } = (await res.json()) as { audioContent?: string };
  if (!audioContent) throw new Error("Google TTS: không có audioContent");
  return Uint8Array.from(atob(audioContent), (c) => c.charCodeAt(0));
}

export async function speakReply(text: string, modeIn: string): Promise<{ audio?: string; error?: string }> {
  const me = await getMe();
  if (!me) return { error: "Vui lòng đăng nhập." };
  if (!ttsKey()) return { error: "Giọng đọc chưa được cấu hình." };
  const mode: TutorMode = isTutorMode(modeIn) ? modeIn : "serious";
  const { segments, chars } = speechSegments(String(text ?? "").slice(0, 8000), MAX_CHARS);
  if (!segments.length) return { error: "Không có nội dung để đọc." };

  const key = `${mode}|${segments.map((s) => s.text).join("|")}`;
  const hit = cache.get(key);
  if (hit) return { audio: hit };

  const day = new Date().toISOString().slice(0, 10), dk = `${me.id}|${day}`;
  if ((daily.get(dk) ?? 0) >= PER_DAY) return { error: "Hôm nay bạn đã nghe đọc nhiều lần, hãy đọc chữ hoặc quay lại vào ngày mai." };

  const v = VOICES[mode];
  try {
    const parts = await Promise.all(segments.map((s) => s.lang === "zh" ? synth(s.text, ZH_VOICE, "cmn-CN", 1, 0) : synth(s.text, v.name, "vi-VN", v.rate, v.pitch)));
    // các đoạn MP3 cùng định dạng nối liền được thành một tệp
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let off = 0; for (const p of parts) { all.set(p, off); off += p.length; }
    let bin = ""; for (let i = 0; i < all.length; i += 0x8000) bin += String.fromCharCode(...all.subarray(i, i + 0x8000));
    const audio = btoa(bin);
    if (cache.size > 200) cache.clear();
    cache.set(key, audio);
    daily.set(dk, (daily.get(dk) ?? 0) + 1);
    await adminDb().from("ai_spend").insert({ label: "Giọng đọc Ngưu AI", tokens_in: chars, tokens_out: 0, usd: Number(((chars * USD_PER_M) / 1e6).toFixed(4)), estimated: true });
    return { audio };
  } catch (e) {
    console.error("tts failed:", e);
    return { error: "Chưa đọc được, thử lại sau." };
  }
}
