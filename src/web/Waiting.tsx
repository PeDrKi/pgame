import { useEffect, useState } from "react";

/** Ba chấm nhảy, báo hiệu "đang chờ". Chỉ dùng CSS nên rất nhẹ. */
export function Dots() {
  return (
    <span className="dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

const SHAPES = ["▲", "◆", "●", "■"]; // cùng 4 hình và 4 màu với đáp án A, B, C, D
// [vị trí ngang %, cỡ px, thời gian bay (giây), độ trễ (giây)]
const FLOATERS: [number, number, number, number][] = [
  [6, 34, 15, 0], [18, 22, 12, 3], [30, 40, 17, 6], [42, 26, 13, 1.5], [54, 36, 16, 8],
  [66, 24, 12, 4.5], [76, 42, 18, 2], [88, 28, 14, 7], [96, 20, 11, 9.5], [12, 30, 16, 10.5],
];

/**
 * Màn hình chờ của học sinh: hình A/B/C/D trôi nhẹ phía sau, lời chào, ba chấm nhảy, số người chơi và mẹo xoay vòng.
 * Chỉ dùng CSS (transform/opacity) nên nhẹ cho máy yếu và mạng yếu; tự tắt khi người dùng bật "giảm chuyển động".
 */
export function WaitingScreen({ nick, count, names, track, flat }: { nick: string; count: number; names: string[]; track: boolean; flat?: boolean }) {
  const tips = [
    ...(flat
      ? ["Phòng này tính điểm cố định: mỗi câu đúng được đúng số điểm của câu đó. Bằng điểm thì ai tốn ít thời gian hơn xếp trên.", "Hãy đọc kỹ rồi trả lời: nhanh hơn không được thêm điểm, chỉ để phân hạng khi bằng điểm."]
      : ["Trả lời đúng và nhanh sẽ được cộng điểm thưởng. Bằng điểm thì ai tốn ít thời gian hơn xếp trên.", "Điểm thưởng cho tốc độ và chuỗi đúng liên tiếp tùy theo cài đặt của giảng viên."]),
    "Mạng yếu cũng không sao: đáp án của bạn được giữ lại và tự gửi lại khi có mạng.",
    "Lỡ thoát trang? Mở lại liên kết là bạn vào lại đúng chỗ, điểm vẫn còn.",
    track ? "Giảng viên có thể thấy khi bạn rời màn hình làm bài, nên hãy giữ nguyên trang này." : "Chuẩn bị sẵn sàng: bạn sẽ chọn A, B, C hoặc D ngay trên điện thoại.",
  ];
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTip((i) => (i + 1) % tips.length), 6000);
    return () => clearInterval(t);
  }, [tips.length]);

  return (
    <div className="wait" role="status" aria-live="polite">
      <div className="wait-bg" aria-hidden="true">
        {FLOATERS.map(([x, size, dur, delay], i) => (
          <span key={i} className={`fl fl-${i % 4}`} style={{ left: `${x}%`, fontSize: size, animationDuration: `${dur}s`, animationDelay: `-${delay}s` }}>
            {SHAPES[i % 4]}
          </span>
        ))}
      </div>
      <div className="wait-body">
        <h1 className="wait-title">Đã vào phòng!</h1>
        {nick ? <div className="wait-hello">Xin chào, <strong>{nick}</strong> 👋</div> : null}
        <p className="wait-line">Chờ giảng viên bắt đầu<Dots /></p>
        <div className="wait-count">
          <span key={count} className="wait-num">{count}</span>
          <span className="muted">người chơi trong phòng</span>
        </div>
        {names.length > 0 ? (
          <ul className="wait-names" aria-label="Những người đang chờ trong phòng">
            {names.map((n) => (
              <li key={n} className={n.toLowerCase() === nick.toLowerCase() ? "me" : ""}>{n}{n.toLowerCase() === nick.toLowerCase() ? " (bạn)" : ""}</li>
            ))}
          </ul>
        ) : null}
        {count > names.length && names.length > 0 ? <p className="muted small">…và {count - names.length} bạn khác</p> : null}
        <p key={tip} className="wait-tip muted">💡 {tips[tip]}</p>
      </div>
    </div>
  );
}
