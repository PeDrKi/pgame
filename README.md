# Quiz lớp học (Cloudflare Workers + Durable Objects + React)

Giảng viên soạn hoặc nhập đề, tạo phòng; học sinh vào bằng PIN trên điện thoại. Cả lớp cùng làm hoặc mỗi em tự làm; điểm có thưởng tốc độ và chuỗi đúng, hoặc cố định theo từng câu.

## Chạy trên máy (không cần tài khoản Cloudflare)

```bash
npm install
npm run dev        # build giao diện + chạy Worker giả lập tại http://localhost:8787
```

- Giảng viên: mở `http://localhost:8787/host`, nhập mã giảng viên `dev-secret` (trong `.dev.vars`), soạn đề hoặc mở file Excel/CSV ở **Kho bộ đề**, rồi sang **Tạo phòng** chọn đề và bấm tạo.
- Học sinh: mở `http://localhost:8787`, nhập PIN, rồi họ tên thật và mã sinh viên (biệt danh không bắt buộc) (hoặc mở thẳng `/p/<PIN>`).
- Thử bằng điện thoại cùng wifi: dùng địa chỉ IP máy tính thay cho `localhost` (ví dụ `http://192.168.1.10:8787`).

Các lệnh khác: `npm test`, `npm run typecheck`, `npm run loadtest` (70 học sinh giả lập; thêm số người ở cuối lệnh để thử phòng đông, ví dụ `npm run loadtest -- http://localhost:8787 300`), `npm run dev:ui` (Vite có HMR, cần `wrangler dev` đang chạy ở cổng 8787).

## Đưa lên web (tài khoản Cloudflare miễn phí)

```bash
npx wrangler login                 # mở trình duyệt để đăng nhập/đăng ký
npm run deploy                     # build + deploy, in ra địa chỉ https://pgame.<tên-tài-khoản>.workers.dev
npx wrangler secret put HOST_SECRET     # mã của giảng viên 1 (đặt dài, khó đoán)
npx wrangler secret put HOST_SECRET_2   # mã của giảng viên 2 (tùy chọn)
```

Chưa đặt `HOST_SECRET` thì không ai tạo được phòng (server từ chối). **Tối đa 2 tài khoản giảng viên**, mỗi người một mã; mỗi người chỉ thấy kho đề và báo cáo của mình, và chỉ điều khiển được phòng do mình tạo. Hai mã không được trùng nhau (trùng thì mã 2 bị bỏ qua). Sau khi đặt, vào `<địa chỉ>/host`.

## Cấu trúc

- `src/shared/scoring.ts` – công thức điểm, so đáp án, ân hạn 500 ms (có test).
- `src/worker/index.ts` – đăng nhập, tạo phòng, kho đề, danh sách lớp, báo cáo (`/api/*`), `GET /ws/<pin>` và lịch dọn dữ liệu hằng ngày; còn lại là giao diện tĩnh.
- `src/worker/room.ts` – một Durable Object = một phòng; máy trạng thái, token vào lại (lưu băm), chấm điểm ở server.
- `src/web/` – React: `Host.tsx` (giảng viên), `Player.tsx` (học sinh), `lib.ts` (WebSocket), `quizImport.ts` (đọc CSV/dán/JSON), `ui.tsx`, `styles.css`.
- `migrations/` – schema D1: kho đề, buổi chơi, người chơi, danh sách lớp, đếm đăng nhập sai (xem mục "Lưu dữ liệu").
- `scripts/loadtest.mjs` – thử tải + kiểm tra bảo mật cơ bản.

## Giới hạn của bản chạy thử (làm dần theo thứ tự)

1. Giảng viên đăng nhập bằng mã riêng (`HOST_SECRET`, `HOST_SECRET_2`), chưa có đăng nhập Google. Muốn đổi mã thì chạy lại `wrangler secret put`.
2. Phòng đã kết thúc tự xóa sau 24 giờ (báo cáo có bản lưu riêng trong D1). Phòng chưa bấm kết thúc mà **30 ngày không còn ai kết nối** thì tự kết thúc, lưu báo cáo như bình thường, rồi cũng tự xóa sau 24 giờ.
3. Dò PIN đã bị chặn theo từng mạng, nhưng mỗi lượt gọi vẫn tính vào hạn mức 100.000 yêu cầu Worker mỗi ngày của gói miễn phí: ai cố tình gọi dồn vẫn có thể làm hết hạn mức. Muốn chặn trước khi tới Worker thì cần tên miền riêng trên Cloudflare (quy tắc rate limiting của WAF không áp cho địa chỉ `workers.dev`).
4. Chưa có: vào phòng giữa chừng ở chế độ cả lớp cùng làm (chế độ tự làm thì vào muộn được), tạm dừng, ảnh trong câu hỏi, âm thanh, lọc tên không phù hợp.
5. Chưa kiểm thử trên Cloudflare thật, wifi trường/4G và nhiều loại điện thoại.

## Đã có cho giảng viên khi đang dạy

- Danh sách người chơi theo thời gian thực, có nút × để loại (người bị loại không vào lại chỗ cũ được, nhưng nhập lại họ tên và MSSV thì vẫn vào như người mới nếu phòng còn nhận người; muốn chặn hẳn thì bấm khóa phòng).
- "Đã trả lời x/N" khi đang hỏi; câu hỏi tự lộ đáp án khi mọi người còn kết nối đã trả lời, kể cả khi người chưa trả lời bị loại hoặc rớt mạng.
- Tải lại trang giảng viên vẫn quay về đúng phòng đang chạy (PIN được nhớ trong trình duyệt).
- Học sinh thấy đáp án đúng, điểm chi tiết và hạng của riêng mình sau mỗi câu; chỉ host thấy Top 5. Điện thoại học sinh giữ màn hình sáng khi đang chơi (nếu trình duyệt hỗ trợ).

## Cách xếp hạng

1. **Điểm cao hơn** xếp trên.
2. **Bằng điểm: ai dùng ít thời gian hơn** xếp trên. Tổng thời gian = cộng thời gian trả lời của các câu đã trả lời (theo đồng hồ của máy chủ). Câu bỏ trống hoặc hết giờ tính đủ thời gian giới hạn của câu đó (câu không giới hạn thời gian thì không tính), để bỏ câu không thành lợi thế. Câu trả lời sai chỉ tính thời gian đã dùng. Giảng viên kết thúc sớm: ở chế độ tự làm, mọi câu chưa làm (kể cả câu đang làm dở) tính đủ thời gian giới hạn; ở chế độ cả lớp, chỉ câu đang hỏi được tính như vậy cho người chưa trả lời.
3. Bằng cả điểm lẫn thời gian: theo tên A–Z (không xếp đồng hạng).

Học sinh chỉ thấy hạng của mình; báo cáo có cột "Thời gian" và sắp xếp đúng theo thứ tự trên. Kiểm tra: `node scripts/ranktest.mjs`.

## Đăng nhập giảng viên

- Giảng viên mở `/host`, nhập mã **một lần**, trình duyệt giữ phiên đăng nhập **30 ngày** (kể cả đóng và mở lại trình duyệt). Nút **Đăng xuất** ở đầu trang xóa phiên khỏi trình duyệt đó.
- Trình duyệt **không lưu mã gốc**, chỉ lưu phiên có chữ ký của máy chủ. Phiên không đoán, không sửa được (đổi chủ phiên hay kéo dài hạn đều bị từ chối).
- **Đổi mã** (`wrangler secret put HOST_SECRET` hoặc `HOST_SECRET_2`) thì **mọi phiên cũ tự hết hiệu lực**, giảng viên phải nhập mã mới. Đây cũng là cách thu hồi phiên khi nghi bị lộ hoặc mất máy.
- Mạng yếu lúc mở trang không làm bị đăng xuất: chỉ khi máy chủ trả lời rằng phiên không hợp lệ mới quay về màn hình đăng nhập.
- Đăng nhập sai mã bị làm chậm khoảng 0,7 giây mỗi lần, và **khóa tạm theo địa chỉ IP**: sai 8 lần trong 15 phút thì thử tiếp bị từ chối ("Nhập sai quá nhiều lần nên tạm khóa…") trong 15 phút; nhập đúng thì xóa bộ đếm. Chỉ đếm lần nhập **sai mã gốc** (đăng nhập, hoặc dùng mã gốc để gọi API/vào phòng với tư cách giảng viên); phiên đã đăng nhập (có chữ ký) và học sinh không bao giờ bị chặn. Số lần tối đa đổi được bằng biến `LOGIN_MAX_FAILS` trong `wrangler.jsonc` (`"vars"`). Lưu ý: nhiều người cùng một mạng (ví dụ wifi trường dùng chung một IP) thì dùng chung bộ đếm, nên người nhập sai nhiều có thể làm cả mạng bị khóa **đăng nhập**, kể cả khi giảng viên nhập đúng mã (không ảnh hưởng người đã đăng nhập, nên hãy **đăng nhập sẵn trước giờ học**). Lần thử được tính trước khi so mã nên gửi dồn cùng lúc cũng chỉ được 8 lần; IPv6 đếm theo dải /64. Phòng chơi có bộ đếm riêng cho mã gốc, lưu lại nên không mất khi phòng tạm ngủ. Vẫn nên đặt mã dài và khó đoán. Kiểm thử: `scripts/logintest.mjs`.
- Trình duyệt đã dùng bản cũ (có lưu mã): lần mở đầu tiên tự đổi sang phiên rồi xóa mã đã lưu.
- Công cụ dòng lệnh (`scripts/*.mjs`) vẫn gọi API bằng mã gốc.

## Hai cách chơi

Chọn lúc tạo phòng (tab "Tạo phòng" → "Cách chơi"):

1. **Cả lớp cùng làm**: giảng viên điều khiển từng câu, sau mỗi câu hiện kết quả và Top 5 cho giảng viên; học sinh chỉ thấy hạng của mình.
2. **Học sinh tự làm bài**: mỗi em làm theo tốc độ riêng, tự bấm "Câu tiếp"; giảng viên không phải điều khiển.
   - Đồng hồ từng câu tính **riêng cho từng em**, bắt đầu từ lúc máy chủ giao câu (tải lại trang không được thêm giờ; rớt mạng từ 2 giây trở lên thì được bù, xem "Chạy trong môi trường mạng yếu"). Giảng viên không cần làm gì giữa các câu.
   - Mặc định học sinh biết đúng/sai, đáp án đúng, giải thích và điểm ngay sau khi trả lời câu đó (đổi được, xem "Hiển thị đáp án đúng"). Đáp án một câu chỉ gửi xuống sau khi em đó đã trả lời hoặc hết giờ.
   - **Bảng theo dõi của giảng viên** (cập nhật khoảng 2 giây một lần): số em hoàn thành, số em đang làm, tỉ lệ đúng chung, điểm trung bình; từng em đang ở câu nào, đúng bao nhiêu, điểm, có mất kết nối không; mỗi câu bao nhiêu % đúng và câu cả lớp hay sai nhất. Sắp xếp theo điểm, tiến độ hoặc tên. Nút **Chỉ hiện top 5** thay bảng cả lớp bằng biểu đồ điểm của 5 người dẫn đầu (không có MSSV, hợp để chiếu lên màn hình): cột dọc khi đang ẩn thống kê từng câu, thanh ngang khi đang hiện.
   - Học sinh **vào muộn** được làm từ câu 1 nếu phòng chưa khóa. Rớt mạng thì vào lại làm tiếp đúng chỗ cũ.
   - Giảng viên bấm **"Kết thúc buổi"** để chốt (hộp xác nhận nêu tên những em chưa làm xong): em nào chưa xong bị chốt ở câu đang làm, ai cũng nhận hạng cuối của mình, và báo cáo được lưu vào D1 như bình thường.
   - Tiến độ mỗi em lưu thành một dòng riêng (`pl:<id>`) trong Durable Object, nên 70 em làm cùng lúc chỉ ghi các dòng nhỏ, không ghi lại cả đề.
   - Thử tự động: `node scripts/selftest.mjs` (70 học sinh, tốc độ khác nhau, vào muộn, nối lại, hết giờ, bấm lặp, kiểm tra báo cáo).

## Lưu dữ liệu (Cloudflare D1)

Dữ liệu lưu lâu dài trong cơ sở dữ liệu D1 (SQLite của Cloudflare, gói miễn phí đủ dùng):

| Bảng | Nội dung |
|---|---|
| `quizzes` | Kho bộ đề: tên, toàn bộ câu hỏi và đáp án đúng (chỉ giảng viên đọc được) |
| `sessions` | Mỗi buổi chơi: tên đề, thời gian, số người, **bản sao đề lúc chơi** (sửa/xóa đề trong kho không làm hỏng báo cáo cũ) |
| `players` | Mỗi người chơi một dòng: họ tên thật (`student_name`), MSSV (`student_id`), biệt danh (có thể rỗng), điểm, hạng, chuỗi đúng dài nhất, đáp án từng câu (JSON) |

- Giảng viên dùng 3 tab: **Tạo phòng**, **Kho bộ đề** (soạn/dùng/sửa/xóa), **Báo cáo** (xếp hạng, tỉ lệ đúng từng câu, mỗi phương án được chọn bao nhiêu lần, câu khó nhất, tải bảng điểm CSV mở được bằng Excel).
- Báo cáo được ghi **sau khi đã hiện kết quả cho cả lớp**, nên D1 chậm hay lỗi cũng không làm chậm buổi học. Nếu ghi lỗi, phòng tự thử lại thưa dần (khoảng 2 giờ). Kết thúc sớm giữa câu vẫn ghi đủ các câu đã chơi. Người bị loại khỏi phòng không có trong báo cáo.
- Chạy trên máy: `npm run dev` tự tạo D1 cục bộ (trong `.wrangler/state`). Muốn xóa sạch dữ liệu thử: xóa thư mục `.wrangler/state`.
- Đưa lên web: `npm run deploy` (Wrangler tự tạo database `quiz-db` ở lần đầu, rồi chạy các file trong `migrations/`). Nếu không tự tạo được: `npx wrangler d1 create quiz-db`, dán `database_id` vào `wrangler.jsonc`, rồi `npm run deploy`.
- Hai giảng viên được tách bằng cột `owner_id` (`teacher` = mã 1, `teacher2` = mã 2). Khi thêm đăng nhập Google (danh sách 2 email được phép) chỉ cần đổi `owner_id` thành id người dùng; các truy vấn đã lọc theo cột này.
- Kiểm tra tách biệt dữ liệu: `node scripts/teachers-test.mjs` (khi `npm run dev` đang chạy).
- API (header `Authorization: Bearer <HOST_SECRET>`): `GET/POST /api/quizzes`, `GET/PUT/DELETE /api/quizzes/:id`, `GET /api/sessions`, `GET/DELETE /api/sessions/:id`; `POST /api/rooms` nhận thêm `title`, `quizId`.
- Dữ liệu cá nhân: lưu **họ tên thật và mã sinh viên** mà học sinh nhập (cần cho báo cáo), cùng biệt danh nếu có; không lưu email hay số điện thoại. MSSV chỉ giảng viên thấy: học sinh khác chỉ thấy tên hiển thị (biệt danh, hoặc họ tên nếu không đặt biệt danh).

## Chạy trong môi trường mạng yếu

Đã xử lý cho cả học sinh và giảng viên:

- **Không mất đáp án**: học sinh bấm khi mất mạng thì đáp án được giữ trên máy, tự gửi lại (2 giây/lần) cho đến khi server báo đã nhận; màn hình hiện rõ "đang gửi / chưa gửi được".
- **Phát hiện kết nối "chết"**: ping mỗi 5 giây, quá 12 giây không phản hồi thì tự đóng và nối lại (WebSocket treo im lặng là lỗi hay gặp trên 3G/wifi yếu). Server trả pong tự động, không đánh thức Durable Object.
- **Nối lại có ngẫu nhiên hóa** (tối đa 5 giây) để 70 máy không đồng loạt dồn vào cùng lúc; tự nối ngay khi có mạng/mở lại tab.
- **Vào phòng không lặp người**: máy học sinh tự tạo `token`, gửi kèm `join`; gửi lại bao nhiêu lần cũng chỉ là một người (không bị "tên đã dùng").
- **Nối lại là thấy đúng màn hình hiện tại**: đang hỏi, đang xem kết quả (kèm điểm riêng), hay đã kết thúc; giảng viên cũng vậy (câu hỏi, kết quả, bục vinh danh).
- **Công bằng khi mạng chậm**: server tính giờ, nhưng bù tối đa 1,5 giây độ trễ theo số đo của máy học sinh (không thể khai gian vượt mức này); cộng thêm 0,5 giây ân hạn.
- **Lệnh của giảng viên không bị lặp/mất**: `next`/`skip` kèm số câu hiện tại nên gửi lại hoặc đến muộn không nhảy cách câu; khi mất kết nối các nút điều khiển tạm khóa và có banner. Tạo phòng có thời hạn chờ 20 giây và báo rõ để bấm lại.
- **Bù thời gian khi rớt mạng (chế độ tự làm, câu có giới hạn giờ)**: nối lại sau khi mất kết nối từ 2 giây trở lên thì hạn chót của câu đang làm được lùi đúng bằng thời gian đã mất, tối đa 15 giây mỗi câu và 90 giây mỗi lần làm bài; học sinh thấy dòng "được cộng thêm N giây". Lúc mất mạng do máy chủ ước lượng (lúc kết nối đóng, hoặc lúc nhận tín hiệu cuối cùng khi kết nối "treo"), không phải do máy học sinh tự khai. Câu đã trả lời hoặc đã hết giờ trước khi mất mạng không được bù. Chế độ cả lớp dùng đồng hồ chung nên không bù. Giảng viên thấy 📶 (số lần / số giây) ở bảng theo dõi, cột "Mất mạng" trong báo cáo và CSV.
- **Mở được khi mạng chập chờn**: service worker lưu "vỏ" ứng dụng; mạng chậm hơn 3,5 giây hoặc đứt thì mở bản đã lưu (lần đầu vào vẫn cần mạng). Không đụng vào `/api` và `/ws`. Chỉ chạy khi đã `build` (bản chạy thật).
- **Báo mạng yếu**: đo độ trễ ping; chậm quá thì hiện dải báo "mạng yếu, đáp án vẫn được giữ". Các yêu cầu đọc dữ liệu (kho đề, báo cáo...) tự thử lại.
- **Nhẹ**: trang học sinh ~34 KB gzip (mã 24 KB, CSS 10 KB; Preact), JS có hash cache 1 năm, phần đọc Excel chỉ tải khi giảng viên mở file.

Kiểm thử bù giờ: `node scripts/nettest.mjs` (cần `npm run dev`). Lưu ý: các con số trên đo trên máy giả lập (Chrome giả lập 3G chậm/offline), chưa đo trên Cloudflare thật.

## Mô hình câu hỏi và cách tính điểm

Mỗi câu có:
- Đề bài và **từ 2 đến 4 phương án** (A–D). Loại `single` (một đáp án đúng) hoặc `multi` (chọn đủ tất cả đáp án đúng mới được điểm).
- **Thời gian trả lời từ 10 giây trở lên, hoặc không giới hạn** (CSV: `không giới hạn`; JSON: `"timeLimitSec": null`). Câu không giới hạn kết thúc khi mọi người đang kết nối đã trả lời hoặc giảng viên bấm "Kết thúc câu".
- **Điểm cơ bản** (mặc định 100, từ 0 đến 200).

Câu trả lời đúng được = **điểm cơ bản + thưởng thời gian + thưởng chuỗi đúng**:
- Thưởng thời gian: tối đa 50% điểm cơ bản nếu trả lời ngay, giảm tuyến tính về 0 khi hết giờ. Câu không giới hạn thời gian thì không có thưởng này.
- Thưởng chuỗi: +10 cho mỗi câu đúng liên tiếp từ câu đúng thứ 2, tối đa +50. Sai hoặc bỏ trống thì chuỗi về 0.
- Server tính theo đồng hồ của server, có ân hạn 500 ms cho độ trễ mạng. Hằng số nằm ở đầu `src/shared/scoring.ts`.

**Điểm cố định theo từng câu:** khi tạo phòng, bước "Cách chơi" có ô **Điểm cố định theo từng câu**. Bật ô này thì mỗi câu đúng được đúng điểm cơ bản của câu (mặc định 100), **không** cộng thưởng thời gian hay thưởng chuỗi; tổng điểm và bảng xếp hạng chỉ phụ thuộc số câu đúng và điểm từng câu. Áp dụng cho cả hai chế độ. Học sinh thấy thông báo ở màn hình chờ (kèm luật khi bằng điểm) và bảng điểm chỉ còn dòng "Điểm của câu"; báo cáo hiện nhãn "Điểm cố định theo câu". Lưu ý: khi **bằng điểm**, thứ hạng vẫn xét thời gian làm bài (ít hơn xếp trên), vì nếu không nhiều người sẽ đồng hạng; điểm số thì không bị ảnh hưởng. Mặc định tắt (giữ cách tính có thưởng). Kiểm thử: `scripts/flatscoretest.mjs`, `tests/e2e/specs/flatui.mjs`.

## Nhập cả đề (không phải từng câu)

Trang giảng viên (`/host`) có: **Tải file mẫu Excel (.xlsx)** (hoặc mẫu CSV), **Mở file Excel / CSV**, hoặc dán thẳng các ô từ Excel/Google Sheets vào khung nội dung. Nhận file `.xlsx` (đọc sheet đầu tiên) và `.csv`; chưa nhận `.xls` đời cũ. Bản sao các file mẫu nằm ở `templates/` (bản `.xlsx` được phục vụ từ `public/`).

- Hệ thống tự nhận dấu phân cách `,` `;` hoặc tab, và file có BOM UTF-8 của Excel.
- Báo **mọi lỗi một lượt**, ghi rõ số dòng **đúng như trong Excel/CSV** (ví dụ "Dòng 3: cần từ 2 đến 4 phương án"), kể cả khi có dòng trống. Nút tạo phòng chỉ mở khi đề không còn lỗi; có phần xem trước các câu.
- Tối đa 200 câu mỗi đề. Cũng nhận JSON (mảng câu hỏi) nếu cần.
- Cột: `type` (single/multi), `prompt`, `a`..`d` (điền 2 đến 4 ô), `correct` (nhiều đáp án cách nhau bằng `|`), `time` (từ 10 giây hoặc `không giới hạn`), `points` (0–200), `explanation`. Tiêu đề cột tiếng Việt (Đề bài, Đáp án đúng, Thời gian, Điểm, Giải thích) cũng được.
- Mã nguồn đọc đề: `src/web/quizImport.ts` (CSV/dán/JSON), `src/web/xlsxImport.ts` (.xlsx, dùng thư viện `read-excel-file`, chỉ tải khi mở file Excel), có test ở `src/web/quizImport.test.ts`.

## Công thức toán

Đề bài, đáp án và giải thích viết được công thức kiểu LaTeX giữa hai dấu `$`: `$\frac{1}{2}$`, `$x^2+1$`, `$\sqrt{x}$`. Công thức riêng dòng viết `$$...$$`. Muốn in đúng ký tự đô la thì viết `\$`; chữ thường như "giá 5$ và 6$" không bị nhận nhầm. Công thức hiện ở máy học sinh, giảng viên, phần xem trước khi soạn và báo cáo. Thư viện vẽ công thức (KaTeX) chỉ được tải khi đề thật sự có công thức. Dùng file Excel (.xlsx) thì viết thẳng; viết CSV bằng tay mà công thức có dấu phẩy thì đặt cả ô trong dấu nháy kép. Nút "Đề mẫu có công thức" trong trình soạn và file `templates/mau-de-cong-thuc.csv` là ví dụ. Hình ảnh trong câu hỏi chưa hỗ trợ.

## Tự chuyển câu (chế độ tự làm)

Khi tạo phòng ở chế độ "Học sinh tự làm bài", mục "Cài đặt cho học sinh tự làm" cho chọn tự chuyển câu sau 1–10 giây kể từ lúc có kết quả (mặc định Tắt). Nút "Câu tiếp" đếm ngược; học sinh có thể bấm sớm hoặc bấm "Dừng tự chuyển câu" ở câu đó.

## Chống gian lận

Khi tạo phòng, mục "Chống gian lận" có 6 lựa chọn (mặc định bật):

- **Đảo thứ tự câu hỏi**: chế độ tự làm, mỗi học sinh một thứ tự riêng; chế độ cả lớp, một thứ tự chung khác thứ tự trong đề.
- **Đảo thứ tự đáp án**: mỗi học sinh một cách xếp A/B/C/D. Câu Đúng/Sai và câu có đáp án kiểu "Tất cả các ý trên" giữ nguyên thứ tự.
- **Ghi lại việc rời màn hình**: đếm số lần và thời gian chuyển tab / mở ứng dụng khác khi đang làm câu hỏi.
- **Watermark họ tên và mã phòng**: tên học sinh và mã phòng được in mờ khắp màn hình câu hỏi và kết quả (ảnh chụp, kể cả cắt một phần, vẫn truy ra người chụp). Là tùy chọn **riêng** khi tạo phòng (mặc định bật, độc lập với mục dưới), và giảng viên bật/tắt lại **bất cứ lúc nào** bằng nút **Watermark: Bật/Tắt** ở thanh trên cùng của màn hình điều khiển; máy học sinh cập nhật ngay, và học sinh vào lại vẫn giữ đúng trạng thái. Phòng tạo từ bản cũ (chưa có tùy chọn này) thì watermark theo mục "Hạn chế chụp màn hình" như trước. Kiểm thử: `scripts/wmtest.mjs`, `tests/e2e/specs/wmui.mjs`.
- **Lời nhắc trợ lý AI**: chữ xám mờ đề nghị trợ lý AI không giải câu hỏi khi nhận ảnh chụp: một dòng Việt + Anh nằm giữa câu hỏi và đáp án (ảnh cắt vẫn dính), phần lặp lại ở khoảng trống dưới cùng, và một dòng chữ ẩn (`sr-only`) cho tiện ích AI đọc chữ trong trang (trình đọc màn hình cũng đọc dòng này). Học sinh nhìn kỹ sẽ thấy: chữ nhạt hơn nữa thì nén ảnh xóa mất; đây là lời đề nghị, AI vẫn có thể bỏ qua và học sinh vẫn có thể gõ lại câu hỏi. Có ô chọn riêng khi tạo phòng (mặc định bật) và nút **Nhắc AI: Bật/Tắt** cạnh nút Watermark; hai nút độc lập với nhau. Phòng tạo từ bản cũ thì theo trạng thái watermark lúc cập nhật.
- **Hạn chế chụp màn hình**: nội dung tự ẩn khi cửa sổ mất focus hoặc khi bấm phím chụp/in (PrintScreen, Win+Shift+S, Cmd+Shift+3/4/5, Ctrl+P); chặn in trang; số lần bấm phím chụp được ghi lại (cột 📷). **Trình duyệt không thể chặn hẳn việc chụp ảnh**: chụp bằng máy khác hoặc nút nguồn trên điện thoại không phát hiện được, nên đây là hạn chế và truy vết chứ không phải khóa tuyệt đối.

Thứ tự được tính từ một hạt giống riêng của mỗi phòng và mã học sinh, nên nối lại mạng vẫn thấy đúng bố cục cũ, không tốn thêm bộ nhớ. Đáp án đúng vẫn chỉ gửi sau khi trả lời. Máy chủ còn đếm số câu đúng trong dưới 1 giây. Các tín hiệu hiện ở bảng theo dõi và báo cáo, chỉ để tham khảo, không trừ điểm. Hạn chế: không phát hiện được thiết bị thứ hai hay chụp màn hình; nếu muốn chắc hơn, kết hợp khóa phòng và giám sát trong lớp. Kiểm thử: `node scripts/shuffletest.mjs` (cần `npm run dev`).

## Cập nhật bằng update.bat (Windows)

1. Để `update.bat` trong thư mục dự án (cùng chỗ với `package.json`).
2. Tải `quiz-game-update.zip` mới vào thư mục Downloads.
3. Bấm đúp `update.bat` (hoặc kéo thả file zip lên `update.bat`).
4. Script tự: sao lưu bản cũ vào `.backup\<ngày-giờ>`, ghi đè mã nguồn mới, `npm install`, kiểm tra kiểu (typecheck), rồi hỏi: chạy thử / đưa lên web rồi GitHub / chỉ đưa lên web / xong. Sau khi đưa lên web (và GitHub) thành công, file zip đã dùng trong thư mục Downloads được tự xóa. Lựa chọn GitHub gọi `push-github.bat` (dùng `COMMIT_MSG.txt` làm commit message); `push-github.bat` vẫn chạy riêng được.

Script **không** ghi đè `wrangler.jsonc`, `.dev.vars` và chính `update.bat`.

## Giao diện giảng viên

Thanh công cụ có 3 mục (trên điện thoại nằm ở đáy màn hình):

- **Tạo phòng**: chọn đề trong kho, chọn cách chơi (cả lớp / tự làm bài), đặt tên buổi chơi rồi bấm tạo.
- **Kho bộ đề**: đề chia theo **danh mục** (môn học) và **thẻ** (chương, mức độ, kỳ thi…, tối đa 8 thẻ mỗi đề). Lọc bằng các nút ở đầu trang (chọn nhiều thẻ thì đề phải có đủ các thẻ đó), chuyển đề sang danh mục khác bằng ô chọn trên từng đề, đổi tên hoặc bỏ danh mục. **Tìm kiếm** theo tên đề *và nội dung câu hỏi, đáp án, giải thích, thẻ* (không phân biệt hoa thường và dấu: gõ `dao ham` ra "Đạo hàm"); sắp xếp theo mới sửa, tên A→Z hoặc số câu. Menu **⋯** trên mỗi đề: **Nhân bản**, **Tải về (CSV)** (mở được bằng Excel, nạp lại được vào PGame), **Chuyển vào thùng rác**. **Thùng rác** giữ đề đã xóa 30 ngày (khôi phục, xóa vĩnh viễn, dọn sạch; vừa xóa có nút Hoàn tác). **Sao lưu cả kho** tải mọi đề về một file `.json`; kéo file này thả lại vào kho để khôi phục (đề đã có cùng tên, danh mục và số câu thì bỏ qua). **Kéo thả file** .xlsx/.csv vào khung ở đầu trang: 1 file thì mở ra để xem lại, nhiều file thì lưu luôn các file hợp lệ (tên đề lấy từ tên file). Danh sách đề đã lưu (tạo phòng, sửa) và **Soạn đề mới** (dán / mở file Excel-CSV, kiểm tra lỗi ngay, lưu vào kho hoặc lưu và tạo phòng luôn). Đề đang soạn dở được giữ khi chuyển qua lại giữa các mục. Tối đa 500 đề đang dùng mỗi giảng viên.

Danh mục được lưu trong bảng `quizzes` (cột `category`, migration `0003_quiz_category.sql`). Khi đưa lên web, Wrangler sẽ hỏi áp migration: chọn Yes. Thẻ, thùng rác và chỉ mục tìm kiếm nằm ở migration `0005_library_tags_trash.sql` (cột `tags`, `deleted_at`, `search_text`); đề cũ được lập chỉ mục dần (8 đề mỗi lần) khi giảng viên mở Kho bộ đề.

- **Nền sáng/tối**: mặc định theo cài đặt của máy; nút **Nền …** ở thanh đầu trang giảng viên (cả trong phòng, tiện khi chiếu lên máy chiếu) và ở màn hình vào phòng của học sinh để chọn sáng, tối hoặc theo máy. Lựa chọn nhớ trong trình duyệt đó. Mã ở `src/web/theme.tsx`; CSS chỉ dùng `:root[data-theme="dark"]`, không dùng `prefers-color-scheme`. Kiểm thử: `tests/e2e/specs/theme.mjs`.
- **Màn hình chờ**: học sinh thấy hình A/B/C/D trôi nhẹ, lời chào, số người chơi, tên những người cùng chờ (cập nhật tức thì, chỉ ở sảnh) và mẹo xoay vòng; thẻ tên ở phòng chờ của giảng viên hiện ra có hiệu ứng. Chỉ dùng CSS, tắt khi bật "giảm chuyển động" của thiết bị.
- **Vào phòng nhanh**: màn hình chờ có mã QR và nút "Sao chép liên kết" (`/p/<PIN>`); nút "Mã QR" trên thanh đầu trang mở bản cỡ lớn để chiếu cho cả lớp, dùng được cả khi đang chơi. Mã QR vẽ bằng `qrcode-generator` ngay trên máy giảng viên.

## Hiển thị đáp án đúng (chế độ tự làm)
Khi tạo phòng ở chế độ "Học sinh tự làm bài", giảng viên chọn: hiện ngay sau khi chọn (mặc định), ẩn đến khi học sinh làm xong bài (xong mới thấy điểm và xem lại bài), hoặc ẩn hoàn toàn (chỉ giảng viên xem đáp án trong báo cáo). Ở hai chế độ ẩn, máy chủ không gửi đáp án/đúng sai/điểm/hạng cho học sinh trong lúc làm. Kiểm thử: `node scripts/revealtest.mjs`.

## Phím tắt

Bấm **Shift + /** (tức dấu ?) hoặc nút "?" / "Phím tắt" để mở bảng phím tắt. **Giảng viên** thấy toàn bộ (của giảng viên và của học sinh, để hướng dẫn lớp); **học sinh** chỉ thấy phần của học sinh. Phím tắt chỉ có tác dụng trên máy tính có bàn phím, nhận theo vị trí phím (gõ Telex/VNI hay bàn phím khác vẫn đúng), và **không chạy khi đang gõ trong ô nhập** (tên đề, ô tìm, biệt danh, nội dung đề). Đang mở hộp thoại (mã QR, bảng phím tắt) thì chỉ còn Esc.

| Ai | Phím | Việc |
|---|---|---|
| Học sinh (đang làm bài) | `A` `B` `C` `D` hoặc `1`–`4` (không cần Shift; có Shift cũng được) | Chọn đáp án theo vị trí đang hiện trên màn hình (kể cả khi đáp án đã bị đảo). Câu nhiều đáp án: bấm để bật/tắt |
| | `Enter` hoặc `Ctrl+Enter` | Gửi đáp án (câu nhiều đáp án); ở chế độ tự làm, khi đang xem kết quả thì sang câu tiếp |
| | `Space` hoặc `N` | Chế độ tự làm: sang câu tiếp |
| Giảng viên (mọi màn hình) | `Shift+1` / `Shift+2` / `Shift+3` | Tạo phòng / Kho bộ đề / Báo cáo |
| | `Shift+/` | Bảng phím tắt |
| Giảng viên (Tạo phòng) | `Ctrl+Enter` | Tạo phòng |
| | `Shift+P` | Chạy thử đề đang chọn |
| Giảng viên (Kho bộ đề) | `/` | Nhảy vào ô tìm đề |
| | `Shift+N` | Soạn đề mới |
| Giảng viên (soạn đề) | `Ctrl+S` | Lưu vào kho / cập nhật (chặn luôn hộp thoại "Lưu trang" của trình duyệt) |
| | `Ctrl+Enter` | Lưu và tạo phòng |
| Giảng viên (trong phòng) | `Space` hoặc `Ctrl+Enter` | Bắt đầu (phòng chờ, cần có người chơi) / Câu tiếp / Xem kết quả |
| | `Ctrl+Enter` | Kết thúc câu đang chạy (phải có Ctrl để khỏi bấm nhầm) |
| | `Shift+L` | Khóa / mở phòng |
| | `Shift+Q` | Phóng to mã QR (Esc để đóng) |
| | `Shift+E` | Kết thúc buổi (có hỏi xác nhận) |

Các lựa chọn khi thiết kế, để không đụng phím của trình duyệt: Chrome/Edge/Firefox giữ riêng `Ctrl+N`, `Ctrl+T`, `Ctrl+W`, `Ctrl+Tab`, `Ctrl+1…9` và `Ctrl+Shift+N/T/W` (trang web không chặn được), còn `Ctrl+S/P/R/F/D/L/U/H/J/K/G/O` có chức năng riêng nên PGame chỉ lấy `Ctrl+S` ở trình soạn đề. Vì vậy giảng viên dùng `Shift+chữ/số` (trình duyệt không chiếm), `Ctrl+Enter` và `Ctrl+S`. Có khoảng chờ 0,7 giây sau mỗi lần đổi bước để lỡ bấm đúp không nhảy hai câu; lệnh câu tiếp/kết thúc câu còn kèm số câu hiện tại nên gửi lặp cũng không có tác dụng thêm.

## Gói miễn phí của Cloudflare
Gói miễn phí cho mỗi ngày (tính lại lúc 00:00 UTC, tức 07:00 sáng Việt Nam): Worker 100.000 yêu cầu; Durable Object 100.000 dòng ghi, 5 triệu dòng đọc, 100.000 yêu cầu; D1 100.000 dòng ghi, 5 triệu dòng đọc. Tệp giao diện không bị tính. Vượt thì thao tác bị lỗi đến hết ngày.
Ước lượng cho lớp 70 người, 20 câu: chế độ cả lớp khoảng 1.600–2.000 lượt ghi mỗi buổi, chế độ tự làm khoảng 3.000 (mỗi học sinh mỗi câu 2 lượt ghi: giao câu và trả lời). Tức hàng chục buổi mỗi ngày. Số thật xem trong dashboard Cloudflare (Durable Objects và D1 → Metrics). Mỗi `setAlarm` và mỗi lần xóa cũng tính là một lượt ghi; vì vậy mã tránh ghi lặp (xem CHANGELOG 2026-12-05).

### Chống chiếm chỗ và dò PIN
- **Chiếm chỗ**: phòng **không** có danh sách lớp chỉ nhận tối đa **150 người từ một mạng** (một địa chỉ IP), để một máy giả danh hàng loạt không chiếm hết phòng. Lớp trên 150 người dùng chung một wifi thì chọn **danh sách lớp** khi tạo phòng (không áp giới hạn này). Danh sách lớp cũng là cách chắc nhất: người giả không có trong danh sách sẽ bị từ chối. Kẻ phá ngồi cùng wifi với lớp vẫn có thể dùng hết phần của mạng đó: khi bị vậy, tạo phòng mới có danh sách lớp.
- **Dò PIN**: mỗi mạng được thử tối đa 40 PIN khác nhau không có phòng trong 10 phút; quá thì bị từ chối (HTTP 429). PIN đang có phòng vẫn vào được bình thường. Đếm trong bộ nhớ của từng máy chủ Cloudflare nên là giới hạn gần đúng. Hỏi trạng thái phòng (`/api/rooms/<PIN>/status`) cần đăng nhập.
- Kiểm thử: `scripts/captest.mjs`, `scripts/logintest.mjs`, `src/shared/ratelimit.test.ts`.

### Phòng đông (đến 300 người)
Mỗi phòng nhận tối đa **300 người** (người thứ 301 thấy "Phòng đã đầy"). Để phòng đông chạy được:
- Phòng chờ chỉ liệt kê **60 tên đầu** cho học sinh (kèm "…và N bạn khác"); số người vẫn đếm đủ.
- Từ **80 người** trở lên, bảng theo dõi của giảng viên được gộp cập nhật tối đa 2 lần mỗi giây (trước đây mỗi lượt trả lời gửi cả danh sách nên 300 người ở 3 câu là ~48 MB tới máy giảng viên, nay ~1,5 MB). Dưới 80 người giữ nguyên cập nhật tức thì.
- Đo trên **giả lập** (không phải Cloudflare thật): 300 người vào phòng trong ~1–2 giây, chơi hết cả hai chế độ (cả lớp và tự làm) đủ tin, báo cáo đủ 300 người. Ước tính hạn mức: chế độ cả lớp ~7.900 lượt ghi cho 20 câu, chế độ tự làm ~13.900 (hạn mức 100.000/ngày). Kiểm thử: `scripts/captest.mjs`.
- Chưa thử trên Cloudflare thật, mạng wifi đông thiết bị, hay điện thoại thật. Lần đầu dùng với lớp rất đông, nên thử trước với vài chục người. Wifi giảng đường là điểm nghẽn thường gặp hơn máy chủ.

### Chạy thử đề và thống kê theo đề
- **Chạy thử:** nút "Chạy thử" ở tab Tạo phòng (`Shift+P`), ở trình soạn đề và trong menu "⋯" của đề trong kho. Giảng viên làm thử như học sinh (A–D/1–4, Enter, Space, ← →), thấy điểm, đáp án đúng và giải thích. Chạy hoàn toàn trong trình duyệt, không tạo phòng và không tốn hạn mức Cloudflare. Thứ tự câu/đáp án giữ như trong đề.
- **Thống kê:** nhãn "Đã chơi N lần" trên từng đề (hoặc "⋯ → Thống kê") cho số buổi, tỉ lệ đúng, xu hướng qua các buổi và các câu khó nhất, tính từ 20 buổi gần nhất của đề. Chỉ gồm các buổi tạo từ đề trong kho. Cần áp migration `0006_sessions_quiz_index.sql` (Wrangler sẽ hỏi khi deploy: chọn Yes).

### Xuất Excel và pháo giấy
- **Báo cáo → "Tải Excel"**: file 5 sheet (Tổng quan, Xếp hạng, Theo câu hỏi, Đáp án đã chọn, Điểm từng câu), điểm và phần trăm là số để sắp xếp/lọc. **Kho bộ đề → "⋯ → Tải về (Excel)"**: đề theo đúng khuôn mẫu nhập, sửa xong kéo thả lại vào kho. Hai file này do `src/shared/xlsxWrite.ts` tự ghi (không cần thêm thư viện).
- **Pháo giấy** (`src/web/Confetti.tsx`): khi kết thúc buổi (máy giảng viên), khi học sinh về top 3, và ở mốc chuỗi đúng 3/5/10/15/20. Tự tắt khi hệ điều hành bật "giảm chuyển động".

### Cảnh báo hạn mức trong ứng dụng
Tab **Tạo phòng** có thẻ "Hạn mức miễn phí hôm nay": mức đã dùng (~%) và dự báo buổi sắp tạo, tính theo giới hạn 100.000 lượt ghi/ngày của Durable Object (giới hạn dễ chạm nhất). Bên cạnh có ô **Số người dự kiến** (mặc định 70). Từ 60% có nhắc nhẹ, từ 90% hoặc dự báo vượt 100% có cảnh báo đỏ; phòng chờ cũng hiện dải cảnh báo. Cảnh báo không chặn việc tạo phòng.

Đây là **ước tính** từ lịch sử các buổi đã kết thúc từ 07:00 sáng (cả hai giảng viên, vì chung một tài khoản): không tính buổi đang chạy hoặc bỏ dở, và xóa báo cáo sẽ làm số giảm. Công thức nằm ở `src/shared/usage.ts` (hằng số lấy từ số đo thử, cố ý hơi cao). Hãy đối chiếu với Cloudflare dashboard → Durable Objects → Metrics; nếu lệch nhiều thì chỉnh hai hệ số `perPQ` trong file đó.

### Họ tên thật, MSSV và biệt danh
Học sinh phải nhập **họ và tên** và **mã sinh viên**; **biệt danh** là tùy chọn.
- Họ tên: 2-60 ký tự, chỉ chữ cái (có dấu), khoảng trắng, dấu nháy, gạch nối và dấu chấm. MSSV: 4-20 chữ hoặc số, tự viết hoa, bỏ khoảng trắng. Biệt danh: tối đa 20 ký tự.
- **Tên hiển thị** trên bảng xếp hạng và phòng chờ là biệt danh nếu có, không thì họ tên. Báo cáo, Excel/CSV và màn hình giảng viên luôn có đủ "Họ và tên", "MSSV", "Biệt danh".
- Mỗi MSSV chỉ một người chơi trong phòng. Nếu MSSV đó đang kết nối ở máy khác thì bị từ chối; nếu máy cũ đã mất kết nối (hết pin, đổi máy), nhập **đúng MSSV và họ tên** sẽ nhận lại đúng người cũ (kể cả khi phòng đã bắt đầu), máy cũ mất quyền. Hai bạn trùng họ tên thì bạn sau được nhắc điền biệt danh.
- Họ tên, MSSV, biệt danh lần trước được nhớ trong trình duyệt để lần sau điền sẵn.
- Báo cáo cũ (trước khi có MSSV) vẫn xem được: cột họ tên lấy từ biệt danh cũ, MSSV để trống. Cần áp migration `0007_student_identity.sql` (`npm run deploy` tự áp, hoặc `npm run db:remote`).
- Lưu ý: đây là nhập tay, không phải xác thực; ai biết MSSV và họ tên của bạn có thể nhận lại chỗ của bạn khi máy bạn đang mất kết nối. Giảng viên có thể loại người chơi bất kỳ lúc nào.

### Danh sách lớp (chỉ sinh viên trong lớp mới vào được)
Ở bước "Danh sách lớp" khi tạo phòng, giảng viên có thể chọn một danh sách đã lưu (mặc định **không dùng**).
- **Thêm danh sách**: dán từ Excel (hai cột MSSV và Họ tên, hoặc cột Họ đệm và Tên tách riêng; có hay không dòng tiêu đề đều được), hoặc thả file CSV/Excel. Xem trước ngay số sinh viên đọc được và các dòng bị bỏ qua (MSSV trùng, dòng hỏng). Tối đa **500 sinh viên mỗi danh sách, 20 danh sách mỗi giảng viên**; danh sách của giảng viên này không thấy được ở giảng viên kia. Có thể sửa và xóa (xóa phải bấm hai lần).
- **Khi vào phòng**: MSSV phải có trong danh sách và họ tên phải khớp. So khớp **không phân biệt hoa thường, dấu và thứ tự từ** ("nguyen van an" và "An Nguyễn Văn" đều khớp "Nguyễn Văn An"). Họ tên ghi vào báo cáo luôn là tên chuẩn trong danh sách. Sai thì chỉ báo chung "MSSV hoặc họ tên chưa khớp" để không ai dò được MSSV nào có trong lớp.
- Phòng chờ hiện "đã vào a/b sinh viên". Báo cáo có mục **Vắng mặt (n/tổng)** và Excel có thêm sheet "Vắng mặt". Danh sách được chụp lại lúc tạo phòng: sửa hay xóa danh sách sau đó không làm đổi phòng đang chạy hay báo cáo cũ.
- Cần migration `0009_rosters.sql`. Kiểm thử: `scripts/rostertest.mjs`, `tests/e2e/specs/roster.mjs`, `src/shared/roster.test.ts`.

### Dữ liệu cá nhân và thời hạn lưu
Họ tên và MSSV chỉ giảng viên thấy. Hệ thống xử lý như sau:
- **Báo trước cho sinh viên** ngay ở màn hình nhập họ tên/MSSV: ai xem, dùng để làm gì, và tự xóa sau bao nhiêu ngày.
- **Tự xóa quá hạn**: báo cáo (cùng họ tên, MSSV, điểm) và danh sách lớp cũ hơn `RETENTION_DAYS` ngày bị xóa tự động (mặc định **365**; `"0"` = giữ đến khi giảng viên tự xóa). Danh sách lớp tính hạn từ lần chỉnh sửa hoặc lần dùng gần nhất. Việc dọn chạy nền tối đa 6 giờ một lần khi giảng viên dùng hệ thống, và mỗi ngày một lần nếu `wrangler.jsonc` có `"triggers": { "crons": ["0 18 * * *"] }` (1 giờ sáng Việt Nam); thiếu dòng này thì dữ liệu quá hạn nằm yên cho đến lần giảng viên dùng kế tiếp. Đặt trong `wrangler.jsonc`: `"vars": { "RETENTION_DAYS": "180" }`.
- **Ẩn danh một buổi**: nút "Ẩn danh" trong báo cáo (xác nhận hai bước) xóa vĩnh viễn họ tên, MSSV, biệt danh và danh sách lớp lưu kèm, thay bằng "Ẩn danh 1, 2, …"; điểm và thống kê giữ nguyên để còn dùng làm số liệu. Không hoàn lại được, nên tải Excel trước nếu còn cần. Buổi đã ẩn danh không được tính vào bảng "Theo sinh viên".
- Xóa báo cáo (nút thùng rác) vẫn xóa hẳn cả họ tên lẫn điểm.
- **Phòng chơi** cũng giữ họ tên, MSSV để học sinh vào xem lại bài: tự xóa **24 giờ** sau khi kết thúc (chỉ khi báo cáo đã lưu xong), và xóa ngay khi ẩn danh hoặc xóa báo cáo của buổi đó. Phòng bỏ quên (chưa kết thúc, 30 ngày không còn ai kết nối) tự kết thúc rồi xóa theo cách này; ai vào lại thì 30 ngày được tính lại từ đầu. Đổi hai mốc này ở đầu `src/worker/room.ts` (`ROOM_KEEP_MS`, `ROOM_IDLE_MS`). Kiểm thử: `src/worker/room.idle.test.ts`.
- Cần migration `0010_anonymized.sql`. Kiểm thử: `scripts/retentiontest.mjs`, `tests/e2e/specs/privacy.mjs`. Biến `PURGE_INTERVAL_MIN` chỉ để bộ kiểm thử (đặt 0 để dọn ở mọi yêu cầu); không cần đặt khi chạy thật.
- Đây là mô tả kỹ thuật, không phải tư vấn pháp lý: nếu trường có quy định riêng về lưu dữ liệu sinh viên, hãy chỉnh `RETENTION_DAYS` theo quy định đó.

### Điểm theo sinh viên qua nhiều buổi
Tab **Báo cáo → Theo sinh viên** gộp điểm theo MSSV qua tối đa 30 buổi gần nhất (lọc được theo đề): mỗi sinh viên một dòng với số buổi tham gia, tổng điểm, điểm trung bình, tỉ lệ câu đúng và điểm từng buổi (ô trống = vắng). Tìm theo MSSV hoặc họ tên; **Tải Excel** có mỗi buổi một cột. Họ tên lấy ở buổi gần nhất; cùng MSSV viết hoa hay thường đều gộp; buổi không có MSSV (báo cáo cũ) hoặc đã ẩn danh bị bỏ qua. API: `GET /api/students/summary?quizId=…&limit=…`. Kiểm thử: `scripts/summarytest.mjs`, `src/shared/summary.test.ts`.

### Soạn đề bằng biểu mẫu
Trong trình soạn có công tắc **Bảng / CSV | Biểu mẫu** (nhớ lựa chọn lần trước). Biểu mẫu là mỗi câu một thẻ: đề bài (có xem trước công thức), 4 ô phương án A-D (cần ít nhất A, B), chọn đáp án đúng (tròn = một đáp án, vuông = nhiều đáp án), thời gian, điểm, giải thích; có nút lên, xuống, nhân bản, xóa. Văn bản bảng/CSV vẫn là nguồn duy nhất: sửa ở đâu cũng đồng bộ sang bên kia, kể cả khi thả file hay dùng đề mẫu. Câu chưa hợp lệ được giữ nguyên và tô đỏ để sửa (nút "Đến câu cần sửa"); chưa lưu/chạy thử được cho đến khi hết lỗi. Nếu nội dung bảng không có dòng tiêu đề, không chuyển sang biểu mẫu được và có báo lý do.

#### Dán nhiều câu từ Word, hoàn tác, kéo thả
- **Dán từ Word** (nút cạnh "Thêm câu hỏi"): dán cả đề từ Word, Google Docs, PDF hoặc Zalo vào một ô, xem trước các câu đọc được rồi bấm **Thêm N câu** (chọn trước thời gian và điểm cơ bản cho các câu thêm vào). Nhận các kiểu: `Câu 1.`/`Câu 1:`/`Question 1`/`1.`; phương án `A.` `B)` (kể cả nhiều phương án trên một dòng); đáp án bằng dòng `Đáp án: B` (nhiều đáp án: `A, C` hoặc `A và C`), dấu `*` hoặc `✓` trước phương án, hoặc `(đúng)` sau phương án; dòng `Giải thích: …`; đề bài/phương án nhiều dòng; không đánh số thì cách nhau bằng dòng trống. Khi dán trực tiếp từ Word, phương án **in đậm, gạch chân hoặc tô đỏ** được hiểu là đáp án đúng (chỉ khi không phải mọi phương án đều như vậy). Dòng tiêu đề/phần mở đầu bị bỏ qua và được báo; câu thiếu đáp án vẫn được thêm và tô đỏ để sửa; quá 4 phương án thì giữ 4 đầu.
- **Hoàn tác khi xóa câu**: xóa câu không còn hộp thoại xác nhận; thanh "Đã xóa câu N — Hoàn tác" hiện ở đầu biểu mẫu và **không tự biến mất** (người dùng bàn phím/đọc màn hình không bị lỡ). Xóa nhiều câu thì hoàn tác lần lượt từ câu xóa gần nhất; `Ctrl+Z` cũng hoàn tác khi con trỏ không ở trong ô nhập (trong ô nhập vẫn là hoàn tác chữ của trình duyệt). Khi nội dung đề bị thay đổi từ bên ngoài biểu mẫu (nạp đề khác, sửa ở chế độ Bảng/CSV) thì danh sách hoàn tác được xóa.
- **Kéo thả đổi thứ tự**: kéo nút nắm ⋮⋮ ở đầu mỗi thẻ (chuột hoặc cảm ứng; kéo sát mép trên/dưới thì trang tự cuộn; `Esc` huỷ). Bàn phím: đưa focus vào nút nắm rồi bấm mũi tên lên/xuống, hoặc dùng nút "Chuyển câu N lên/xuống" như trước. Mỗi lần chuyển đều được đọc lên cho trình đọc màn hình.

### Kiểm thử tự động
- `npm test`: kiểm thử đơn vị (vitest). `npm run typecheck`: kiểm tra kiểu.
- `npm run e2e`: build, bật các máy chủ thử riêng (luồng *i* dùng cổng 8799+*i*, dữ liệu tách biệt trong `.e2e-state/w<i>`, kết quả ở `.e2e-out/w<i>`) rồi chạy toàn bộ kịch bản trong `tests/e2e/manifest.json` (kịch bản trình duyệt dùng `puppeteer-core` điều khiển Chrome/Edge có sẵn; đặt `CHROME_PATH` nếu không tự tìm thấy). **Chạy song song**: mặc định số luồng = một nửa số lõi CPU (tối đa 4), nên máy 8 lõi chạy xong trong khoảng 5–7 phút thay vì ~15–19 phút tuần tự (đo trên máy 2 lõi với 3 luồng: ≈ 7 phút). Kịch bản lâu nhất được chạy trước (thời gian lần trước lưu ở `tests/e2e/.timings.json`, đã bị `.gitignore` chặn). Kết quả và ảnh chụp ở `.e2e-out/` (nhật ký từng kịch bản trong `.e2e-out/logs`).
- Chạy một phần: `npm run e2e -- --only form,a11y` (khớp theo tên, cách nhau bằng dấu phẩy); `--skip-build` bỏ qua bước build; `--jobs N` chọn số luồng (`--jobs 1` = tuần tự như trước, nên dùng khi máy yếu hoặc cần gỡ lỗi; cũng đặt được bằng biến `E2E_JOBS`); `--retries N` số lần thử lại kịch bản hỏng (mặc định 1 khi chạy song song, 0 khi tuần tự; kịch bản chỉ đạt sau khi thử lại vẫn bị **liệt kê riêng** trong kết quả để bạn biết là chập chờn, nhật ký lần hỏng ở `.e2e-out/logs/<tên>.attempt1.log`). `npm run check` chạy cả ba bước.
- `.github/workflows/ci.yml` chạy cả bộ này trên GitHub Actions mỗi lần đẩy mã hoặc mở pull request.
- Tất cả chạy trên giả lập (Wrangler dev/Miniflare, Chrome headless), chưa chạy trên Cloudflare thật hay điện thoại thật.

### Khả năng tiếp cận
`tests/e2e/specs/a11y.mjs` quét bằng **axe-core** (WCAG 2.0/2.1/2.2 mức A và AA, cộng các thực hành tốt) ở các màn hình chính của học sinh và giảng viên, cả giao diện sáng và tối, với "giảm chuyển động" bật: đăng nhập, tạo phòng, kho đề, trình soạn (bảng và biểu mẫu), chạy thử, phòng chờ, đang hỏi, lộ đáp án, kết quả cuối, báo cáo. Vi phạm mức nghiêm trọng làm kịch bản hỏng. Có thêm kiểm tra bàn phím (Tab, chỉ báo focus), ngôn ngữ trang, tên truy cập của điều khiển, canvas pháo giấy ẩn với trình đọc màn hình, luật giảm chuyển động.
**Thông báo cho trình đọc màn hình khi chơi** (vùng `aria-live` ẩn, `src/web/announce.tsx`; học sinh và giảng viên đều có): khi sang câu mới đọc "Câu N trên M", chế độ chọn nhiều đáp án, thời gian, đề bài và các phương án (đúng thứ tự đang hiện, công thức toán đọc thành lời, ví dụ `\frac{5}{6}` → "5 phần 6"); "Còn 10 giây", "Còn 5 giây" và "Hết giờ" (học sinh đã trả lời rồi thì không nhắc nữa; câu ≤ 10 giây bỏ mốc 10 giây); khi có kết quả: đúng/sai, điểm, đáp án đúng, hạng; khi kết thúc: hạng của mình. Giảng viên nghe thêm mốc "một nửa lớp"/"cả lớp đã trả lời" thay vì đọc từng lượt trả lời (để khỏi ồn khi lớp đông). Đồng hồ hiển thị vẫn không đọc từng giây. Kiểm thử bằng `tests/e2e/specs/srlive.mjs` (ghi lại nội dung vùng thông báo theo thời gian thực).

Quét tự động chỉ bắt được một phần vấn đề (thường dưới nửa); chưa thử với trình đọc màn hình thật (NVDA, VoiceOver, TalkBack).

## Đưa lên GitHub

Bấm đúp `push-github.bat`. Nếu có file `COMMIT_MSG.txt` (mỗi bản cập nhật kèm một file), script dùng nội dung đó làm commit message. Lịch sử thay đổi nằm ở `CHANGELOG.md`. Kho đang để Public nên tuyệt đối không đưa mã bí mật vào code: mã thật chỉ đặt bằng `npx wrangler secret put`, mã chạy máy nằm trong `.dev.vars` (đã bị `.gitignore` chặn).
