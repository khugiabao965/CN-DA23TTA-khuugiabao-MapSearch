# Xây dựng ứng dụng Web bản đồ tương tác hỗ trợ tìm kiếm và hiển thị địa điểm

Đồ án chuyên ngành, học kỳ 1, năm học 2026-2027.

- **Sinh viên thực hiện:** Khưu Gia Bảo - MSSV 110123004 - Lớp DA23TTA
- **Giảng viên hướng dẫn:** ThS. Lê Minh Tự
- **Email:** ........
- **Điện thoại:** ........

Ứng dụng hiển thị bản đồ OpenStreetMap bằng Leaflet, tìm địa điểm tại Việt Nam qua Nominatim, xem địa chỉ khi bấm bản đồ, định vị, chỉ đường bằng ô tô và lưu địa điểm yêu thích. Phần mở rộng gồm tài khoản người dùng và trang quản trị, chạy trên Node.js, Express và SQLite.

![Tìm kiếm địa điểm](scr/web-ban-do/docs/screenshots/tim-kiem-va-luu.jpg)

## Cài đặt

Xem [setup/HUONG_DAN_CAI_DAT.md](setup/HUONG_DAN_CAI_DAT.md). Mô tả chi tiết ứng dụng nằm trong [scr/web-ban-do/README.md](scr/web-ban-do/README.md).

## Cấu trúc thư mục

| Thư mục | Nội dung |
|---|---|
| `setup/` | Hướng dẫn cài đặt và tạo dữ liệu thử |
| `scr/web-ban-do/` | Mã nguồn, kiểm thử, tài liệu thiết kế |
| `progress-report/` | Báo cáo tiến độ |
| `thesis/doc/`, `thesis/pdf/` | Đề cương và quyển báo cáo |
| `thesis/html/` | Tài liệu dạng web (chưa có) |
| `thesis/abs/` | Slide, video báo cáo (chưa có) |
| `thesis/refs/` | Danh mục tài liệu tham khảo |

## Kiểm thử

Ngày 28/12/2026: 63/63 ca kiểm thử API và cơ sở dữ liệu đạt; 31/31 ca kiểm thử giao diện đạt trên Chrome 159 và Edge 159. Chưa kiểm trên điện thoại thật. Chi tiết ở [kiem-thu.md](scr/web-ban-do/docs/kiem-thu.md).
