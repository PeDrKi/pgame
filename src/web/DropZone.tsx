import { useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

export const QUIZ_FILE_ACCEPT = ".xlsx,.csv,.tsv,.txt,.json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

interface Props {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  compact?: boolean;
  children?: ReactNode;
}

/** Vùng kéo thả file đề vào (hoặc bấm để chọn file). */
export function DropZone({ onFiles, multiple, compact, children }: Props) {
  const [over, setOver] = useState(false);
  const depth = useRef(0); // dragenter/leave bắn cả khi đi qua phần tử con
  const take = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  return (
    <label
      className={`dropzone${over ? " over" : ""}${compact ? " compact" : ""}`}
      onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); take(e.dataTransfer.files); }}
    >
      <span className="dropzone-icon"><Icon name="upload" size={compact ? 22 : 28} /></span>
      <span className="dropzone-text">
        <strong>{over ? "Thả file vào đây" : "Kéo thả file đề vào đây"}</strong>
        <span className="muted">{children ?? "hoặc bấm để chọn file Excel (.xlsx) / CSV"}</span>
      </span>
      <input type="file" accept={QUIZ_FILE_ACCEPT} multiple={multiple} hidden onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
    </label>
  );
}
