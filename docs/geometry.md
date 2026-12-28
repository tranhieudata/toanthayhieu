# Mô phỏng hình học

Trang công khai `/mo-phong` (quản trị viên mở từ thanh bên trái, `/admin/mo-phong`): nhập đề hình học bằng tiếng Việt, nhận hình vẽ; hình không gian xoay được.

- Toàn bộ xử lý nằm trong trình duyệt (`frontend/src/geometry`). Không có API, cơ sở dữ liệu, dịch vụ AI hay thư viện 3D, nên VPS chỉ gửi file tĩnh. Trang được tải riêng khi có người mở.
- `text.js` chuẩn hóa văn bản (bỏ dấu, đọc LaTeX đơn giản), `build.js` dựng tọa độ, `render.js` vẽ SVG và tìm nét khuất, `examples.js` chứa đề mẫu.
- Công cụ đọc theo các mẫu câu quen thuộc, không hiểu mọi cách diễn đạt. Câu không dựng được hiện trong khung cảnh báo. Dữ kiện còn thiếu được vẽ theo tỉ lệ minh họa.
- `lines.js` lo đường thẳng có tên (d, a, xy, d₁), điểm nằm ngoài/thẳng hàng, hai đường tròn và mặt phẳng (P), (Q).
- `concur.js` lo các đường đồng quy (phân giác, cao, trung tuyến, trung trực), đường trung trực và các câu viết tắt như “Oz là tia phân giác”.
- Muốn thêm mẫu câu: thêm một luật `on(...)` trong hàm `collect` của `build.js` hoặc `collectLines` của `lines.js`, viết trên văn bản không dấu. Bộ câu mẫu để kiểm tra nằm trong `frontend/test/geometry-corpus.txt`.
- Nút “Toàn màn hình” phóng khung hình; Esc để thoát. Máy không hỗ trợ (iPhone) thì khung hình phủ kín trang.
- Thời gian mỗi bước dựng (0,5–10 giây) được nhớ trong trình duyệt.

## Copy công thức

`frontend/src/utils/copyTex.js` chặn thao tác copy trên toàn trang: công thức KaTeX trong vùng chọn được thay bằng mã gốc `$...$` (công thức riêng dòng là `$$...$$`). Vùng chọn không có công thức và khung soạn thảo giữ cách copy mặc định.

## Hình trong trình soạn thảo

- Nút “Hình học” trên thanh công cụ của `RichTextEditor.jsx` mở `GeometryDialog.jsx`. Hình được chèn dưới dạng ảnh PNG qua API tải ảnh sẵn có; đề, góc nhìn và tùy chọn nằm trong thuộc tính `data-geometry` của ảnh để mở lại bằng “Sửa hình”.
- Bấm vào ảnh bất kỳ thì `ImageToolbox.jsx` hiện thanh chỉnh và bốn góc kéo ngay tại ảnh. Ảnh không có `data-geometry` thì không có nút “Sửa hình”.
- `stickyToolbar.js` giữ thanh công cụ của trình soạn thảo ở mép trên khi cuộn bài dài.

Kiểm tra: `npm.cmd run test:geometry`, `npm.cmd run test:editor-images` và `npm.cmd run build` trong frontend.
