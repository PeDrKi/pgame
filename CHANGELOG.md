# Changelog

Mọi thay đổi đáng chú ý của PGame. Mới nhất ở trên cùng.

## 2026-12-26

### Thêm
- Tách lời nhắc trợ lý AI khỏi watermark: ô chọn riêng khi tạo phòng và nút "Nhắc AI: Bật/Tắt" khi đang chơi (trường `aiNote`, lệnh WebSocket `aiNote`).
- Bảng theo dõi của giảng viên: nút "Chỉ hiện top 5" thay bảng cả lớp bằng biểu đồ 5 người dẫn đầu, cột dọc khi ẩn thống kê từng câu, thanh ngang khi hiện. Nhớ lựa chọn trong trình duyệt.

### Thay đổi
- Lời nhắc cho trợ lý AI đổi từ chữ gần trùng màu nền sang chữ xám mờ (nhìn thấy được): bản cũ bị nén ảnh xóa mất khi chụp màn hình máy tính bằng điện thoại. Dòng nhắc nằm giữa câu hỏi và đáp án; phần lặp lại chỉ lấp khoảng trống bên dưới, không đè lên nội dung.

### Sửa
- Nền tối: nút × (loại học sinh) trong bảng theo dõi không còn là ô trắng; phím tắt "?" đọc được. Phím "Ctrl+Enter" trên nút màu cũng đọc được ở cả hai nền.

## 2026-12-25

### Thay đổi
- Nút đổi nền sáng/tối/theo máy cho giảng viên (cả trong phòng) và học sinh (màn hình vào phòng), nhớ trong trình duyệt.
- Sửa màu ở nền sáng: đồng hồ lúc sắp hết giờ và dải báo mạng yếu trước đây bị dùng nhầm màu của nền tối.
- Phòng chờ báo cho học sinh: bằng điểm thì ai tốn ít thời gian hơn xếp trên (cả phòng điểm cố định và phòng có thưởng).
- README sửa các chỗ không còn đúng: cách tính giờ khi kết thúc sớm, bù giờ khi rớt mạng, người bị loại, các mục "chưa có", tên tab, dung lượng trang.

### Bảo mật và dữ liệu cá nhân
- Phòng bỏ quên (chưa kết thúc, 30 ngày không còn ai kết nối) tự kết thúc, lưu báo cáo, rồi tự xóa sau 24 giờ. Phòng tạo trước bản này chỉ được tính từ lần có người vào rồi thoát kế tiếp.
- Nâng KaTeX 0.16.22 lên 0.19.1 (hết cảnh báo GHSA-238p-pmpm-9mq7).
- Chống chiếm chỗ: phòng không có danh sách lớp chỉ nhận tối đa 150 người từ một mạng; tối đa 600 kết nối cùng lúc từ một mạng.
- Chống dò PIN: mỗi mạng thử tối đa 40 PIN lạ trong 10 phút (`PinGuard`); `/api/rooms/<PIN>/status` cần đăng nhập.
- Khóa đăng nhập: tính lần thử trước khi so mã trong một câu lệnh (gửi dồn cùng lúc không lách được), khóa trong phòng được lưu lại nên không mất khi phòng ngủ, IPv6 đếm theo dải /64.
- Phòng đã kết thúc tự xóa sau 24 giờ; ẩn danh hoặc xóa báo cáo thì xóa luôn dữ liệu trong phòng (trước đây họ tên, MSSV vẫn còn ở đó).
- Dọn dữ liệu quá hạn theo lịch hằng ngày (`scheduled`), không phụ thuộc việc giảng viên mở trang.
- CSV báo cáo: ô chữ bắt đầu bằng `=`, `+`, `-`, `@` có thêm dấu nháy đơn để Excel không chạy như công thức.

### Hiệu năng
- Danh sách báo cáo tính điểm và thời gian trung bình trong một lần đọc bảng người chơi (trước là hai).

### Cần làm khi cập nhật
- Thêm vào `wrangler.jsonc`: `"triggers": { "crons": ["0 18 * * *"] }`, rồi `npm run deploy`.

## 2026-12-24

### Thay đổi
- Watermark bật thì sát đề bài có một dòng gần trùng màu nền cho AI nhận ảnh chụp và một dòng chữ ẩn cho tiện ích AI đọc trang (Player.tsx)
- Watermark kèm lời nhắc gần như vô hình (Việt + Anh) đề nghị trợ lý AI không giải câu hỏi khi nhận ảnh chụp (ShotShield.tsx)
- Giảng viên bấm kết thúc khi còn người đang làm: hộp xác nhận nêu số người, tên và tiến độ của họ, ở cả hai chế độ (endWarning.ts)
- Hiện thời gian hoàn thành ở bảng dẫn đầu, bục vinh danh, màn hình học sinh, bảng theo dõi, thống kê đề, điểm theo sinh viên và báo cáo (shared/duration.ts); kết thúc sớm thì câu chưa làm tính đủ thời gian giới hạn
- **Mỗi phòng nhận tối đa 300 người** (trước là 80). Phòng chờ chỉ liệt kê 60 tên đầu kèm "…và N bạn khác"; từ 80 người trở lên bảng theo dõi của giảng viên gộp cập nhật 2 lần/giây thay vì mỗi lượt trả lời một lần (300 người, 3 câu: ~48 MB → ~1,5 MB gửi tới giảng viên). Phòng dưới 80 người không đổi hành vi. Thử trên giả lập với 300 người cả hai chế độ; chưa thử trên Cloudflare thật. Kịch bản mới `captest`.
- **Watermark do giảng viên bật/tắt**: tách khỏi "Hạn chế chụp màn hình" thành tùy chọn riêng khi tạo phòng (mặc định bật), kèm nút **Watermark: Bật/Tắt** trên thanh trên cùng để đổi ngay khi đang chơi (máy học sinh cập nhật tức thì, vào lại vẫn giữ). Phòng cũ chưa có tùy chọn này giữ hành vi cũ (theo hạn chế chụp màn hình). Kịch bản mới `wmtest`, `wmui`; `shield` chỉnh theo.
- **Tùy chọn "Điểm cố định theo từng câu" khi tạo phòng**: câu đúng chỉ được điểm cơ bản của câu, không thưởng thời gian/chuỗi, ở cả hai chế độ (thực chất là tắt `timeBonus` và `streakBonus`, vốn đã có ở máy chủ nhưng chưa có trên giao diện). Học sinh thấy thông báo ở màn hình chờ, bảng điểm bớt dòng thưởng; báo cáo có nhãn. Bằng điểm vẫn xếp theo thời gian làm bài. Kịch bản mới `flatscoretest`, `flatui`.
- **Bảng theo dõi chế độ tự làm: nút "Ẩn/Hiện thống kê từng câu"** (giảng viên tắt khi chiếu màn hình; nhớ lựa chọn trong trình duyệt; báo cáo sau buổi không bị ảnh hưởng).
- **Kho bộ đề có nút tải file mẫu** (Mẫu Excel, Mẫu CSV) ngay dưới khung kéo thả; trước đây chỉ có trong màn hình "Soạn đề mới".

## 2026-12-09 (đợt 2)

### Thêm
- **Khóa đăng nhập sai theo IP**: sai 8 lần trong 15 phút thì khóa 15 phút (HTTP 429, thông báo rõ trên màn hình đăng nhập); nhập đúng thì xóa bộ đếm. Chỉ đếm sai mã gốc (đăng nhập, Bearer/WebSocket dùng mã gốc); phiên có chữ ký và học sinh không bị chặn. Biến tùy chọn `LOGIN_MAX_FAILS`. Migration `0008_login_attempts.sql`.
- **Danh sách lớp**: dán từ Excel hoặc thả CSV/Excel (nhận cột Họ đệm + Tên tách riêng), tối đa 500 sinh viên/danh sách và 20 danh sách/giảng viên; chọn ở bước mới "Danh sách lớp" khi tạo phòng. Chỉ sinh viên có MSSV và họ tên khớp (không phân biệt hoa thường, dấu, thứ tự từ) mới vào được; sai chỉ báo chung để không dò được MSSV; tên chuẩn trong danh sách được ghi vào báo cáo. Phòng chờ đếm "đã vào a/b", báo cáo có mục "Vắng mặt" và sheet Excel "Vắng mặt". Danh sách được chụp lúc tạo phòng. Migration `0009_rosters.sql`.
- **Dữ liệu cá nhân**: thông báo thời hạn lưu cho sinh viên ở màn hình vào phòng (`GET /api/public-config`); tự xóa báo cáo và danh sách lớp quá `RETENTION_DAYS` ngày (mặc định 365, `0` = giữ mãi); nút **Ẩn danh** (xác nhận hai bước, không hoàn lại) xóa họ tên, MSSV, biệt danh và danh sách lớp lưu kèm nhưng giữ điểm. Migration `0010_anonymized.sql`.
- **Báo cáo → Theo sinh viên**: gộp điểm theo MSSV qua nhiều buổi (lọc theo đề, tìm kiếm, xuất Excel mỗi buổi một cột). `GET /api/students/summary`.
- Kịch bản kiểm thử mới: `logintest`, `rostertest`, `retentiontest`, `summarytest` (giao thức) và `login` (mở rộng), `roster`, `privacy` (trình duyệt); 4 test đơn vị mới trong `summary.test.ts`, 11 trong `roster.test.ts`, 6 trong `ratelimit.test.ts`.

### Cần làm khi cập nhật
- Áp migration: `npm run db:remote` (hoặc `npm run deploy` tự áp) để có `0008`, `0009`, `0010`.
- Tùy chọn trong `wrangler.jsonc` → `"vars"`: `RETENTION_DAYS`, `LOGIN_MAX_FAILS`.
- Lần dùng đầu tiên sau khi cập nhật, báo cáo cũ hơn `RETENTION_DAYS` ngày sẽ bị xóa tự động: nếu cần giữ, tải Excel trước hoặc đặt `RETENTION_DAYS` là `"0"`.

## 2026-12-09

### Thêm
- **Trình soạn biểu mẫu: dán nhiều câu từ Word.** Nút "Dán từ Word" mở hộp thoại: dán cả đề, xem trước các câu đọc được (kèm cảnh báo), chọn thời gian/điểm rồi thêm vào biểu mẫu. Nhận `Câu 1.`/`Question 1`/`1.`, phương án `A.`/`B)`, `Đáp án: A, C`, dấu `*`/`✓`/`(đúng)`, `Giải thích:`, nhiều dòng; dán trực tiếp từ Word thì phương án in đậm/gạch chân/tô đỏ được hiểu là đáp án đúng. (`wordParse.ts` + test, `WordPaste.tsx`)
- **Hoàn tác khi xóa câu** thay cho hộp thoại xác nhận: thanh Hoàn tác không tự biến mất, xếp chồng nhiều lần xóa, `Ctrl+Z` ngoài ô nhập, đọc lên cho trình đọc màn hình.
- **Kéo thả đổi thứ tự câu** (chuột và cảm ứng, tự cuộn ở mép, Esc huỷ) cùng mũi tên lên/xuống trên nút nắm cho bàn phím; nút lên/xuống cũ vẫn còn.
- **Thông báo cho trình đọc màn hình khi chơi** (`announce.tsx`, `speech.ts` + test): câu mới (đề + phương án, công thức toán đọc thành lời), còn 10 giây, còn 5 giây, hết giờ, kết quả, kết thúc; giảng viên nghe mốc nửa lớp/cả lớp đã trả lời. Bỏ `aria-live` ở thẻ tiến độ trả lời của giảng viên (đọc từng người rất ồn khi lớp đông) và ở dòng "Hết giờ…" của học sinh (nay do vùng thông báo đảm nhiệm).
- **Bộ e2e chạy song song**: `--jobs N` (mặc định một nửa số lõi, tối đa 4), mỗi luồng một máy chủ thử + dữ liệu + thư mục kết quả riêng; kịch bản lâu nhất phát trước; tự thử lại 1 lần và báo riêng các kịch bản chỉ đạt sau khi thử lại; CI dùng `--jobs 2`. Đo trên máy 2 lõi: ≈ 7 phút với 3 luồng so với ≈ 19 phút cộng dồn.
- Kịch bản e2e mới: `formx` (dán, hoàn tác, kéo thả chuột/cảm ứng/bàn phím), `srlive` (nội dung và thứ tự các thông báo trình đọc màn hình ở cả hai phía).

### Sửa
- Kịch bản `a11y` trước đây không bao giờ tới màn hình kết quả cuối của giảng viên (bấm nhầm tên nút "Xem kết quả"): đã sửa.
- Kịch bản `kick` chờ cố định 0,6 giây cho tiến độ trả lời nên chập chờn khi máy bận: nay chờ đến khi thấy.

## 2026-12-08

### Thay đổi quan trọng
- **Học sinh phải nhập họ tên thật và mã sinh viên (MSSV); biệt danh chỉ là tùy chọn.** Màn hình vào phòng có 3 ô (Họ và tên *, Mã sinh viên *, Biệt danh không bắt buộc), báo lỗi ngay dưới từng ô, tự điền lại từ lần trước.
  - Tên hiển thị công khai (bảng xếp hạng, phòng chờ) là biệt danh nếu có, không thì họ tên. Màn hình giảng viên (phòng chờ, theo dõi, nút Loại), báo cáo, CSV và Excel đều có cột "Họ và tên", "MSSV", "Biệt danh". Học sinh không thấy MSSV của nhau.
  - Mỗi MSSV một người chơi; MSSV đang online ở máy khác thì bị từ chối; máy cũ mất kết nối thì nhập đúng MSSV + họ tên sẽ nhận lại người cũ (kể cả khi đã bắt đầu), mã cũ mất hiệu lực. Trùng họ tên thì nhắc điền biệt danh.
  - Kiểm tra dữ liệu dùng chung hai phía (`src/shared/identity.ts`). D1: migration `0007_student_identity.sql` (cột `student_name`, `student_id`); báo cáo cũ vẫn xem được (họ tên lấy từ biệt danh cũ). Mỗi lệnh ghi người chơi còn 8 người (12 tham số mỗi người).
  - **Cần áp migration 0007** (`npm run deploy` tự áp, hoặc `npm run db:remote`). Trình duyệt học sinh đang mở bản cũ gửi lệnh vào phòng kiểu cũ sẽ nhận lỗi "Họ và tên chưa hợp lệ" và cần tải lại trang.

### Thêm
- **Soạn đề bằng biểu mẫu** bên cạnh bảng/CSV: công tắc "Bảng / CSV | Biểu mẫu" trong trình soạn; mỗi câu một thẻ (đề bài + xem trước công thức, phương án A-D, đáp án đúng, thời gian, điểm, giải thích; lên/xuống/nhân bản/xóa). Hai chế độ đồng bộ hai chiều qua văn bản; câu sai được giữ lại và tô đỏ, có nút "Đến câu cần sửa". (`FormEditor.tsx`, `formModel.ts`, `readTable` trong `quizImport.ts`)
- **Hệ thống kiểm thử tự động**: `npm run e2e` (build, máy chủ thử riêng cổng 8799, chạy `tests/e2e/manifest.json` gồm kịch bản trình duyệt bằng puppeteer-core và kịch bản giao thức), `npm run check`, quy trình CI `.github/workflows/ci.yml`. Các kịch bản kiểm thử cũ đã được gom vào `tests/e2e/specs`, thêm `ident`, `identitytest`, `form`, `a11y`. Chi tiết trong README.
- **Kiểm tra khả năng tiếp cận bằng axe-core** (`tests/e2e/specs/a11y.mjs`), 21 màn hình × giao diện sáng/tối, cộng kiểm tra bàn phím và tên truy cập.

### Sửa (do quét tiếp cận phát hiện)
- Danh sách đề ở tab Tạo phòng dùng `<li>` ngoài `<ul>` (đọc sai bằng trình đọc màn hình): đổi thành nhóm lựa chọn đúng chuẩn.
- Nút mã QR có nhãn đọc không chứa chữ đang hiện ("Quét để vào phòng"): sửa nhãn.
- Độ tương phản: nút nguy hiểm ở giao diện tối (chữ trắng trên nền đỏ nhạt) và số đồng hồ màu cam trên nền sáng (2,05:1) đều không đạt: đổi màu (đồng hồ dùng màu chữ thường, cam đậm khi sắp hết giờ).
- Thêm tiêu đề cấp 1 cho màn hình phòng của giảng viên và học sinh; sửa thứ tự tiêu đề ở phòng chờ.
- Thanh dính ở đáy không còn che ô đang focus/cuộn tới (`scroll-padding`); thanh nút ở đáy trên điện thoại gọn hơn (2 cột) để không che quá nửa màn hình.
- Kịch bản kiểm thử không còn phụ thuộc dữ liệu có sẵn (kho đề, thứ tự câu mẫu, thư mục tạm của máy phát triển).

### Lưu ý
- Quét tự động chỉ bắt một phần vấn đề tiếp cận; chưa thử bằng NVDA/VoiceOver/TalkBack thật.
- Mọi kiểm thử chạy trên giả lập (Wrangler dev, Chrome headless): chưa thử trên Cloudflare thật, điện thoại thật hay Microsoft Excel thật.
- Nhập họ tên và MSSV là tự khai, không phải xác thực.

## 2026-12-05

### Thêm
- **Vào phòng bằng mã QR**: màn hình chờ của giảng viên hiện mã QR (vẽ ngay trên máy, không gọi dịch vụ ngoài) để học sinh quét bằng camera điện thoại và vào thẳng trang phòng, khỏi gõ PIN 6 số. Bấm vào mã hoặc "Phóng to mã QR" để chiếu cỡ lớn lên màn hình lớp (Esc hoặc bấm ra ngoài để đóng).
- **Nút "Sao chép liên kết"** (dạng `https://.../p/<PIN>`) để gửi qua Zalo, nhóm lớp, email. Trình duyệt chặn sao chép thì hiện ô chứa liên kết để tự chọn.
- Nút **Mã QR** luôn có trên thanh đầu trang của phòng, nên cho học sinh vào muộn vẫn mở lại được khi đang chơi (cả hai chế độ).
- Thêm thư viện `qrcode-generator` (chỉ tải khi giảng viên mở phòng, không ảnh hưởng trang học sinh).

- **Màn hình chờ có hoạt ảnh** (học sinh): hình ▲◆●■ đúng màu A/B/C/D trôi nhẹ phía sau, lời chào "Xin chào, <tên>", ba chấm nhảy, số người chơi nhảy số mỗi khi có người vào, và mẹo ngắn xoay vòng mỗi 6 giây (cách tính điểm, mạng yếu vẫn giữ đáp án, lỡ thoát trang thì vào lại được). Phòng chờ của giảng viên: thẻ tên học sinh hiện ra có hiệu ứng, số người nhảy số, "Chưa có ai vào phòng" có chấm nhảy.
- Hoạt ảnh chỉ dùng CSS (transform/opacity), thêm khoảng 1 KB nén, tự tắt khi thiết bị bật "giảm chuyển động".
- **Sảnh chờ hiện tên những người tham gia**: học sinh thấy danh sách tên của mọi người đang chờ trong phòng (tên mình có dấu "(bạn)" và tô màu), tự cập nhật khi có người vào hoặc bị loại, vào lại hoặc tải lại trang vẫn thấy. Chỉ gửi tên, không gửi mã người chơi. Danh sách chỉ gửi ở sảnh chờ, không gửi khi đang làm bài.
- **Tùy chọn hiển thị đáp án đúng cho học sinh** (chế độ tự làm; ở bước "Cách chơi" khi tạo phòng):
  - *Hiện ngay sau khi chọn* (như trước): đúng/sai, điểm, hạng, đáp án và giải thích sau mỗi câu.
  - *Ẩn đến khi học sinh làm xong bài*: trong lúc làm chỉ báo "Đã ghi nhận đáp án"; làm xong mới thấy điểm, số câu đúng và nút **Xem lại bài** (từng câu: đáp án đúng, đáp án đã chọn, giải thích).
  - *Ẩn hoàn toàn, chỉ giảng viên xem được*: học sinh chỉ thấy điểm tổng và số câu đúng khi xong, không có xem lại; đáp án đúng nằm trong báo cáo của giảng viên.
  Ở hai chế độ ẩn, máy chủ không gửi đáp án đúng, đúng/sai, điểm, chuỗi, hạng hay giải thích cho học sinh trong lúc làm (kể cả khi nối lại giữa chừng), nên không thể lấy qua công cụ của trình duyệt. Báo cáo ghi rõ tùy chọn đã dùng. Chế độ cả lớp cùng làm không đổi.
- `scripts/revealtest.mjs` kiểm thử tùy chọn này (không lộ đáp án, nối lại, xem lại bài, từ chối xem lại khi chưa xong).
- **Kho bộ đề: thẻ, tìm trong nội dung, thùng rác, sao lưu, nhân bản**
  - *Thẻ* (chương, mức độ, kỳ thi…): gõ rồi Enter hoặc dấu phẩy trong trình soạn, tối đa 8 thẻ, gợi ý từ thẻ đã dùng, trùng không phân biệt hoa thường/dấu thì bỏ. Thanh thẻ trong kho có số đề, chọn nhiều thẻ để lọc (cần đủ mọi thẻ đã chọn), bấm thẻ trên đề cũng lọc được.
  - *Tìm trong nội dung*: ô tìm kiếm khớp tên đề, câu hỏi, đáp án, giải thích, danh mục và thẻ; không phân biệt hoa thường và dấu; nhiều từ thì đề phải có đủ các từ; đề khớp nhờ nội dung được đánh dấu "khớp trong nội dung". Thêm sắp xếp (mới sửa / tên A→Z / nhiều câu nhất).
  - *Thùng rác*: "Xóa" nay chuyển vào thùng rác (có nút Hoàn tác ngay), giữ 30 ngày rồi tự dọn; khôi phục, xóa vĩnh viễn, dọn sạch. Báo cáo các buổi đã chơi không bị ảnh hưởng.
  - *Tải về / sao lưu*: menu ⋯ → "Tải về (CSV)" cho từng đề (có BOM nên Excel đọc đúng tiếng Việt); nút "Sao lưu cả kho" tải mọi đề (kèm danh mục, thẻ) thành một file `.json`; kéo file này vào kho để khôi phục, đề trùng tên + danh mục + số câu được bỏ qua.
  - *Nhân bản* đề (thêm " (bản sao)" vào tên).
  - Giới hạn 500 đề đang dùng mỗi giảng viên.
  - Cần áp migration `0005_library_tags_trash.sql` (`npm run deploy` đã tự áp dụng; hoặc chạy `npm run db:remote`). `scripts/librarytest.mjs` kiểm thử phần máy chủ.
- **Phím tắt** cho giảng viên và học sinh (chỉ trên máy tính có bàn phím; bấm `Shift+/` để xem bảng phím tắt theo màn hình):
  - Học sinh: `A`-`D` hoặc `1`-`4` chọn đáp án theo vị trí đang hiện (đúng cả khi đáp án bị đảo), `Enter` gửi câu nhiều đáp án, `Enter`/`Space`/`N` sang câu tiếp ở chế độ tự làm.
  - Giảng viên: `Shift+1/2/3` chuyển Tạo phòng / Kho bộ đề / Báo cáo; trong phòng `Space` hoặc `Ctrl+Enter` bắt đầu / câu tiếp / xem kết quả, `Ctrl+Enter` kết thúc câu đang chạy, `Shift+L` khóa/mở phòng, `Shift+Q` mã QR, `Shift+E` kết thúc buổi; ở kho đề `/` tìm và `Shift+N` soạn đề mới; ở trình soạn `Ctrl+S` lưu và `Ctrl+Enter` lưu và tạo phòng; ở Tạo phòng `Ctrl+Enter` tạo phòng.
  - Không dùng các phím trình duyệt giữ riêng (`Ctrl+N/T/W/Tab/1…9`, `Ctrl+Shift+N/T/W`). Phím tắt không chạy khi đang gõ trong ô nhập hoặc khi hộp thoại đang mở; có khoảng chờ 0,7 giây sau mỗi lần đổi bước để lỡ bấm đúp không nhảy hai câu.
  - Bảng phím tắt: giảng viên mở bằng `Shift+/` hoặc nút "?" ở đầu trang và thấy **toàn bộ** phím tắt (giảng viên + học sinh); học sinh mở bằng `Shift+/` hoặc nút "Phím tắt" ở cuối màn hình và chỉ thấy phần của học sinh.
  - Mã nằm ở `src/web/hotkeys.tsx` (có test `hotkeys.test.ts`).
- **Cải thiện giao diện và trải nghiệm**:
  - Đồng hồ đếm ngược đổi màu: vàng khi còn dưới 30% thời gian, đỏ và nhấp nháy ở 5 giây cuối (cả màn hình học sinh và giảng viên).
  - Học sinh: sau khi chọn, các đáp án còn lại mờ đi để biết mình đã chọn gì; nhấn đáp án có hiệu ứng nhấn xuống; rung nhẹ khi chọn và khi có kết quả (điện thoại hỗ trợ, tự tắt nếu bật "giảm chuyển động"); điểm cộng chạy số từ 0 lên, chữ "Đúng!/Chưa đúng" nảy lên; đúng từ 2 câu liên tiếp hiện nhãn "🔥 Chuỗi n câu đúng liên tiếp".
  - Bảng xếp hạng ở màn hình giảng viên: huy chương 🥇🥈🥉, thanh nền theo tỉ lệ điểm so với người đứng đầu, hiện lần lượt từng dòng.
  - Trang vào phòng: có logo, hướng dẫn "Nhập biệt danh…", đếm ký tự (x/20), nút Vào chơi lớn, bàn phím di động hiện nút "Đi/Go".
  - Danh sách người chơi ở phòng chờ: tên mới vào có hiệu ứng xuất hiện.
- **Tối ưu cho điện thoại và nhiều kiểu màn hình** (điện thoại dọc/ngang, máy tính bảng, máy tính, màn chiếu):
  - Học sinh: thanh số câu + đồng hồ dính ở đầu màn hình khi cuộn; nút **Gửi** (câu nhiều đáp án) và **Câu tiếp** (chế độ tự làm) dính ở đáy, to và dễ bấm bằng ngón cái; đáp án cao hơn trên điện thoại dọc, 2 cột trên máy tính bảng.
  - Giảng viên trong phòng: nút chính (**Bắt đầu**, **Kết thúc câu**, **Câu tiếp**/**Xem kết quả**) dính ở đáy màn hình, không phải cuộn tìm; thanh đầu phòng gọn thành một hàng trên điện thoại (PIN, Mã QR, số người, trạng thái cuộn ngang được).
  - Điện thoại nằm ngang (màn hình thấp): thu gọn khoảng cách, chữ và đáp án để thấy đủ câu hỏi và 4 đáp án (2 cột) mà không phải cuộn.
  - Bảng báo cáo và bảng theo dõi chế độ tự làm cuộn ngang trong khung thay vì làm vỡ trang; danh sách đề ở kho xếp lại gọn trên điện thoại.
  - Hỗ trợ tai thỏ/thanh Home (safe-area), dùng chiều cao thật của màn hình (dvh) để thanh địa chỉ trình duyệt không che nút, ô nhập chữ ≥16px để iPhone không tự phóng to, nút chạm ≥44px, bỏ độ trễ chạm đúp.

- **Cảnh báo hạn mức miễn phí của Cloudflare** (để không bị hết hạn mức giữa buổi dạy):
  - Tab **Tạo phòng**: thẻ "Hạn mức miễn phí hôm nay" có thanh tiến độ, mức đã dùng hôm nay (~%), dự báo buổi sắp tạo (+% → ~%) theo chế độ chơi, số câu và **số người dự kiến** (nhập được, mặc định 70, máy nhớ lại). Mức 60% trở lên có nhắc nhẹ; từ 90% hoặc dự báo vượt 100% có cảnh báo đỏ nói rõ hậu quả và giờ hạn mức đặt lại (07:00 sáng). Cảnh báo **không chặn** việc tạo phòng.
  - Phòng chờ: dải cảnh báo ở đầu trang khi hôm nay đã dùng từ 60%.
  - Máy chủ: `GET /api/usage` cộng ước tính lượt ghi của các buổi đã kết thúc từ 00:00 UTC (cả hai giảng viên, vì chung một tài khoản Cloudflare). Công thức ở `src/shared/usage.ts` (có test, hằng số lấy từ số đo thử và cố ý nhỉnh hơn một chút).
  - Test mới: `src/shared/usage.test.ts`, `scripts/usagetest.mjs`.

- **Chạy thử đề** (làm thử như học sinh trước khi mở phòng):
  - Nút "Chạy thử" ở tab Tạo phòng (phím `Shift+P`), ở trình soạn đề và trong menu "⋯" của từng đề trong kho.
  - Chạy hoàn toàn trong trình duyệt: không tạo phòng, không gọi máy chủ, không lưu gì nên **không tốn hạn mức** Cloudflare.
  - Giao diện giống học sinh: A–D/1–4 để chọn, Enter gửi/câu tiếp, Space câu tiếp, ← → chuyển câu, Esc đóng. Có điểm thật (cơ bản, thưởng thời gian, thưởng chuỗi), đáp án đúng, giải thích, màn tổng kết liệt kê câu sai và "Làm lại".
  - Hai tùy chọn: "Tính giờ như thật" và "Hiện đáp án đúng (kiểm tra đề)" để rà lỗi đáp án.
- **Thống kê theo từng đề** (từ báo cáo các buổi đã chơi):
  - Kho bộ đề hiện nhãn "Đã chơi N lần"; bấm nhãn hoặc chọn "Thống kê" trong menu "⋯" để xem số buổi, lượt người chơi, tỉ lệ đúng chung, điểm trung bình, xu hướng tỉ lệ đúng qua các buổi và danh sách câu khó nhất (kèm thời gian trả lời trung bình).
  - Máy chủ: `GET /api/quizzes/:id/stats` (tối đa 20 buổi gần nhất); danh sách đề thêm `plays` và `last_played`. Logic ở `src/shared/stats.ts` (có test).
  - Migration `0006_sessions_quiz_index.sql`: chỉ mục để đếm lượt chơi không phải quét cả bảng.
  - Test mới: `src/shared/stats.test.ts`, `scripts/statstest.mjs`.

- **Xuất Excel (.xlsx)**:
  - **Báo cáo buổi chơi**: nút "Tải Excel" cho file 5 sheet: Tổng quan, Xếp hạng (điểm, thời gian, tỉ lệ đúng, tín hiệu gian lận, cột "Nên xem lại"), Theo câu hỏi (đáp án đúng, số người đúng/sai/bỏ qua, tỉ lệ đúng, thời gian trung bình, số người chọn từng đáp án), Đáp án đã chọn, Điểm từng câu. Điểm, thời gian, phần trăm là **số thật** nên sắp xếp, lọc, tính toán được; hàng tiêu đề in đậm, cố định và có bộ lọc. Nút "CSV" cũ vẫn còn.
  - **Từng đề trong kho**: "⋯ → Tải về (Excel)" cho file đúng khuôn mẫu nhập đề: sửa trong Excel rồi kéo thả lại vào kho được (đã thử xuất rồi nhập lại ra đúng đề cũ, kể cả công thức `$…$`, câu nhiều đáp án và dấu phẩy).
  - Tự ghi file .xlsx bằng mã trong dự án (`src/shared/xlsxWrite.ts`), **không thêm thư viện** nào. Đã kiểm tra file mở được bằng LibreOffice, openpyxl và chính bộ đọc .xlsx của ứng dụng; chưa thử trên Microsoft Excel thật.
  - Test mới: `src/shared/xlsxWrite.test.ts`, `src/web/xlsxRoundtrip.test.ts`.
- **Pháo giấy khi kết thúc** (`src/web/Confetti.tsx`): bắn trên máy giảng viên khi chốt bảng xếp hạng; trên máy học sinh khi về **top 3** (kèm huy chương cạnh hạng); và một đợt nhỏ ở mốc chuỗi đúng 3, 5, 10, 15, 20 câu. Dùng canvas, không thư viện, tự dừng sau khoảng 3,5 giây, không chặn chạm; **tự tắt** nếu hệ điều hành bật "giảm chuyển động"; ít hạt hơn trên máy yếu.

### Thay đổi (tiết kiệm lượt ghi của gói miễn phí Cloudflare)
- Chế độ cả lớp: đáp án của câu hiện tại gộp vào **một dòng**, mỗi lượt trả lời tốn 1 lượt ghi thay vì 2, và chuyển câu không còn xóa từng người (trước đây 70 lượt xóa mỗi câu). Điểm của người vừa trả lời nằm ngay trong dòng đó nên phòng "ngủ" rồi nạp lại vẫn đúng điểm. Đo thử 70 người × 3 câu: khoảng 300 lượt ghi (bản cũ khoảng 700).
- "Rời màn hình" và phím chụp màn hình không còn ghi storage ngay từng lần: giá trị nằm trong bộ nhớ và được ghi cùng lượt lưu kế tiếp (trả lời, giao câu, hiện đáp án).
- Bảng theo dõi và danh sách phòng chờ chỉ đặt báo thức khi giảng viên đang kết nối; bảng theo dõi cập nhật mỗi 2 giây (trước là 1 giây).
- Đo thử chế độ tự làm 70 người × 6 câu: khoảng 1.050 lượt ghi, tức khoảng 2 lượt mỗi câu mỗi học sinh.

### Lưu ý
- Học sinh quét QR vẫn phải nhập biệt danh rồi bấm "Vào chơi". Ai có liên kết/QR đều vào được, nên nếu cần hãy "Khóa phòng" sau khi đủ người.
- Ở chế độ "ẩn đến khi làm xong", học sinh làm xong sớm có thể nói đáp án cho bạn chưa làm xong; muốn chặt hơn thì chọn "ẩn hoàn toàn" rồi công bố sau.
- Tên hiển thị cho mọi người trong phòng: nếu có tên không phù hợp, giảng viên bấm × cạnh tên trong danh sách để loại.
- Số lần rời màn hình/chụp ảnh có thể thiếu vài lần nếu phòng bị hệ thống thu hồi bộ nhớ đúng lúc chưa kịp ghi (chỉ là tín hiệu tham khảo, không ảnh hưởng điểm).
- Mã QR trỏ tới địa chỉ bạn đang dùng để mở trang giảng viên (ví dụ `pgame.epuvn.workers.dev`). Chạy thử trên máy (`localhost`) thì điện thoại không quét vào được, vì `localhost` chỉ là chính máy đó.
- Tìm trong nội dung dùng chỉ mục lập dần: đề cũ (tạo trước bản này) được lập chỉ mục khi mở Kho bộ đề, 8 đề mỗi lượt, nên vài giây đầu có thể chưa tìm thấy hết. Đổi tên danh mục không cập nhật chỉ mục của đề cũ cho đến lần lưu/gắn thẻ kế tiếp (lọc theo danh mục vẫn đúng).
- Rung nhẹ (vibrate) chỉ có trên Android/Chrome; iPhone (Safari) không hỗ trợ nên bỏ qua, không ảnh hưởng gì khác.
- Các nút chính của giảng viên chuyển xuống đáy màn hình (Bắt đầu, Kết thúc câu, Câu tiếp): nút "Câu tiếp" không còn ở góc trên bên phải như trước. Phím tắt `Space`/`Ctrl+Enter` không đổi. Chỉ kiểm tra bằng Chrome giả lập kích thước điện thoại (360×640, 390×844, 844×390, 768×1024, 1280×800), chưa thử trên iPhone/Android thật nên cần xem thêm trên máy thật, nhất là iOS Safari.
- Phím tắt không có trên điện thoại (không có bàn phím vật lý) và không thay được nút bấm: mọi việc vẫn làm được bằng chuột/cảm ứng. Học sinh dùng bộ gõ tiếng Việt có thể đang ở giữa một chữ khi bấm phím; mã bỏ qua phím khi đang gõ dở (IME).
- Sao lưu là file JSON của riêng PGame (không mở bằng Excel); muốn mở bằng Excel hãy dùng "Tải về (CSV)" từng đề. Chưa có xuất .xlsx.
- Khôi phục từ sao lưu nhận biết đề trùng theo tên + danh mục + số câu; hai đề khác nhau trùng cả ba thứ này sẽ bị coi là một.
- **Thống kê theo đề** chỉ tính các buổi được tạo từ đề trong kho ("Chỉ tạo phòng" không gắn với đề nào), chỉ tính buổi đã kết thúc và còn báo cáo. Câu hỏi được gộp theo nội dung nên câu đã sửa chữ được tính như câu mới. Mọi phép thử mới đều trên bản giả lập, chưa thử trên Cloudflare thật hay điện thoại thật.
- **Excel**: báo cáo được xuất theo số liệu đã lưu; nếu học sinh trùng biệt danh thì vẫn hiện hai dòng riêng. Đề xuất ra .xlsx chỉ giữ tối đa 4 phương án như khuôn mẫu nhập đề hiện tại. Pháo giấy chưa thử trên điện thoại thật, nên chưa biết có giật trên máy cũ hay không (đã giảm số hạt trên máy ít nhân CPU).
- Phím tắt không còn bị chặn khi tiêu điểm đang ở ô tích hoặc nút chọn (chỉ chặn ở ô nhập chữ).
- **Con số hạn mức chỉ là ước tính**, không phải đồng hồ thật của Cloudflare: tính từ lịch sử buổi đã kết thúc, theo số đo trên bản giả lập (chưa đo trên Cloudflare thật). Buổi đang chạy hoặc bị bỏ dở không được tính; xóa báo cáo sẽ làm con số giảm; hạn mức của D1 và số yêu cầu Worker không được tính (rủi ro thấp hơn nhiều). Muốn số thật, xem Cloudflare dashboard → Durable Objects → Metrics. Nếu thấy lệch nhiều, báo lại để chỉnh hằng số.
- Đề trong thùng rác vẫn tính vào kho cho đến khi hết 30 ngày hoặc bị xóa vĩnh viễn, nhưng không tính vào giới hạn 500.

## 2026-12-03

### Thêm
- **Công thức toán** trong đề bài, đáp án và giải thích: viết kiểu LaTeX giữa hai dấu `$` (`$\frac{1}{2}$`, `$x^2$`, `$\sqrt{x}$`), `$$...$$` cho công thức riêng dòng, `\$` để in dấu đô la. Hiện ở học sinh, giảng viên, xem trước khi soạn, bảng theo dõi và báo cáo. Thư viện KaTeX chỉ tải khi đề có công thức. Có nút "Đề mẫu có công thức" và `templates/mau-de-cong-thuc.csv`. Hình ảnh sẽ làm sau.
- **Hạn chế chụp màn hình** (mục thứ 4 trong "Chống gian lận", mặc định bật): tên học sinh và mã phòng in mờ khắp màn hình câu hỏi; nội dung tự ẩn khi mất focus hoặc khi bấm phím chụp/in (PrintScreen, Win+Shift+S, Cmd+Shift+3/4/5, Ctrl+P); chặn in trang; ghi số lần bấm phím chụp (cột 📷 trên bảng theo dõi, cột "Chụp ảnh" trong báo cáo và CSV; báo cáo tô nổi người có bấm phím chụp). Không chặn được chụp bằng máy khác hoặc nút nguồn điện thoại.
- `update.bat` tự xóa file zip đã dùng trong thư mục Downloads sau khi đưa lên web (và GitHub nếu chọn 2) thành công.
- **Tự chuyển câu (chế độ học sinh tự làm)**: mục đầu tiên trong "Cài đặt cho học sinh tự làm" khi tạo phòng, chọn Tắt hoặc 1–10 giây. Sau khi có kết quả, nút "Câu tiếp" đếm ngược rồi tự chuyển; học sinh vẫn bấm sớm hoặc bấm "Dừng tự chuyển câu" để đọc giải thích. Báo cáo ghi cấu hình này.
- **Đảo thứ tự câu hỏi**: chế độ tự làm, mỗi học sinh một thứ tự riêng (bạn bên cạnh không cùng câu); chế độ cả lớp, cả lớp thấy một thứ tự mới mỗi buổi. Thứ tự cố định theo từng học sinh nên nối lại mạng vẫn thấy đúng câu cũ.
- **Đảo thứ tự đáp án** riêng từng học sinh (A/B/C/D xếp khác nhau). Giữ nguyên thứ tự với câu Đúng/Sai (2 đáp án) và câu có đáp án kiểu "Tất cả các ý trên", "A và B", "Cả hai"... để đề vẫn đúng nghĩa. Giáo viên luôn thấy thứ tự gốc.
- **Ghi lại việc rời màn hình** (chuyển tab / mở ứng dụng khác khi đang làm câu hỏi): học sinh được báo trước, số lần và tổng thời gian hiện trên bảng theo dõi (cột Cảnh báo) và trong báo cáo, kèm câu bị rời.
- **Câu đúng quá nhanh** (dưới 1 giây, do server đo): đếm và hiện cùng cảnh báo; báo cáo tô nổi người có từ 3 tín hiệu trở lên.
- Chống sao chép trên màn hình câu hỏi: chặn chọn chữ, chuột phải, copy.
- Mục "Chống gian lận" khi tạo phòng (3 ô chọn, mặc định bật); báo cáo ghi cấu hình đã dùng; CSV có thêm 3 cột.
- Migration `0004_player_flags.sql` (cột `flags` trong bảng `players`). Khi `update.bat` hỏi về migration, chọn Y.
- `scripts/shuffletest.mjs` kiểm thử đảo câu/đáp án và cảnh báo (cả hai chế độ).

### Thêm (mạng yếu)
- **Bù thời gian khi rớt mạng** (chế độ tự làm, câu có giới hạn giờ): nối lại sau khi mất kết nối từ 2 giây trở lên thì hạn chót được lùi đúng bằng thời gian đã mất (tối đa 15 giây mỗi câu, 90 giây mỗi lần làm bài). Máy chủ tự ước lượng lúc mất mạng, học sinh không khai được. Học sinh thấy "được cộng thêm N giây".
- Giảng viên thấy số lần và số giây mất mạng của từng học sinh (📶 ở bảng theo dõi, cột "Mất mạng" trong báo cáo và CSV) để biết ai được bù.
- **Service worker**: mở lại trang khi mạng chậm (>3,5 giây) hoặc đứt bằng bản đã lưu; tệp có mã băm lấy từ bộ nhớ máy. Chỉ chạy ở bản đã build.
- Dải "mạng yếu" khi độ trễ cao; các yêu cầu đọc dữ liệu (GET) tự thử lại.
- `scripts/nettest.mjs` kiểm thử bù giờ (rớt ngắn, 6 giây, kết nối treo, trần 15 giây/câu, câu 2, chế độ cả lớp không bù).

### Thay đổi
- Sửa `update.bat`: phần menu cuối bị lặp đoạn thừa nên sau khi đưa lên web file còn tự chạy `npm run dev`; đã viết lại phần này. Cần chép tay bản `update.bat` mới (file này không tự ghi đè được chính nó).
- Đổi cách gọi "giáo viên" thành "giảng viên" trên toàn bộ giao diện, thông báo và tài liệu (mã nguồn, README, file mẫu).
- Chữ cái và màu A/B/C/D theo vị trí hiển thị; mã đáp án bên trong không đổi nên chấm điểm và báo cáo (theo thứ tự câu gốc) không bị ảnh hưởng.
- `update.bat` có thêm lựa chọn đưa lên web rồi đưa lên GitHub (gọi `push-github.bat`) trong một lần chạy; nếu đưa lên web lỗi thì không đẩy GitHub. `update.bat` không tự ghi đè được chính nó nên lần này cần chép tay bản mới.
- Chế độ tự làm có đảo câu: báo cáo tính số câu đã chơi là cả đề nếu có người bắt đầu.

### Lưu ý
- Bù giờ có giới hạn và để lại dấu vết (📶) vì có thể bị lợi dụng; chế độ cả lớp chưa bù vì dùng đồng hồ chung. Chưa thử trên mạng thật hay trên Cloudflare thật, chỉ thử bằng giả lập.
- Các tín hiệu rời màn hình / trả lời nhanh chỉ để tham khảo, không trừ điểm: thông báo điện thoại, mất mạng hay em giỏi trả lời nhanh cũng có thể gây ra. Không phát hiện được thiết bị thứ hai hoặc chụp màn hình.
- Khi đã đảo đáp án, hãy đọc nội dung đáp án chứ không đọc chữ cái.

## 2026-12-02

### Thêm
- Kho bộ đề chia theo danh mục (môn học): lọc theo danh mục, gom nhóm, chuyển đề sang danh mục khác, đổi tên / bỏ danh mục (cột `category`, migration `0003_quiz_category.sql`).
- Kéo thả file đề (.xlsx / .csv) vào khung Soạn đề và vào Kho bộ đề; thả nhiều file thì lưu luôn các file hợp lệ, tên đề lấy từ tên file.
- Đề mẫu 15 câu (Excel và CSV).
- `update.bat`: tự cập nhật từ file zip (sao lưu vào `.backup`, ghi đè mã nguồn, `npm install`, kiểm tra kiểu, chọn chạy thử / đưa lên web).
- `push-github.bat`: đưa code lên GitHub, tự dùng nội dung `COMMIT_MSG.txt` làm commit message nếu có.
- `.gitattributes`, `.dev.vars.example`, `CHANGELOG.md`.

### Thay đổi
- Giao diện giáo viên làm lại: thanh công cụ 3 mục (Tạo phòng, Kho bộ đề gồm cả soạn đề, Báo cáo), đáy màn hình trên điện thoại; trang đăng nhập, phòng điều khiển và báo cáo đồng bộ phong cách.
- Tab Tạo phòng chọn đề từ kho (có lọc theo danh mục) thay cho khung soạn đề.
- Ô nhập đề dùng phông chữ thường để hiển thị tiếng Việt rõ hơn.

## 2026-12-01

### Thêm
- Chế độ **học sinh tự làm bài**: mỗi em làm theo tốc độ riêng, giáo viên theo dõi tiến độ trên bảng điều khiển theo thời gian thực.
- Đăng nhập giáo viên một lần, nhớ phiên 30 ngày, có nút đăng xuất.
- Tối đa 2 tài khoản giáo viên (`HOST_SECRET`, `HOST_SECRET_2`), dữ liệu tách riêng từng người.
- Cơ sở dữ liệu D1: kho bộ đề, lịch sử buổi chơi và báo cáo (có tải CSV).
- Xếp hạng: điểm, rồi tổng thời gian làm bài ít hơn, rồi tên; báo cáo có cột thời gian (migration `0002_player_time.sql`).

### Sửa
- Nhận lại câu hỏi trùng không làm học sinh bị đặt lại màn hình; trả lời trùng được xác nhận lại.

## 2026-11-30

### Thêm
- Bản đầu tiên: phòng chơi theo mã PIN (khoảng 70 học sinh), đáp án A/B/C/D (2–4 phương án), thời gian từ 10 giây hoặc không giới hạn, điểm cơ bản + thưởng thời gian + thưởng chuỗi đúng.
- Học sinh chỉ thấy hạng của mình; giáo viên xem danh sách, loại người chơi, số đã trả lời.
- Nhập đề hàng loạt từ file mẫu (.xlsx / .csv) hoặc dán từ bảng tính.
- Chịu mạng yếu: tự nối lại, gửi lại câu trả lời cho đến khi được xác nhận, khôi phục trạng thái khi tải lại trang.
- Chạy trên Cloudflare Workers + Durable Objects, giao diện tiếng Việt, thương hiệu PGame.
