# Hướng dẫn chạy ứng dụng ngoài Replit (Railway / VPS / Local)

Dự án này đã được cấu hình để có thể chạy trên các nền tảng như Railway, VPS hoặc máy tính cá nhân.

## 1. Yêu cầu hệ thống
- Đã cài đặt **Node.js** (Phiên bản 16 trở lên).
- Đã cài đặt **npm** (thường đi kèm với Node.js).

## 2. Cách chạy trên máy tính cá nhân (Local) / VPS
1. Giải nén file dự án.
2. Mở terminal/cmd tại thư mục dự án.
3. Chạy lệnh cài đặt thư viện:
   ```bash
   npm install
   ```
4. Chạy ứng dụng:
   ```bash
   node server.js
   ```
5. Truy cập vào địa chỉ: `http://localhost:5000`

## 3. Cách chạy trên Railway.app
1. Tạo một tài khoản trên [Railway.app](https://railway.app/).
2. Chọn **New Project** -> **Deploy from GitHub repo** (nếu bạn đã đưa code lên GitHub) hoặc sử dụng **Railway CLI** để đẩy trực tiếp từ máy.
3. Railway sẽ tự động nhận diện file `server.js` và `Procfile` để chạy.
4. Đảm bảo cấu hình Port là **5000** trong phần Variables của Railway nếu cần thiết (thường Railway tự nhận diện).

## 4. Cấu hình Cloudflare
- Nếu bạn sử dụng Cloudflare để bảo mật:
  1. Trỏ tên miền của bạn về IP của VPS hoặc URL của Railway.
  2. Bật chế độ **Proxy** (đám mây màu vàng).
  3. Trong phần SSL/TLS, chọn chế độ **Full** hoặc **Full (strict)**.

## Lưu ý quan trọng:
- Toàn bộ dữ liệu (người chơi, kịch bản, cược) được lưu trong file `db.json`. Khi chuyển máy, hãy nhớ mang theo file này.
- Các video kịch bản iCloud được lưu trong thư mục `videos/`.
