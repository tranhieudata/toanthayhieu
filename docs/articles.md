# Bài viết tại /bai-viet

- `/bai-viet`: danh sách bài viết công khai, tìm theo tiêu đề/tóm tắt và lọc chuyên mục.
- `/bai-viet/write`: admin soạn bài mới.
- `/bai-viet/:slug`: đọc bài viết. Bản nháp chỉ admin xem được.
- `/bai-viet/:slug/edit`: admin sửa bài, xuất bản, chuyển về nháp hoặc xóa.
- `/bai-viet?manage=true`: admin xem cả bài đã đăng và bản nháp.

Menu quản trị có mục **Bài viết & SEO**. Trình soạn thảo hỗ trợ ảnh tải lên và công thức toán (nút công thức hoặc `$...$`, `$$...$$`). Lưu nháp được phép chưa có nội dung; xuất bản cần tiêu đề và nội dung. Lưu sau khi ảnh tải lên hoàn tất. Bài viết được lưu trong collection `articles` của MongoDB, tách khỏi bài học và khóa học.

Thông tin SEO gồm đường dẫn slug duy nhất, tiêu đề SEO, mô tả SEO, canonical và dữ liệu có cấu trúc Article. Nếu không nhập tiêu đề/mô tả SEO thì dùng tiêu đề/tóm tắt bài viết. Đây là ứng dụng React SPA: metadata được cập nhật khi chạy JavaScript; chưa có SSR/prerender, sitemap hay HTML metadata riêng trong phản hồi ban đầu cho bot chia sẻ mạng xã hội.

API: `GET /api/articles` (tham số `q`, `category`, `page`, `manage`), `GET /api/articles/:slug`; `POST /api/articles`, `PUT /api/articles/:id`, `DELETE /api/articles/:id` yêu cầu token admin. Danh sách tối đa 12 bài/trang và không trả nội dung đầy đủ.

Kiểm tra: `cd frontend && npm run build`; `cd backend && node --test test/articles.test.js`. Kiểm tra API dùng MongoDB local và database tạm có tiền tố `articles_test_`, tự xóa sau khi chạy.

## Chuyển đường dẫn

Triển khai backend trước hoặc cùng lúc với frontend. Trang tổng hợp gọi `GET /api/articles?overview=1` để lấy hai bài công khai mới nhất mỗi chuyên mục. Danh sách đầy đủ nằm ở `/bai-viet?page=1`. Ảnh bìa `coverImage` là tùy chọn. Không cần chuyển dữ liệu, đổi slug, đổi khóa Dot hay sửa đường dẫn API.

Vite dev và preview trả HTTP 301 cho đường dẫn cũ. React Router chuyển hướng dự phòng trên hosting tĩnh nếu yêu cầu được trả về index.html. Khi triển khai bản build trên máy chủ khác, đặt chuyển hướng HTTP 301 trước quy tắc trả trang SPA. Ví dụ cho Nginx trong khối server của frontend, giữ nguyên tham số truy vấn.

```nginx
rewrite ^/new(/.*)?$ /bai-viet$1 permanent;
```

Giữ quy tắc phục vụ index.html cho /bai-viet và các trang con. Xác minh /new?manage=true và /new/ten-bai-viet đều trả 301 tới đúng URL mới, sau đó URL mới trả 200. Không đổi /admin/exams/new hoặc /admin/lessons/new. Nếu có sitemap, liên kết quảng bá hoặc quy tắc đo lường bên ngoài, cập nhật sang /bai-viet.
