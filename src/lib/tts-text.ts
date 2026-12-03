/**
 * Chuẩn bị câu trả lời của Ngưu AI để đọc thành tiếng (logic thuần, có test ở tts-text.test.ts):
 * bỏ ký hiệu Markdown, emoji; đọc công thức đơn giản bằng chữ; tách đoạn tiếng Trung để đọc bằng giọng Trung;
 * chia câu ngắn (Chrome hay ngắt giọng đọc với câu quá dài).
 */

export type SpeechChunk = { text: string; lang: "vi" | "zh" };

/** Ký hiệu cảm xúc tiếng Anh trong ngoặc vuông Ngưu AI chèn cho giọng Gemini (vd [sigh], [scoffs]); ẩn khi hiển thị. */
export const AUDIO_TAG = /\[(?:sigh|sighs|scoffs|laughs|chuckles|giggles|gasps|groans|tsk|whispers|clears throat|pause|sarcastically|mockingly|dramatically)\]\s?/gi;
export const stripAudioTags = (s: string) => s.replace(AUDIO_TAG, "").replace(/[ \t]{2,}/g, " ");

const MATH: [RegExp, string][] = [
  [/\$+/g, " "],
  [/→|⇒|=>/g, " suy ra "], [/⇔|<=>/g, " tương đương "],
  // dấu trừ / cộng / chia giữa hai số hạng (ký tự ASCII) và số âm; giọng đọc thường bỏ qua ký hiệu nên phải đổi ra chữ
  [/((?<![\p{L}])[A-Za-z]|[0-9)\]²³])\s*[-−]\s*(?=[A-Za-z0-9(√])/gu, "$1 trừ "],
  [/(^|[\s(=,:;])[-−]\s?(?=[A-Za-z0-9(√])/g, "$1 âm "],
  [/((?<![\p{L}])[A-Za-z]|[0-9)\]²³])\s*\+\s*(?=[A-Za-z0-9(√])/gu, "$1 cộng "],
  [/([A-Za-z0-9)])\s*\/\s*(?=[A-Za-z0-9(])/g, "$1 chia "],
  [/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, " $1 trên $2 "],
  [/\\sqrt\{([^{}]+)\}/g, " căn $1 "],
  [/√\s*\(?([\w.]+)\)?/g, " căn $1 "],
  [/\\(cdot|times)/g, " nhân "],
  [/\\(le|leq)/g, " nhỏ hơn hoặc bằng "], [/\\(ge|geq)/g, " lớn hơn hoặc bằng "],
  [/≤/g, " nhỏ hơn hoặc bằng "], [/≥/g, " lớn hơn hoặc bằng "], [/≠/g, " khác "],
  [/\\pi|π/g, " pi "], [/\\Delta|Δ/g, " đen ta "], [/\\alpha|α/g, " an pha "],
  [/\^2\b/g, " bình phương "], [/\^3\b/g, " lập phương "], [/\^\{?(-?\w+)\}?/g, " mũ $1 "],
  [/_\{?(\w+)\}?/g, " $1 "],
  [/×/g, " nhân "], [/÷/g, " chia "], [/(\d)\s*\*\s*(\d)/g, "$1 nhân $2"],
  [/(\w)\s*=\s*/g, "$1 bằng "],
  [/\\[a-zA-Z]+/g, " "], [/[{}]/g, " "],
];

/** Làm sạch văn bản cho giọng đọc. `keepTags` = giữ ký hiệu cảm xúc [sigh]… cho giọng Gemini. */
export function speakable(md: string, keepTags = false): string {
  let s = (keepTags ? md : stripAudioTags(md))
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*(\d+)[.)]\s+/gm, "$1. ")
    .replace(/(\*\*|__|\*|_|~~)(\S[^*_~]*?)\1/g, "$2")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "");
  for (const [re, to] of MATH) s = s.replace(re, to);
  return s.replace(/[|>#*]/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

const HAN = /[㐀-鿿豈-﫿]+(?:[，、。！？；：\s]*[㐀-鿿豈-﫿]+)*/g;

/** Tách thành các đoạn ngắn kèm ngôn ngữ (đoạn chữ Hán đọc bằng giọng Trung). */
export function speechChunks(md: string, max = 180): SpeechChunk[] {
  const text = speakable(md);
  const out: SpeechChunk[] = [];
  const pushVi = (t: string) => {
    for (const sentence of t.split(/(?<=[.!?…;:\n])\s+/)) {
      let rest = sentence.trim();
      while (rest.length > max) {
        const cut = Math.max(rest.lastIndexOf(",", max), rest.lastIndexOf(" ", max));
        const at = cut > max / 3 ? cut + 1 : max;
        out.push({ text: rest.slice(0, at).trim(), lang: "vi" });
        rest = rest.slice(at).trim();
      }
      if (/[\p{L}\p{N}]/u.test(rest)) out.push({ text: rest, lang: "vi" });
    }
  };
  let last = 0;
  for (const m of text.matchAll(HAN)) {
    pushVi(text.slice(last, m.index));
    out.push({ text: m[0], lang: "zh" });
    last = (m.index ?? 0) + m[0].length;
  }
  pushVi(text.slice(last));
  return out;
}

/**
 * Đoạn gửi dịch vụ đọc trên máy chủ (Google Cloud TTS): gộp các đoạn liền nhau cùng ngôn ngữ, cắt tổng số ký tự
 * ở `maxChars` (giới hạn chi phí mỗi lần đọc). Trả về cả số ký tự thực gửi để ghi chi phí.
 */
export function speechSegments(md: string, maxChars = 1500): { segments: SpeechChunk[]; chars: number } {
  const segments: SpeechChunk[] = [];
  let chars = 0;
  for (const c of speechChunks(md)) {
    if (chars >= maxChars) break;
    const text = c.text.slice(0, maxChars - chars);
    chars += text.length;
    const last = segments.at(-1);
    if (last && last.lang === c.lang) last.text += " " + text;
    else segments.push({ text, lang: c.lang });
  }
  return { segments, chars };
}

/**
 * Chia câu trả lời thành các đoạn gửi giọng Gemini: đoạn đầu ngắn (1–2 câu) để có tiếng sớm, các đoạn sau dài hơn
 * (tạo song song, phát nối tiếp). Tổng tối đa `maxChars` ký tự. Giữ ký hiệu cảm xúc.
 */
export function ttsPlan(md: string, maxChars = 3000, first = 150, rest = 300): string[] {
  const text = speakable(md, true).replace(/\n+/g, " ");
  const sentences = text.split(/(?<=[.!?…])\s+/).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
  const out: string[] = [];
  let cur = "", total = 0;
  for (let sen of sentences) {
    if (total >= maxChars) break;
    sen = sen.slice(0, maxChars - total);
    total += sen.length + 1; // tính cả dấu cách nối câu
    const limit = out.length === 0 ? first : out.length === 1 ? Math.round(first * 1.5) : rest; // đoạn 2 ngắn để kịp tạo xong trong lúc đọc đoạn 1 (tránh khoảng lặng)
    if (cur && (cur + " " + sen).length > limit) { out.push(cur); cur = sen; }
    else cur = cur ? cur + " " + sen : sen;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Các câu ĐÃ CHẮC CHẮN của câu trả lời đang chảy về (giữ ký hiệu cảm xúc): chưa xong thì bỏ câu cuối vì có thể còn đang viết.
 * Xuống dòng cũng là ranh giới câu (danh sách, các bước); câu không có dấu kết thì thêm dấu chấm để giọng đọc ngắt nhịp.
 * Câu quá dài (không có dấu chấm) cắt ở dấu phẩy / dấu cách trước `max` ký tự.
 */
export function speechSentences(md: string, done: boolean, max = 300): string[] {
  const parts = speakable(md, true).split(/(?<=[.!?…])\s+|\n+/).map((x) => x.replace(/\s+/g, " ").trim());
  const ok = (done ? parts : parts.slice(0, -1)).filter((x) => /[\p{L}\p{N}]/u.test(x));
  const out: string[] = [];
  for (let s of ok) {
    if (!/[.!?…:;,]$/.test(s)) s += ".";
    while (s.length > max) {
      const cut = Math.max(s.lastIndexOf(",", max), s.lastIndexOf(" ", max));
      const at = cut > max / 3 ? cut + 1 : max;
      out.push(s.slice(0, at).trim());
      s = s.slice(at).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

/**
 * Cắt đoạn giọng đọc kế tiếp từ các câu chắc chắn, bắt đầu ở câu `from` (đoạn đã cắt thì không đổi nữa, nên chữ chảy về
 * thêm không làm lệch đoạn đã gửi đi tạo giọng). Trả null nếu nên chờ thêm chữ.
 * - Đoạn đầu (`first`) hoặc khi máy đọc đang rảnh chờ (`hungry`): cắt ngay những câu đã có, để có tiếng sớm, không im lặng.
 * - Còn lại: gom tới khi đủ `min` ký tự (ít yêu cầu hơn, giọng liền hơn), không quá `max`; xong câu trả lời (`done`) thì cắt hết.
 */
export function nextChunk(sents: string[], from: number, o: { first: boolean; hungry: boolean; done: boolean; min: number; max: number; firstMax?: number }): { text: string; to: number } | null {
  if (from >= sents.length) return null;
  const max = o.first ? Math.min(o.max, o.firstMax ?? 160) : o.max;
  let text = sents[from], to = from + 1;
  while (to < sents.length && text.length + 1 + sents[to].length <= max) text += " " + sents[to++];
  const full = to < sents.length; // dừng vì chạm max, phía sau còn câu
  return o.first || o.hungry || o.done || full || text.length >= o.min ? { text, to } : null;
}

/** Bỏ câu cuối dở dang (câu trả lời bị cắt giữa chừng vì chạm giới hạn độ dài); không còn câu trọn vẹn nào thì giữ nguyên. */
export function dropUnfinished(text: string): string {
  const t = text.trimEnd();
  if (/[.!?…)\]$*]$/.test(t)) return t;
  const m = [...t.matchAll(/[.!?…](?=\s)/g)].at(-1);
  return m?.index != null ? t.slice(0, m.index + 1) : t;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const INTERJ = /^(Ơ kìa|Ơ hay|Trời đất ơi|Trời ơi|Trời đất|Hả|Ủa alo|Ủa|Thôi xong|Chấn động|Ê|Này|Nghe cho kỹ này|Rồi)([,!?:…]*)\s*/i;

/**
 * SSML "nhấn nhá" cho giọng Neural2 ở chế độ Bố Đời (giọng nhanh vốn đọc đều đều): thán từ đầu câu tách nhịp và lên giọng,
 * câu cảm thán / câu hỏi đọc cao và nhanh hơn như đang khịa, chấm lửng kéo dài như mỉa, nghỉ ngắn giữa các câu.
 */
export function sassySsml(text: string): string {
  const parts = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
  const out = parts.map((raw) => {
    let s = xml(raw), head = "";
    const m = raw.match(INTERJ);
    if (m && m[0].length < raw.length) { head = `<prosody pitch="+3st" rate="105%">${xml(m[1] + (m[2] || "!"))}</prosody><break time="280ms"/>`; s = xml(raw.slice(m[0].length)); }
    s = s.replace(/…|\.\.\./g, `<break time="380ms"/>`);
    const tail = raw.trim().slice(-1);
    const body = tail === "!" || tail === "?" ? `<prosody pitch="+2st" rate="112%">${s}</prosody>` : s;
    return `${head}${body}<break time="160ms"/>`;
  });
  return `<speak>${out.join(" ")}</speak>`;
}
