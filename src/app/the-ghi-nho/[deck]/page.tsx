import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { deckOf } from "@/lib/flashcards";
import { studySession } from "@/lib/flashcard-data";
import { FlashcardStudy } from "@/components/FlashcardStudy";

export const metadata = { title: "Học thẻ ghi nhớ" };

export default async function Page({ params }: { params: Promise<{ deck: string }> }) {
  const { deck } = await params;
  const d = deckOf(deck);
  if (!d) notFound();
  const me = await requireStudent(`/the-ghi-nho/${deck}`);
  const cards = await studySession(me.id, deck);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><Link href="/the-ghi-nho" className="text-sm font-semibold text-brand-text hover:underline">← Thẻ ghi nhớ</Link><h1 className="work-title mt-1">{d.icon} {d.name}</h1></div>
      </div>
      <FlashcardStudy cards={cards} deckName={d.name} frontHint={d.frontHint} />
    </div>
  );
}
