import { Rich } from "./Math";
import { styleAt } from "./ui";

export interface ReviewItem {
  n: number;
  qtype: string;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string[];
  response: string[] | null;
  ok: boolean;
  points: number;
  explanation: string | null;
}

/** Xem lại bài: từng câu với đáp án đúng, đáp án đã chọn và giải thích. */
export function ReviewList({ items }: { items: ReviewItem[] }) {
  const right = items.filter((x) => x.ok).length;
  return (
    <section className="review" aria-label="Xem lại bài">
      <h2 style={{ textAlign: "center" }}>Xem lại bài ({right}/{items.length} câu đúng)</h2>
      {items.map((it) => (
        <article key={it.n} className="card review-item">
          <div className="row spread muted">
            <span>Câu {it.n}</span>
            <span className={it.ok ? "ok" : it.response ? "no" : "muted"}>{it.ok ? `Đúng +${it.points}` : it.response ? "Chưa đúng" : "Chưa trả lời"}</span>
          </div>
          <div className="prompt"><Rich text={it.prompt} /></div>
          <ul className="review-opts">
            {it.options.map((o, i) => {
              const isRight = it.correct.includes(o.id);
              const picked = !!it.response?.includes(o.id);
              return (
                <li key={o.id} className={isRight ? "right" : picked ? "wrong" : ""}>
                  <span className="shape" style={{ background: styleAt(i).color }} aria-hidden>{styleAt(i).shape}</span>
                  <span className="otext"><Rich text={o.text} /></span>
                  <span className="mark">{isRight ? (picked ? "✓ Đáp án đúng · bạn chọn" : "✓ Đáp án đúng") : picked ? "✗ Bạn chọn" : ""}</span>
                </li>
              );
            })}
          </ul>
          {it.explanation ? <div className="review-expl muted"><Rich text={it.explanation} /></div> : null}
        </article>
      ))}
    </section>
  );
}
