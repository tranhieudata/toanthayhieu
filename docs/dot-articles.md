# Đăng bài Toán Thầy Hiếu bằng Dot

## Kết nối qua trình duyệt

1. Triển khai cả backend và frontend. Trang web phải truy cập được từ trình duyệt dùng cho Dot. Dùng HTTPS khi đưa lên mạng.
2. Đăng nhập quản trị trên trình duyệt của bạn. Mở **Bài viết & SEO → API cho Dot** tại `/new?manage=true`.
3. Chọn **Tạo khóa**. Mặc định khóa chỉ tạo nháp. Để Dot có thể đăng công khai, bật **Cho phép khóa mới xuất bản công khai** trước khi tạo. Mỗi quản trị viên có một khóa hiệu lực 90 ngày. Thay khóa sẽ vô hiệu hóa khóa cũ.
4. Sao chép khóa vào trình quản lý mật khẩu. Máy chủ chỉ giữ mã băm. Không đưa khóa vào chat, URL, mã nguồn hoặc ảnh chụp màn hình.
5. Yêu cầu Dot mở đường dẫn **Trang nhập bài** ở mục API cho Dot, tức `/dot/articles` trên website của bạn. Khi Dot chuyển quyền điều khiển trình duyệt, kiểm tra đúng tên miền và tự nhập khóa, bấm **Kết nối**, rồi trả quyền điều khiển. Không đăng nhập tài khoản quản trị trên trang này.
6. Dot nhập bài và bấm **Xem trước**, sau đó **Lưu nháp** hoặc **Xuất bản công khai** theo quyền và yêu cầu của bạn. Khóa nằm trong bộ nhớ tab. Tải lại hoặc rời trang sẽ cần kết nối lại. Để làm nhiều bài liên tiếp, bấm **Viết bài tiếp theo**.
7. Xem và sửa nháp tại `/new?manage=true`. Bài công khai có địa chỉ `/new/{slug}`. Bấm **Thu hồi khóa** khi ngừng cấp quyền.

Trang nhập bài là giao diện web gọi REST API. Việc triển khai không tự cài plugin hoặc kết nối Dot vào tài khoản ChatGPT.

## Mẫu giao việc cho Dot

> Mở https://TEN-MIEN-CUA-TOI/dot/articles và để tôi nhập khóa khi cần. Viết một bài Toán 8 về đường trung bình của tam giác cho học sinh mới học. Viết bằng tiếng Việt. Chọn chuyên mục Kiến thức, đặt tiêu đề cụ thể, tóm tắt ngắn, tiêu đề SEO và mô tả riêng. Dùng ## cho các mục, ### cho mục con và $...$ cho công thức. Nêu định nghĩa, ví dụ có lời giải, lỗi thường gặp và hai bài tự luyện. Kiểm tra lại kết quả toán học. Chỉ dẫn nguồn và đặt liên kết khi đã kiểm tra được. Xem trước, lưu nháp rồi báo lại tiêu đề và đường dẫn. Không đăng công khai.

Thay tên miền trong mẫu. Khi muốn đăng ngay, cấp khóa có quyền xuất bản và đổi câu cuối thành “Sau khi kiểm tra bản xem trước, xuất bản công khai và gửi lại liên kết bài đã đăng”. Nếu bài đã được lưu nháp, quản trị viên mở chính bản nháp đó để xuất bản.

## REST API cho công cụ có thể gửi HTTP

Dùng địa chỉ API hiển thị trong bảng quản trị nếu máy chủ API khác tên miền web. Mọi yêu cầu của Dot dùng `Authorization: Bearer <khóa>` và `Content-Type: application/json`.

| Phương thức và đường dẫn | Kết quả |
| --- | --- |
| POST /api/articles/dot/verify | Gửi `{}`, nhận `canPublish` |
| POST /api/articles/dot/preview | Trả nội dung đã định dạng cùng các trường SEO, không lưu |
| POST /api/articles/dot | Tạo bài mới, trả HTTP 201 cùng bài viết, slug và trạng thái |

Ví dụ lưu nội dung sau vào `article.json`. Trong tệp JSON, ký tự gạch chéo ngược của LaTeX cần viết hai lần.

```json
{
  "title": "Đường trung bình của tam giác và cách tính độ dài",
  "category": "Kiến thức",
  "slug": "duong-trung-binh-cua-tam-giac",
  "excerpt": "Cùng tìm đoạn thẳng nối hai trung điểm và tính độ dài của nó.",
  "seoTitle": "Đường trung bình của tam giác và ví dụ Toán 8",
  "seoDescription": "Học cách nhận biết đường trung bình trong tam giác và tính độ dài bằng một nửa cạnh đối diện qua ví dụ có lời giải.",
  "content": "## Định nghĩa\nĐường trung bình của tam giác là đoạn thẳng nối trung điểm hai cạnh của tam giác.\n## Ví dụ\nCho tam giác $ABC$ có $BC=10$ cm. Gọi $M,N$ lần lượt là trung điểm của $AB,AC$.\n### Lời giải\nTheo định lý đường trung bình, $MN=\\frac{BC}{2}=5$ cm.",
  "status": "draft"
}
```

Ví dụ PowerShell với biến môi trường DOT_ARTICLE_KEY đã được cấp qua kho bí mật. Thay tên miền trước khi chạy.

```powershell
$url = 'https://TEN-MIEN-API/api/articles/dot'
$headers = @{ Authorization = "Bearer $env:DOT_ARTICLE_KEY" }
$body = [System.IO.File]::ReadAllBytes((Resolve-Path article.json).Path)
Invoke-RestMethod -Method Post -Uri "$url/preview" -Headers $headers -ContentType 'application/json' -Body $body
# Chỉ chạy dòng sau khi muốn tạo bài
Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body $body
```

- Bắt buộc có `title` (tối đa 200 ký tự) và `content` (tối đa 100.000 ký tự). Nhập văn bản, mỗi dòng là một đoạn. Hỗ trợ `##`, `###`, `**in đậm**`, danh sách `- ` hoặc `1. `, liên kết `[tên](https://...)` hoặc `[tên](/new/slug)`, công thức `$...$` và `$$...$$`. HTML thô hiển thị như văn bản.
- `category` mặc định **Kiến thức**. Các lựa chọn khác gồm **SEO web**, **Bài toán & lời giải**, **Chia sẻ**, **Khác**.
- Có thể bỏ qua `slug`, `excerpt`, `seoTitle`, `seoDescription`. Máy chủ tạo đường dẫn không dấu, rút gọn nội dung cho phần tóm tắt và mô tả, lấy tiêu đề bài làm cơ sở cho tiêu đề SEO. Nên viết riêng mô tả để tránh lặp. Trang đọc dùng tiêu đề, mô tả, canonical và dữ liệu có cấu trúc Article.
- `status` mặc định là `draft`. Chỉ gửi `published` khi được phép đăng. API không sửa, xóa hay xuất bản lại bài đã có. Tác giả là chủ khóa.
- HTTP 400 nghĩa là sai dữ liệu, 401 là khóa sai, hết hạn hoặc đã thu hồi, 403 là thiếu quyền, 409 là slug đã có, 415 là sai định dạng. Khi mất phản hồi hoặc gặp 409, kiểm tra bài đã có trước khi thử lại. Không tự đổi slug để đăng trùng.
