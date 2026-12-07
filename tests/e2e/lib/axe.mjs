// Quét khả năng tiếp cận bằng axe-core: nạp axe vào trang rồi chạy các bộ luật WCAG 2.0/2.1/2.2 mức A và AA.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const AXE_SRC = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** Trả về danh sách vi phạm gọn: { id, impact, help, nodes, sample }. */
export async function scan(page, { include, exclude = [] } = {}) {
  await page.evaluate(AXE_SRC);
  return page.evaluate(async (tags, include, exclude) => {
    const ctx = include || exclude.length ? { ...(include ? { include: [include] } : {}), ...(exclude.length ? { exclude: exclude.map((x) => [x]) } : {}) } : document;
    const r = await window.axe.run(ctx, { runOnly: { type: "tag", values: tags }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({
      id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
      sample: v.nodes.slice(0, 3).map((n) => ({ target: n.target.join(" "), html: n.html.slice(0, 140), why: (n.any[0] || n.all[0] || n.none[0] || {}).message?.slice(0, 200) })),
    }));
  }, TAGS, include ?? null, exclude);
}
