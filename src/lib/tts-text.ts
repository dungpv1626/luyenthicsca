/**
 * Chuẩn bị câu trả lời của Ngưu AI để đọc thành tiếng (logic thuần, có test ở tts-text.test.ts):
 * bỏ ký hiệu Markdown, emoji; đọc công thức đơn giản bằng chữ; tách đoạn tiếng Trung để đọc bằng giọng Trung;
 * chia câu ngắn (Chrome hay ngắt giọng đọc với câu quá dài).
 */

export type SpeechChunk = { text: string; lang: "vi" | "zh" };

const MATH: [RegExp, string][] = [
  [/\$+/g, " "],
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

/** Làm sạch văn bản cho giọng đọc. */
export function speakable(md: string): string {
  let s = md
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
