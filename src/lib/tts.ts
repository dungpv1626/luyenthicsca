import { adminDb } from "./supabase/admin";
import { speechSegments, stripAudioTags } from "./tts-text";
import { isTutorMode, type TutorMode } from "./tutor-persona";
import { googleAccessToken, serviceAccount } from "./google-auth";

/**
 * (Gọi qua route /api/tts, KHÔNG qua Server Action: Next.js chạy Server Action lần lượt từng cái trên một trang, nên tạo giọng
 * 10–30 giây sẽ chặn câu hỏi tiếp theo và các đoạn không chạy song song được.)
 * Giọng đọc Ngưu AI bằng Google Cloud Text-to-Speech (khóa API trong secret GOOGLE_TTS_KEY).
 * 1) Gemini-TTS (model GOOGLE_TTS_MODEL, mặc định gemini-2.5-flash-tts): điều khiển giọng điệu bằng lời dặn
 *    (Bố Đời: xéo xắt, mỉa mai, cười khẩy, nhấn nhá; Nghiêm túc: ấm, rõ ràng), đọc cả câu một lần, kể cả chữ Hán.
 * 2) Gemini-TTS lỗi (chưa được phép, hết hạn mức…) thì dùng giọng Neural2: Bố Đời nam trầm, Nghiêm túc nữ, chữ Hán giọng Trung.
 * Trình duyệt chia câu trả lời thành đoạn (ttsPlan) và gọi từng đoạn song song để có tiếng sớm; mỗi đoạn tối đa MAX_CHARS ký tự,
 * mỗi học viên tối đa DAILY_CHARS ký tự/ngày (đếm trong bộ nhớ Worker, gần đúng);
 * kết quả nhớ trong bộ nhớ Worker để đọc lại cùng câu không tốn tiền lần nữa. Chi phí ước tính ghi vào ai_spend.
 */
const MAX_CHARS = 600, DAILY_CHARS = 40000;
const VOICES: Record<TutorMode, { name: string; rate: number; pitch: number }> = {
  roast: { name: "vi-VN-Neural2-D", rate: 1.12, pitch: -3 },
  serious: { name: "vi-VN-Neural2-A", rate: 1.0, pitch: 0 },
};
const ZH_VOICE = "cmn-CN-Wavenet-A";
/**
 * Chirp 3 HD ("Tự nhiên"): giọng thế hệ mới của Google, tự nhiên và có cảm xúc như Gemini nhưng tạo nhanh như Neural2
 * (không nhận lời dặn giọng điệu, không SSML, không chỉnh cao độ). Cùng họ giọng với Gemini: Bố Đời Fenrir, Nghiêm túc Sulafat.
 * Đổi giọng bằng biến GOOGLE_CHIRP_ROAST / GOOGLE_CHIRP_SERIOUS (tên đầy đủ, vd vi-VN-Chirp3-HD-Charon).
 */
const CHIRP: Record<TutorMode, { name: () => string; rate: number }> = {
  roast: { name: () => (process.env.GOOGLE_CHIRP_ROAST ?? "vi-VN-Chirp3-HD-Fenrir").trim(), rate: 1.1 },
  serious: { name: () => (process.env.GOOGLE_CHIRP_SERIOUS ?? "vi-VN-Chirp3-HD-Sulafat").trim(), rate: 1.0 },
};
/** Gemini-TTS: giọng dựng sẵn và lời dặn giọng điệu (viết tiếng Anh cho mô hình hiểu chắc; nội dung vẫn đọc tiếng Việt). */
const GEMINI: Record<TutorMode, { voice: string; prompt: string }> = {
  // Lời dặn bằng tiếng Anh, ngắn, theo mẫu tài liệu Google ("Say the following in … way"): dặn bằng tiếng Việt thì Gemini
  // lẫn lời dặn với nội dung và đọc luôn lời dặn. Nói rõ phát âm tiếng Việt miền Bắc để không đọc theo kiểu tiếng Anh.
  roast: {
    voice: "Fenrir",
    prompt: "You are a cocky, insolent, goofy big brother from Hanoi roasting a lazy student. Say the following Vietnamese text in native Northern Vietnamese (Hanoi) pronunciation with correct Vietnamese tones, "
      + "in a mocking, smug, exasperated way: dramatic sighs, scoffs, mock disbelief, punchy comedic timing, fast and clear.",
  },
  serious: {
    voice: "Sulafat",
    prompt: "You are a warm, patient tutor from Hanoi. Say the following Vietnamese text in native Northern Vietnamese (Hanoi) pronunciation with correct Vietnamese tones, in a clear, friendly, encouraging way.",
  },
};
const geminiModel = () => (process.env.GOOGLE_TTS_MODEL ?? "gemini-2.5-flash-tts").trim();
/**
 * OpenAI gpt-4o-mini-tts ("Diễn" khi có OPENAI_API_KEY): diễn theo lời dặn như Gemini nhưng tạo nhanh hơn nhiều.
 * Không hiểu ký hiệu [sigh]/[scoffs] (sẽ đọc thành chữ) nên bỏ ký hiệu, giọng điệu nằm trong lời dặn.
 * Đổi giọng bằng OPENAI_TTS_VOICE_ROAST / OPENAI_TTS_VOICE_SERIOUS, đổi model bằng OPENAI_TTS_MODEL.
 */
const OPENAI: Record<TutorMode, { voice: () => string; instructions: string }> = {
  roast: {
    voice: () => (process.env.OPENAI_TTS_VOICE_ROAST ?? "ash").trim(),
    instructions: "Language: Vietnamese, native Northern (Hanoi) accent with correct tones; never sound like a foreigner.\n"
      + "Character: an insolent, cheeky, smug stand-up comedian playing a know-it-all big brother who thinks he is the king of the universe and is roasting his lazy little brother. Condescending, bratty, unimpressed, a little unhinged and goofy. This is a PERFORMANCE, not a reading: be loud, theatrical and over the top.\n"
      + "Emotion: exaggerated disbelief, mock outrage, smug amusement. Let out a real, audible sigh before complaints, a short scoffing laugh after jokes, and gasp at obvious mistakes.\n"
      + "Delivery: big swings in pitch and volume; stretch interjections like \"Ơ kìaaa\", \"Trời đất ơiii\", \"Hả?\" dramatically; drip sarcasm on rhetorical questions; pause for comedic effect before punchlines.\n"
      + "When explaining the actual lesson: still cocky, but clear and confident. Pacing: fast and punchy.",
  },
  serious: {
    voice: () => (process.env.OPENAI_TTS_VOICE_SERIOUS ?? "coral").trim(),
    instructions: "Language: Vietnamese, native Northern (Hanoi) accent with correct tones; never sound like a foreigner.\n"
      + "Character: a warm, upbeat young female tutor who genuinely enjoys teaching. Emotion: lively and expressive, smiling while talking, real enthusiasm when praising, gentle empathy when the student struggles.\n"
      + "Delivery: natural rises and falls, emphasize key words, short pauses between steps. Pacing: natural, slightly brisk.",
  },
};
const openaiKey = () => (process.env.OPENAI_API_KEY ?? "").trim();
/**
 * Giọng "Diễn" đang dùng: mặc định Gemini (diễn hay nhất, chấp nhận chậm hơn; người dùng chọn 03/12/2026 sau khi nghe thử OpenAI).
 * Đặt biến TTS_ACTED=openai (và có OPENAI_API_KEY) để chuyển sang OpenAI (nhanh ~2 giây/đoạn nhưng ít cảm xúc hơn).
 */
const acted = (): "openai" | "gemini" => ((process.env.TTS_ACTED ?? "").trim() === "openai" && openaiKey() ? "openai" : "gemini");
/** Giá ước tính sau hạn mức miễn phí (USD / 1 triệu ký tự) để ghi sổ; kiểm tra lại bảng giá khi đổi giọng. OpenAI ≈ 0,015 USD/phút ≈ 900 ký tự. */
const USD_PER_M: Record<UsedEngine, number> = { neural2: 16, chirp: 30, gemini: 16, openai: 17 };
const LABEL: Record<UsedEngine, string> = { neural2: "Neural2", chirp: "Chirp 3 HD", gemini: "Gemini", openai: "OpenAI" };

async function synthOpenAI(text: string, mode: TutorMode, attempt = 0): Promise<Uint8Array> {
  const o = OPENAI[mode];
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    headers: { "content-type": "application/json", authorization: `Bearer ${openaiKey()}` },
    body: JSON.stringify({ model: (process.env.OPENAI_TTS_MODEL ?? "gpt-4o-mini-tts").trim(), voice: o.voice(), input: stripAudioTags(text).replace(/\s+/g, " ").trim(), instructions: o.instructions, response_format: "mp3" }),
  });
  if (res.status === 429 && attempt < 2) {
    console.warn(`openai tts 429, thử lại lần ${attempt + 1}`);
    await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    return synthOpenAI(text, mode, attempt + 1);
  }
  if (!res.ok) throw new Error(`OpenAI TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return new Uint8Array(await res.arrayBuffer());
}

const cache = new Map<string, Uint8Array>(); // khóa = chế độ + văn bản, giá trị = mp3
const daily = new Map<string, number>();
const used = new Map<string, UsedEngine>(); // khóa cache → giọng thực dùng (Chirp lỗi thì là Neural2)  // `${user}|${ngày}` → số ký tự đã đọc

const ttsKey = () => (process.env.GOOGLE_TTS_KEY ?? "").trim().replace(/^["']|["']$/g, "");

export const ttsConfigured = () => !!ttsKey() || !!serviceAccount();

async function synth(text: string, voice: string, languageCode: string, rate: number, pitch: number): Promise<Uint8Array> {
  const auth = ttsKey() ? null : await googleAccessToken(); // không có khóa API thì đăng nhập bằng service account
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize${auth ? "" : `?key=${encodeURIComponent(ttsKey())}`}`, {
    method: "POST",
    signal: AbortSignal.timeout(20_000), // Neural2 thường dưới 2 giây
    headers: auth ? { "content-type": "application/json", authorization: `Bearer ${auth.token}`, "x-goog-user-project": auth.project } : { "content-type": "application/json" },
    // văn bản bắt đầu bằng <speak> là SSML (nhấn nhá cho Bố Đời)
    body: JSON.stringify({ input: text.startsWith("<speak>") ? { ssml: text } : { text }, voice: { languageCode, name: voice }, audioConfig: { audioEncoding: "MP3", speakingRate: rate, ...(pitch ? { pitch } : {}) } }), // Chirp 3 HD không nhận pitch
  });
  if (!res.ok) throw new Error(`Google TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const { audioContent } = (await res.json()) as { audioContent?: string };
  if (!audioContent) throw new Error("Google TTS: không có audioContent");
  return Uint8Array.from(atob(audioContent), (c) => c.charCodeAt(0));
}

/** Gemini-TTS qua Cloud Text-to-Speech: một lần cho cả đoạn, có lời dặn giọng điệu. */
async function synthGemini(text: string, mode: TutorMode, timeoutMs = 30_000, attempt = 0): Promise<Uint8Array> {
  const g = GEMINI[mode];
  // Gemini-TTS cần đăng nhập bằng service account (GOOGLE_SA_JSON); chưa có thì thử khóa API (thường bị từ chối → dùng Neural2)
  const auth = await googleAccessToken();
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize${auth ? "" : `?key=${encodeURIComponent(ttsKey())}`}`, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: auth ? { "content-type": "application/json", authorization: `Bearer ${auth.token}`, "x-goog-user-project": auth.project } : { "content-type": "application/json" },
    body: JSON.stringify({ input: { text, prompt: g.prompt }, voice: { languageCode: "vi-VN", name: g.voice, model_name: geminiModel() }, audioConfig: { audioEncoding: "MP3" } }),
  });
  if (res.status === 429 && attempt < 3) {
    console.warn(`gemini tts 429 (vượt hạn mức), thử lại lần ${attempt + 1}`);
    // vượt hạn mức số lần tạo giọng mỗi phút của project: chờ rồi thử lại, không đổi giọng
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    return synthGemini(text, mode, timeoutMs, attempt + 1);
  }
  if (!res.ok) throw new Error(`Gemini TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const { audioContent } = (await res.json()) as { audioContent?: string };
  if (!audioContent) throw new Error("Gemini TTS: không có audioContent");
  return Uint8Array.from(atob(audioContent), (c) => c.charCodeAt(0));
}

/** Tạo giọng cho một đoạn (đã làm sạch ở trình duyệt bằng ttsPlan) cho học viên `userId`. */
export type Engine = "auto" | "acted" | "gemini" | "neural2" | "chirp";
export type UsedEngine = "gemini" | "neural2" | "chirp" | "openai";
/**
 * `engine`: "auto" (đoạn đầu của giọng Diễn: thử OpenAI nếu có khóa, không thì Gemini; lỗi thì Neural2) hoặc giọng đã chốt
 * cho cả câu trả lời ("acted" = giọng Diễn đang dùng, "neural2", "chirp"), để các đoạn sau cùng một giọng
 * (trước đây đoạn nào Gemini chậm thì đổi sang Neural2 giữa chừng → hai giọng khác nhau). "gemini" giữ cho trình duyệt cũ, coi như "acted".
 */
export async function speakForUser(userId: string, text: string, modeIn: string, engineIn: Engine = "auto"): Promise<{ audio?: Uint8Array; error?: string; status?: number; engine?: UsedEngine }> {
  const me = { id: userId };
  if (!ttsConfigured()) return { error: "Giọng đọc chưa được cấu hình.", status: 503 };
  const mode: TutorMode = isTutorMode(modeIn) ? modeIn : "serious";
  const chunk = String(text ?? "").slice(0, MAX_CHARS).trim(); // đoạn đã làm sạch ở trình duyệt, giữ ký hiệu cảm xúc cho Gemini
  const { segments, chars } = speechSegments(stripAudioTags(chunk), MAX_CHARS);
  if (!segments.length) return { error: "Không có nội dung để đọc.", status: 400 };

  const key = `${mode}|${engineIn}|${chunk}`;
  const hit = cache.get(key);
  const hitEngine = used.get(key);
  if (hit) return { audio: hit, engine: hitEngine ?? (engineIn === "neural2" || engineIn === "chirp" ? engineIn : acted()) };

  const day = new Date().toISOString().slice(0, 10), dk = `${me.id}|${day}`;
  if ((daily.get(dk) ?? 0) + chars > DAILY_CHARS) return { error: "Hôm nay bạn đã nghe đọc nhiều lần, hãy đọc chữ hoặc quay lại vào ngày mai.", status: 429 };

  const v = VOICES[mode];
  let engine: UsedEngine = engineIn === "neural2" || engineIn === "chirp" ? engineIn : acted();
  const locked = engineIn !== "auto"; // giọng đã chốt cho cả câu: lỗi thì thử lại, không đổi giọng
  const neural = () => Promise.all(segments.map((s) => s.lang === "zh" ? synth(s.text, ZH_VOICE, "cmn-CN", 1, 0) : synth(s.text, v.name, "vi-VN", v.rate, v.pitch)));
  const t0 = Date.now();
  try {
    let parts: Uint8Array[];
    if (engine === "neural2") parts = await neural();
    else if (engine === "chirp") {
      const c = CHIRP[mode];
      try {
        parts = await Promise.all(segments.map((s) => s.lang === "zh" ? synth(s.text, ZH_VOICE, "cmn-CN", 1, 0) : synth(s.text, c.name(), "vi-VN", c.rate, 0)));
      } catch (e) {
        // chưa có giọng / chưa được phép: dùng Neural2 (trình duyệt sẽ đọc cả câu bằng Neural2 cho một giọng)
        console.error("chirp tts failed, dùng Neural2:", e);
        engine = "neural2";
        parts = await neural();
      }
    }
    else if (engine === "openai" && locked) {
      try { parts = [await synthOpenAI(chunk, mode)]; } catch { parts = [await synthOpenAI(chunk, mode)]; }
    } else if (locked) {
      // giọng đã chốt là Gemini: thử lại một lần thay vì đổi giọng
      try { parts = [await synthGemini(chunk, mode, 40_000)]; } catch { parts = [await synthGemini(chunk, mode, 40_000)]; }
    } else {
      try {
        parts = [engine === "openai" ? await synthOpenAI(chunk, mode) : await synthGemini(chunk, mode, 25_000)];
      } catch (e) {
        console.error(`${engine} tts failed, dùng Neural2 cho cả câu:`, e);
        engine = "neural2";
        parts = await neural();
      }
    }
    console.log(`tts ${engine} ${chars} ký tự ${Date.now() - t0} ms`);
    // các đoạn MP3 cùng định dạng nối liền được thành một tệp
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let off = 0; for (const p of parts) { all.set(p, off); off += p.length; }
    if (cache.size > 200) { cache.clear(); used.clear(); }
    cache.set(key, all);
    used.set(key, engine);
    daily.set(dk, (daily.get(dk) ?? 0) + chars);
    await adminDb().from("ai_spend").insert({ label: `Giọng đọc Ngưu AI · ${LABEL[engine]}`, tokens_in: chars, tokens_out: 0, usd: Number(((chars * USD_PER_M[engine]) / 1e6).toFixed(4)), estimated: true });
    return { audio: all, engine };
  } catch (e) {
    console.error("tts failed:", e);
    return { error: "Chưa đọc được, thử lại sau.", status: 502 };
  }
}
