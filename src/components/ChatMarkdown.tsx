import { Fragment } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { stripAudioTags } from "@/lib/tts-text";

const MATH = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
/** Công thức $...$ / $$...$$ bằng KaTeX (trust=false); chữ thường giữ nguyên, x^2 kiểu cũ thì hiện số mũ. */
const withMath = (c: React.ReactNode): React.ReactNode =>
  Array.isArray(c) ? c.map((x, i) => <Fragment key={i}>{withMath(x)}</Fragment>)
  : typeof c === "string" ? c.split(MATH).map((part, i) => {
      const block = part.startsWith("$$") && part.endsWith("$$") && part.length > 4;
      if (block || (part.length > 2 && part.startsWith("$") && part.endsWith("$")))
        return <span key={i} dangerouslySetInnerHTML={{ __html: katex.renderToString(part.slice(block ? 2 : 1, block ? -2 : -1), { displayMode: block, throwOnError: false, trust: false, strict: "ignore" }) }} />;
      return part.split(/(\^\{?-?\w+\}?)/g).map((q, j) => q.startsWith("^") && q.length > 1 ? <sup key={`${i}-${j}`}>{q.replace(/[\^{}]/g, "")}</sup> : q);
    })
  : c;

/**
 * Câu trả lời của Ngưu AI dạng Markdown gọn cho khung chat (in đậm, gạch đầu dòng, đánh số, bảng, công thức KaTeX).
 * Không cho HTML thô; ẩn ký hiệu diễn xuất [sigh]… dành cho giọng đọc. `dark` = chữ sáng trên nền tối.
 */
export function ChatMarkdown({ text, dark = false }: { text: string; dark?: boolean }) {
  const muted = dark ? "text-white/90" : "text-slate-800";
  return (
    <div className={`space-y-2 break-words text-sm leading-relaxed ${muted}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        p: ({ children: c }) => <p>{withMath(c)}</p>,
        h1: ({ children: c }) => <p className="font-extrabold">{withMath(c)}</p>,
        h2: ({ children: c }) => <p className="font-extrabold">{withMath(c)}</p>,
        h3: ({ children: c }) => <p className="font-bold">{withMath(c)}</p>,
        ul: ({ children: c }) => <ul className="list-disc space-y-1 pl-5">{c}</ul>,
        ol: ({ children: c }) => <ol className="list-decimal space-y-1 pl-5">{c}</ol>,
        li: ({ children: c }) => <li>{withMath(c)}</li>,
        strong: ({ children: c }) => <strong className={dark ? "font-bold text-white" : "font-bold text-ink"}>{withMath(c)}</strong>,
        em: ({ children: c }) => <em>{withMath(c)}</em>,
        code: ({ children: c }) => <code className={`rounded px-1 py-0.5 text-[0.9em] ${dark ? "bg-white/15" : "bg-black/5"}`}>{c}</code>,
        table: ({ children: c }) => <div className="overflow-x-auto"><table className="w-full border-collapse text-xs">{c}</table></div>,
        th: ({ children: c }) => <th className="border-b px-2 py-1 text-left font-bold">{withMath(c)}</th>,
        td: ({ children: c }) => <td className="border-b px-2 py-1 align-top">{withMath(c)}</td>,
        a: ({ children: c }) => <span className="font-semibold underline">{c}</span>,
        hr: () => <hr className={dark ? "border-white/20" : "border-slate-200"} />,
      }}>{stripAudioTags(text)}</ReactMarkdown>
    </div>
  );
}
