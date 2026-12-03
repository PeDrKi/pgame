import { useEffect, useMemo, useState } from "react";
import { hasMath, splitMath } from "../shared/math";

type Katex = typeof import("katex").default;

// Thư viện công thức (KaTeX) chỉ được tải khi có đề thật sự dùng công thức, để học sinh không phải tải thêm khi đề chỉ có chữ.
let loader: Promise<Katex> | null = null;
let loaded: Katex | null = null;
function loadKatex(): Promise<Katex> {
  loader ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([k]) => (loaded = k.default));
  return loader;
}

const cache = new Map<string, string>();
function render(k: Katex, src: string, display: boolean): string {
  const key = (display ? "D" : "M") + src;
  let html = cache.get(key);
  if (html === undefined) {
    try {
      html = k.renderToString(src, { throwOnError: false, displayMode: display, strict: "ignore", trust: false, maxExpand: 300, maxSize: 30, errorColor: "#b91c1c" });
    } catch {
      html = "";
    }
    if (cache.size > 500) cache.clear();
    cache.set(key, html);
  }
  return html;
}

/** Hiện văn bản, trong đó $...$ và $$...$$ được vẽ thành công thức toán. Văn bản thường luôn được thoát ký tự (không chèn HTML). */
export function Rich({ text }: { text: string }) {
  const math = hasMath(text);
  const parts = useMemo(() => splitMath(text), [text]);
  const [k, setK] = useState<Katex | null>(loaded);
  useEffect(() => {
    if (math && !k) { let live = true; loadKatex().then((x) => { if (live) setK(x); }, () => {}); return () => { live = false; }; }
  }, [math, k]);
  return (
    <>
      {parts.map((p, i) => {
        if (!p.math) return p.value;
        const html = k ? render(k, p.value, p.display) : "";
        return html
          ? <span key={i} className={p.display ? "math display" : "math"} dangerouslySetInnerHTML={{ __html: html }} />
          : <span key={i} className="math raw">{p.value}</span>;
      })}
    </>
  );
}
