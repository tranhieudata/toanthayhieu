# Telegram trợ lý quản trị

Vào **Cài đặt → Telegram**. Tạo bot riêng bằng `@BotFather` → `/newbot`, nhập token và địa chỉ website, lưu cấu hình, tạo liên kết xác nhận tài khoản. Mở liên kết trên Telegram và bấm Start. Sau khi kết nối, bật thông báo, lưu lại và gửi tin thử.

Bot thực hiện đầy đủ lệnh và nút quản trị trong chat riêng và nhóm đã liên kết, chỉ chấp nhận tài khoản Telegram đã xác nhận. Tài khoản web thực hiện kết nối phải còn quyền admin. Token được mã hóa AES-256-GCM, không trả về trình duyệt. Khóa mã hóa lấy từ `TELEGRAM_ENCRYPTION_KEY`, hoặc `JWT_SECRET` nếu chưa đặt khóa riêng; cần giữ khóa này cố định qua các lần triển khai. Thay khóa sẽ cần nhập lại token.

## Gửi thông báo vào nhóm

Trong **Cài đặt → Telegram → Nơi nhận thông báo tự động**:

1. Thêm bot vào nhóm và đặt làm quản trị viên. Tài khoản Telegram riêng đã liên kết với web cũng cần là chủ nhóm hoặc quản trị viên của nhóm.
2. Bấm **Tạo mã kết nối nhóm**, sao chép lệnh `/connectgroup@ten_bot <mã>` rồi gửi vào nhóm bằng chính tài khoản đã liên kết. Mã dùng một lần và hết hạn sau 10 phút. Nếu dùng nhóm có chủ đề (forum), gửi lệnh ngay trong chủ đề muốn nhận thông báo.
3. Sau khi xác nhận thành công, bật **Gửi thông báo tự động vào nhóm**. Có nút gửi thử và ngắt kết nối nhóm riêng.

Nếu Telegram báo **“You already in the group”**, bot đã ở trong nhóm nên không cần thêm lại bằng liên kết `startgroup`. Trên website bấm **Tạo mã kết nối nhóm** → **Sao chép lệnh xác nhận nhóm**, mở nhóm hiện có và dán gửi lệnh đó bằng tài khoản đã liên kết. Bước thêm bot chỉ cần cho nhóm chưa có bot; liên kết website được xác nhận qua lệnh `/connectgroup`, không phải nút thêm bot.

Có thể bật chat riêng, nhóm hoặc cả hai. Nút bật/tắt nơi nhận lưu ngay.

Nhóm hỗ trợ tất cả lệnh, nhận ảnh, nút công việc, cập nhật trạng thái/nhận xét, tóm tắt và lưu nhật ký, xác nhận chấm AI và xem phiếu kết quả. Gõ `/help` (hoặc `/help@ten_bot`) trong nhóm để xem lệnh. Chỉ tài khoản Telegram đã liên kết được thực hiện; thành viên khác không được dùng nút quản trị. Bot bỏ qua trao đổi thông thường trong nhóm, lệnh gửi cho bot khác và nhóm chưa liên kết.

Kết quả và lỗi trả về ngay tại chat/chủ đề nơi thầy yêu cầu. Phiên nhận ảnh, ghi nhận xét và bản nháp tóm tắt được tách theo chat, chủ đề, tài khoản và lần liên kết nhóm; không ghi nhầm sang phiên chat riêng. Nút bấm ràng buộc với đúng nhóm/chủ đề và người quản trị. Các tác vụ AI/tóm tắt giữ nguyên nơi nhận kể cả xử lý sau; hoạt động khi tắt thông báo nhóm tự động, miễn trợ lý vẫn bật và nhóm vẫn liên kết. Ngắt nhóm hủy tác vụ còn chờ và xóa phiên nhóm; không ảnh hưởng phiên riêng.

Mỗi nơi nhận có hàng đợi và khóa chống lặp riêng; thử lại nhóm bị lỗi không gửi lại tin đã thành công trong chat riêng. Bot chưa được liên kết nhóm sẽ không gửi vào nhóm nào.

## Tính năng

- Bot gửi thông báo tự động sau khi buổi dạy trong ngày đã kết thúc và tóm tắt đã được lưu. Mỗi nơi nhận có một thông báo cho mỗi buổi. Ngày dạy được tính theo giờ Việt Nam (UTC+7).
- Dùng nút trong lịch để mở đúng lớp, ngày, bài và ca học, xác nhận đã chuẩn bị, cập nhật đã dạy xong hoặc dạy một phần và nhập nhận xét.
- Mỗi dòng ghi chú kế hoạch là một việc; `/vieccanlam` để hoàn thành hoặc dời đến 08:00 hôm sau. Có thể đánh dấu hoàn thành trên trang cài đặt web.
- `/homnay`, `/tuan`, `/chuacham`, `/hocphi`, `/help`.
- `/tomtat` → chọn buổi → bot tạo bản nháp từ đúng bài học và link bài tập. Có thể sửa bằng tin nhắn rồi chọn **Lưu buổi dạy**, **Lưu & đã dạy xong** hoặc **Lưu & dạy một phần**. `/luubuoi` mở luồng nhập/lưu thủ công. Thêm ngày để chọn buổi khác, ví dụ `/tomtat 04/11/2026` hoặc `/luubuoi 2026-11-04`.
- Với `/tomtat` và `/luubuoi`, bot ghi tóm tắt vào nhật ký khi thầy bấm lưu. Bản nháp hết hạn sau 30 phút. Khi thầy sửa nội dung, các nút của bản cũ hết hiệu lực. Nếu nhật ký vừa được chỉnh trên web, bot báo xung đột. Dùng `/huy` để bỏ bản nháp.
- Gửi ảnh hoặc `/nopbai` → chọn lớp → đề/bài tập thuộc lớp → học sinh trong lớp → gửi thêm ảnh → Lưu ảnh. Mỗi lượt tối đa 20 ảnh JPEG/PNG/WebP, mỗi ảnh tối đa 10 MB. `/xong` mở lại bước chọn/lưu, `/huy` hủy phiên nhập. Phiên hết hạn sau 30 phút.
- Chấm AI cần xác nhận. Dùng cùng controller chấm trên website, giữ quy tắc đáp án của thầy; phiếu trả về đúng chat/nhóm/chủ đề yêu cầu, có liên kết mở bản in/PDF trên web. Bot không tự gửi điểm hay tin nhắn cho phụ huynh khác.

## Vận hành

Backend tự chạy worker sau khi kết nối MongoDB; không cần cron riêng hoặc webhook công khai. Worker kiểm tra Telegram mỗi 15 giây và lên lịch thông báo mỗi phút. Vì dùng `getUpdates`, bot phải không có webhook của hệ thống khác. Máy chủ cần hoạt động liên tục và truy cập được `https://api.telegram.org`.

MongoDB giữ cấu hình, hàng đợi gửi, phiên nhập, nút thao tác và công việc. Lease bảo đảm chỉ một worker xử lý tại một thời điểm nếu chạy nhiều process. Thông báo có khóa chống gửi lặp, thử lại có giãn cách và tôn trọng giới hạn Telegram. Nút có hạn dùng và chỉ chạy một lần. Trước khi gửi, bot kiểm tra lại ngày, trạng thái buổi dạy và bản tóm tắt đã lưu. Lỗi mạng ngay sau khi Telegram đã nhận tin vẫn có thể gây gửi lặp khi thử lại (Bot API không có idempotency key).

Giờ yên lặng áp dụng cho thông báo tự động; lệnh thầy chủ động gửi vẫn được trả lời. AI do thầy xác nhận có thể chạy trong giờ yên lặng. Tác vụ AI lỗi/gián đoạn không tự chạy lại để tránh chấm và tính phí lặp; kiểm tra web rồi yêu cầu chấm lại. Chưa có Bot Token thì worker không gọi ra Telegram.

Dùng `/hocphi` để xem học phí chưa thanh toán trong tháng hiện tại và `/chuacham` để xem bài cần chấm.

## Kiểm thử

```
node --test test/telegram.test.js test/telegram-integration.test.js
```

Kiểm thử tích hợp tạo database `telegram_test_*` riêng trên MongoDB localhost, giả lập Bot API và xóa database thử nghiệm sau khi chạy. Không dùng token thật, không gửi tin thật, không gọi mô hình AI thật.

Tài liệu API: https://core.telegram.org/bots/api
