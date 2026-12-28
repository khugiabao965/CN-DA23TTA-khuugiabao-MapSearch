# Hướng dẫn cài đặt

Yêu cầu: Node.js 22.16 trở lên và có kết nối Internet.

```powershell
cd scr/web-ban-do
npm ci
npm run db:seed                   # Dữ liệu thử; ghi lại mật khẩu được in ra
npm run create-admin -- quantri   # Tạo quản trị viên, nhập mật khẩu khi được hỏi
npm start
```

Mở <http://localhost:3000>.

`npm run db:seed` tạo dữ liệu thử dùng trong báo cáo: 4 tài khoản (`demo.admin`, `demo.an`, `demo.binh`, `demo.khoa`) và 7 lượt lưu tại 4 địa điểm. Tài khoản `demo.khoa` đang bị khóa.

Chạy kiểm thử:

```powershell
npm test                      # 63 ca cho API và cơ sở dữ liệu
npm run test:ui -- chrome     # 31 ca giao diện; thay chrome bằng msedge để chạy trên Edge
```

Biến môi trường nằm trong `scr/web-ban-do/.env.example`.
