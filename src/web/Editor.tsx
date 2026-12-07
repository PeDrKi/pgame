import { useMemo, useState } from "react";
import { api } from "./api";
import { Icon } from "./icons";
import { importQuiz, sampleCsvBlob, SAMPLE_CSV, SAMPLE_MATH_CSV, MAX_QUESTIONS } from "./quizImport";
import { DropZone } from "./DropZone";
import { readQuizFile, titleFromFileName } from "./fileRead";
import { Rich } from "./Math";
import { cleanTags } from "../shared/text";
import { useHotkeys } from "./hotkeys";
import { Preview } from "./Preview";
import { FormEditor } from "./FormEditor";
import { textToDrafts } from "./formModel";

/** Đề đang soạn. `base` là nội dung lần lưu gần nhất, để biết có thay đổi chưa lưu hay không. */
export interface EditorState { id: string | null; title: string; category: string; tags: string[]; text: string; fileName: string; base: string }
export const snapshot = (title: string, text: string, category = "", tags: string[] = []) => `${title}\u0000${category}\u0000${tags.join("\u0001")}\u0000${text}`;
export const blankEditor = (category = ""): EditorState => ({ id: null, title: "", category, tags: [], text: "", fileName: "", base: snapshot("", "", category) });
export const isDirty = (e: EditorState) => snapshot(e.title, e.text, e.category, e.tags) !== e.base;

function downloadTemplate() {
  const url = URL.createObjectURL(sampleCsvBlob());
  const a = document.createElement("a");
  a.href = url;
  a.download = "mau-de-thi.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  hostKey: string;
  categories: string[];
  allTags: string[]; // thẻ đang có trong kho, để gợi ý
  state: EditorState;
  setState: (s: EditorState) => void;
  onClose: () => void;
  onCreateRoom: (d: { id: string | null; title: string; text: string }) => void;
}

/** Soạn đề: nhập từ Excel/CSV hoặc dán bảng tính, kiểm tra lỗi ngay, lưu vào kho hoặc tạo phòng luôn. */
export function Editor({ hostKey, categories, allTags, state, setState, onClose, onCreateRoom }: Props) {
  const { text, title, id, fileName, category, tags } = state;
  const [saved, setSaved] = useState("");
  const [err, setErr] = useState("");
  const [fileErr, setFileErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [mode, setMode] = useState<"table" | "form">(() => { try { return localStorage.getItem("quiz:editorMode") === "form" ? "form" : "table"; } catch { return "table"; } });
  const [modeErr, setModeErr] = useState("");
  const report = useMemo(() => importQuiz(text), [text]);
  const switchMode = (m: "table" | "form") => {
    if (m === mode) return;
    if (m === "form") {
      const r = textToDrafts(text);
      if (r.error) { setModeErr(`Chưa chuyển sang Biểu mẫu được: ${r.error} Hãy sửa ở dạng Bảng/CSV trước.`); return; }
    }
    setModeErr("");
    setMode(m);
    try { localStorage.setItem("quiz:editorMode", m); } catch { /* bỏ qua */ }
  };
  const ready = report.questions.length > 0 && report.errors.length === 0;
  const patch = (p: Partial<EditorState>) => { setSaved(""); setState({ ...state, ...p }); };

  /** Lưu vào kho; trả về id đề (hoặc null nếu lỗi). Nếu đề đã bị xóa khỏi kho thì lưu thành đề mới. */
  async function save(): Promise<string | null> {
    setErr(""); setSaved("");
    if (!ready) return null;
    setBusy(true);
    try {
      const body = { title: title.trim() || "Đề không tên", category: category.trim(), tags, questions: report.questions };
      let newId = id;
      if (id) {
        try {
          await api(`/api/quizzes/${id}`, hostKey, { method: "PUT", body });
        } catch (e) {
          if ((e as { status?: number }).status !== 404) throw e;
          newId = (await api<{ id: string }>("/api/quizzes", hostKey, { method: "POST", body })).id;
        }
      } else {
        newId = (await api<{ id: string }>("/api/quizzes", hostKey, { method: "POST", body })).id;
      }
      setState({ ...state, id: newId, base: snapshot(title, text, category, tags) });
      setSaved(id ? "Đã cập nhật đề trong kho." : "Đã lưu vào kho bộ đề.");
      return newId;
    } catch (e) {
      setErr((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveAndCreate() {
    const nid = await save();
    if (nid) onCreateRoom({ id: nid, title: title.trim() || "Đề không tên", text });
  }

  // Ctrl+S lưu (chặn luôn hộp thoại "Lưu trang" của trình duyệt), Ctrl+Enter lưu và tạo phòng; chạy cả khi đang gõ trong ô nhập
  useHotkeys({
    "ctrl+s": () => { if (!busy && ready) void save(); },
    "ctrl+enter": () => { if (busy || !ready) return false; void saveAndCreate(); },
  });

  async function openFile(files: File[]) {
    const f = files[0];
    if (!f) return;
    setFileErr("");
    try {
      const t = await readQuizFile(f);
      patch({ text: t, fileName: f.name, title: title.trim() ? title : titleFromFileName(f.name) });
    } catch (e) {
      setFileErr((e as Error).message);
    }
  }

  return (
    <>
      {previewing && ready ? <Preview title={title.trim() || "Đề không tên"} questions={report.questions} onClose={() => setPreviewing(false)} /> : null}
      <div className="phead">
        <div className="row" style={{ gap: 10 }}>
          <button className="btn sm ghost" onClick={onClose}><Icon name="back" size={18} /> Kho bộ đề</button>
          <div>
            <h1>{id ? "Sửa đề" : "Soạn đề mới"}</h1>
            <p className="muted">{id ? "Đề này đã có trong kho. Lưu để cập nhật." : "Điền đề rồi lưu vào kho để dùng lại nhiều lần."}</p>
          </div>
        </div>
      </div>

      <section className="panel">
        <div className="fields2">
          <label className="field">
            <span className="label">Tên đề</span>
            <input type="text" maxLength={120} value={title} onChange={(e) => patch({ title: e.target.value })} placeholder="Ví dụ: Toán 5 – Ôn tập chương 3" />
          </label>
          <label className="field">
            <span className="label">Danh mục (môn học)</span>
            <input type="text" list="quiz-categories" maxLength={40} value={category} onChange={(e) => patch({ category: e.target.value })} placeholder="Ví dụ: Toán, Tiếng Anh… (có thể để trống)" />
            <datalist id="quiz-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
        </div>
        <div className="field">
          <span className="label">Thẻ (chương, mức độ, kỳ thi…)</span>
          <TagInput value={tags} onChange={(t) => patch({ tags: t })} suggestions={allTags} />
          <span className="muted small">Gõ rồi bấm Enter hoặc dấu phẩy để thêm. Dùng để lọc và tìm đề trong kho. Tối đa 8 thẻ.</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Nội dung đề</h2>
          <div className="seg" role="group" aria-label="Cách soạn đề">
            <button type="button" className={mode === "table" ? "on" : ""} aria-pressed={mode === "table"} onClick={() => switchMode("table")}>Bảng / CSV</button>
            <button type="button" className={mode === "form" ? "on" : ""} aria-pressed={mode === "form"} onClick={() => switchMode("form")}>Biểu mẫu</button>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <a className="btn sm" href="/mau-de-thi.xlsx" download="mau-de-thi.xlsx"><Icon name="download" size={16} /> Mẫu Excel</a>
            <button className="btn sm" onClick={downloadTemplate}><Icon name="download" size={16} /> Mẫu CSV</button>
          </div>
        </div>
        <DropZone onFiles={(f) => void openFile(f)}>{fileName ? `Đang dùng file ${fileName}. Thả file khác để thay thế.` : "hoặc bấm để chọn file Excel (.xlsx) / CSV"}</DropZone>
        <p className="muted">Chưa có file? Tải file mẫu, điền câu hỏi rồi kéo thả vào đây. Hoặc dán thẳng các ô từ bảng tính vào khung bên dưới.</p>
        {mode === "table" ? (
          <label className="field">
            <span className="label">{fileName ? `Đọc từ file ${fileName} (có thể sửa trực tiếp)` : "Mỗi dòng một câu hỏi"}</span>
            <textarea value={text} onChange={(e) => patch({ text: e.target.value, fileName: "" })} spellCheck={false} aria-label="Nội dung đề" placeholder="Dán nội dung từ Excel / Google Sheets vào đây…" />
          </label>
        ) : (
          <FormEditor text={text} onText={(t) => patch({ text: t, fileName: "" })} />
        )}
        <div className="row">
          <button className="btn sm" onClick={() => patch({ text: SAMPLE_CSV, fileName: "" })}>Dùng đề mẫu</button>
          <button className="btn sm" onClick={() => patch({ text: SAMPLE_MATH_CSV, fileName: "" })} title="Đề mẫu có phân số, căn, lũy thừa...">Đề mẫu có công thức</button>
          {text.trim() ? <button className="btn sm ghost" onClick={() => patch({ text: "", fileName: "" })}>Xóa nội dung</button> : null}
        </div>

        {modeErr ? <p className="error" role="alert">{modeErr}</p> : null}
        {fileErr ? <p className="error" role="alert">{fileErr}</p> : null}
        <div role="status" aria-live="polite" data-testid="import-status">
          {report.errors.length === 0 && report.questions.length > 0 ? (
            <p className="okmsg"><Icon name="check" size={18} /> Đọc được {report.questions.length} câu hợp lệ</p>
          ) : null}
          {report.errors.length > 0 && mode === "form" ? (
            <p className="error">Còn {report.errors.length} câu chưa hợp lệ: sửa các câu được đánh dấu bên dưới rồi mới lưu được.</p>
          ) : null}
          {report.errors.length > 0 && mode === "table" ? (
            <div className="errbox">
              <p className="error">
                Có {report.errors.length} lỗi cần sửa
                {report.questions.length > 0 ? ` (${report.questions.length}/${report.total} câu đã hợp lệ)` : ""}:
              </p>
              <ul className="errlist">
                {report.errors.slice(0, 20).map((m, i) => <li key={i}>{m}</li>)}
              </ul>
              {report.errors.length > 20 ? <p className="muted">… và {report.errors.length - 20} lỗi khác.</p> : null}
            </div>
          ) : null}
          {text.trim() === "" ? <p className="muted">Chưa có nội dung đề.</p> : null}
        </div>

        {ready ? (
          <details className="fold">
            <summary>Xem trước {report.questions.length} câu</summary>
            <ol className="preview">
              {report.questions.map((q, i) => (
                <li key={i}>
                  <strong><Rich text={q.prompt} /></strong>
                  <div className="muted">
                    {q.options.map((o, k) => <span key={o.id}>{k ? " · " : ""}{o.id.toUpperCase()}. <Rich text={o.text} /></span>)} — đúng: {q.correct.map((c) => c.toUpperCase()).join(", ")} —{" "}
                    {q.timeLimitSec === null ? "không giới hạn" : `${q.timeLimitSec} giây`} — {q.points} điểm
                  </div>
                </li>
              ))}
            </ol>
          </details>
        ) : null}

        <details className="fold">
          <summary>Cách điền file</summary>
          <ul className="guide">
            <li>Dòng đầu là tiêu đề cột: <code>type, prompt, a, b, c, d, correct, time, points, explanation</code>. Mỗi dòng sau là một câu hỏi, tối đa {MAX_QUESTIONS} câu.</li>
            <li><code>prompt</code>: đề bài. <code>a</code>–<code>d</code>: các phương án, điền <strong>từ 2 đến 4</strong> ô (bỏ trống ô không dùng).</li>
            <li><code>type</code>: <code>single</code> (một đáp án đúng, mặc định) hoặc <code>multi</code> (nhiều đáp án đúng, chọn đủ mới được điểm).</li>
            <li><code>correct</code>: chữ cái đáp án đúng, ví dụ <code>b</code>; với <code>multi</code> viết cách nhau bằng <code>|</code>, ví dụ <code>a|c</code>.</li>
            <li><code>time</code>: số giây <strong>từ 10 trở lên</strong> (mặc định 20), hoặc <code>không giới hạn</code>.</li>
            <li><code>points</code>: điểm cơ bản 0–200 (mặc định 100). Mỗi câu đúng = điểm cơ bản + thưởng thời gian (tối đa +50% điểm cơ bản) + thưởng chuỗi đúng (+10 mỗi câu liên tiếp, tối đa +50).</li>
            <li>Tiêu đề cột tiếng Việt cũng được: <code>Đề bài, A, B, C, D, Đáp án đúng, Thời gian, Điểm, Giải thích</code>.</li>
            <li><strong>Công thức toán</strong>: viết kiểu LaTeX giữa hai dấu <code>$</code>, dùng được trong đề bài, đáp án và giải thích. Ví dụ <code>$\frac{"{"}1{"}"}{"{"}2{"}"}$</code>, <code>$x^2+1$</code>, <code>$\sqrt{"{"}x{"}"}$</code>. Công thức riêng dòng: <code>$$...$$</code>. Muốn in đúng dấu đô la thì viết <code>\$</code>. Nếu viết file CSV bằng tay và công thức có dấu phẩy thì đặt cả ô trong dấu nháy kép; dùng Excel (.xlsx) thì không cần.</li>
            <li>Dùng thẳng file <strong>.xlsx</strong> (chỉ đọc sheet đầu tiên) hoặc CSV. CSV: dấu phân cách <code>,</code> hoặc <code>;</code> đều được nhận. Google Sheets: <em>File → Tải xuống → .xlsx</em>.</li>
          </ul>
        </details>
      </section>

      <div className="actionbar">
        <div className="actionbar-in">
          <div className="grow">
            {err ? <span className="error" role="alert">{err}</span> : saved ? <span className="okmsg" role="status"><Icon name="check" size={18} /> {saved}</span> : <span className="muted">{ready ? `${report.questions.length} câu, sẵn sàng.` : "Cần có ít nhất một câu hợp lệ."}</span>}
          </div>
          <button className="btn" disabled={!ready} onClick={() => setPreviewing(true)} title="Làm thử đề như học sinh, không tạo phòng và không lưu gì"><Icon name="eye" size={16} /> Chạy thử</button>
          <button className="btn" disabled={busy || !ready} onClick={() => onCreateRoom({ id, title: title.trim() || "Đề không tên", text })} title="Tạo phòng ngay với đề này, không lưu vào kho">Chỉ tạo phòng</button>
          <button className="btn" disabled={busy || !ready} onClick={() => void save()}>{busy ? "Đang lưu…" : id ? "Cập nhật đề" : "Lưu vào kho"}</button>
          <button className="btn primary" disabled={busy || !ready} onClick={() => void saveAndCreate()}><Icon name="play" size={16} /> Lưu và tạo phòng <kbd className="kbd hkbtn" aria-hidden>Ctrl+Enter</kbd></button>
        </div>
      </div>
    </>
  );
}

/** Ô nhập thẻ: mỗi thẻ là một chip có nút ×; Enter, dấu phẩy hoặc rời ô thì thêm; Backspace khi ô trống thì bỏ thẻ cuối. */
function TagInput({ value, onChange, suggestions }: { value: string[]; onChange: (t: string[]) => void; suggestions: string[] }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw.split(/[,;\n]/);
    const next = cleanTags([...value, ...parts]);
    if (next && next.join("\u0001") !== value.join("\u0001")) onChange(next);
    setDraft("");
  };
  return (
    <div className="taginput">
      {value.map((t) => (
        <span key={t} className="chip tagchip">
          {t}
          <button type="button" aria-label={`Bỏ thẻ ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>×</button>
        </span>
      ))}
      <input
        type="text"
        list="quiz-tags"
        maxLength={30}
        value={draft}
        disabled={value.length >= 8}
        placeholder={value.length ? "" : "Ví dụ: Chương 3, Giữa kỳ"}
        aria-label="Thêm thẻ"
        onChange={(e) => (/[,;]/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); if (draft.trim()) add(draft); }
          else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => { if (draft.trim()) add(draft); }}
      />
      <datalist id="quiz-tags">{suggestions.filter((t) => !value.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
    </div>
  );
}
