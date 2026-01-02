# Overview

This project is a Vietnamese-language simulated gambling game system (Tài Xỉu - Over/Under dice game) designed as a demo and training platform. It features real-time betting with live camera streaming from an admin to players using mobile devices. The application is a single web-based platform offering real-time video, live betting with multiple bet types, session-based authentication, balance management, and an admin dashboard with betting statistics.

The business vision is to provide an interactive simulation environment for the Tài Xỉu game, offering an engaging experience for players and robust control for administrators. It aims to be a highly accessible and easily deployable demonstration of real-time web application capabilities suitable for educational, demonstrative, and casual gaming contexts.

# Quy Tắc Hệ Thống (Bắt Buộc Tuân Thủ Tuyệt Đối)

## 1. Loại Bỏ Con Số 8 Giây Mặc Định
- **QUY TẮC**: Toàn bộ hệ thống KHÔNG ĐƯỢC phép sử dụng con số 8 giây mặc định cho bất kỳ khoảng chờ nào.
- **Cơ chế thay thế**: Sử dụng giá trị từ thanh trượt (Slider) 0-10 giây được lưu trong `localStorage` với biến `autoCloseDelaySeconds`.
- **Hàm đồng bộ**: Phải luôn gọi `syncModalDelay(val)` để đảm bảo giá trị đồng nhất giữa modal chọn xúc xắc và bảng cài đặt chính.

## 2. Logic Vận Hành Của Thanh Trượt (QUAN TRỌNG)
- **Trong Timeline (Tự động)**: 
  - Khi thêm điểm "Công Bố" (Announce), hệ thống phải tự động tính toán và đặt điểm "Ngưng Cửa" (Close) nằm **TRƯỚC** điểm Công Bố một khoảng thời gian bằng đúng giá trị thanh trượt.
  - Công thức: `closeTime = announceTime - delaySeconds`.
- **Khi Công Bố Thủ Công (Manual)**:
  - Nếu chế độ "Tự động" được bật, sau khi nhấn nút Công Bố, hệ thống phải **ĐỢI** một khoảng thời gian bằng giá trị thanh trượt rồi mới thực hiện **TỰ ĐỘNG MỞ CỬA** ván mới.
  - Mục đích: Để người chơi có đủ thời gian xem kết quả trước khi sang ván tiếp theo.

## 3. Xử Lý Tua Video (Seek)
- Khi người dùng tua video nhanh hoặc thủ công, hệ thống phải reset lại trạng thái `triggeredMarkers`.
- Các marker có thời gian lớn hơn vị trí hiện tại của video phải được xóa khỏi danh sách đã thực thi để đảm bảo chúng sẽ kích hoạt lại khi video chạy tới.

# Recent Changes

## 2026-01-01: Hoàn Thành Hệ Thống Điều Khiển Thời Gian Tùy Chỉnh

### Thay đổi 1: Đồng bộ hóa toàn diện thanh trượt
- Đã di chuyển thanh trượt vào trực tiếp Modal chọn xúc xắc để Admin thao tác nhanh.
- Xóa bỏ mọi đoạn code fix cứng 8 giây trong logic Timeline và logic Công bố.

### Thay đổi 2: Sửa logic Ngưng cửa & Mở cửa
- Đã sửa lại để Ngưng cửa luôn xảy ra TRƯỚC khi Công bố trong Timeline.
- Đã sửa lại để thanh trượt điều khiển thời gian chờ MỞ CỬA ván mới sau khi Công bố thủ công.

### Thay đổi 4: Hiển thị sự kiện iCloud trong danh sách kịch bản
- Cập nhật hàm `loadVideoTimelines` để luôn hiển thị 3 sự kiện iCloud (1111, 2222_2, 3333) trong danh sách kịch bản (Timeline Manager).
- Các sự kiện này được đánh dấu "SỰ KIỆN VĨNH VIỄN" và không thể bị xóa bởi Admin.
- Sắp xếp các sự kiện này lên đầu danh sách để dễ dàng lựa chọn.
- Đồng bộ markers tự động khi chọn từ danh sách kịch bản hoặc danh sách video.

## 2025-12-20: Thêm Tính Năng Phát Video Cloudflare Stream + Auto-Play

### Tính Năng 1: Phát Video Cloudflare Stream Trực Tiếp
- **Vấn đề**: User muốn phát video từ Cloudflare Stream URL trực tiếp mà không cần upload
- **Giải pháp**: Thêm input field và hàm phát video từ external URL
  - Nút "☁️ PHÁT TỪ CLOUDFLARE STREAM" trong admin panel
  - Input field để nhập URL Cloudflare Stream
  - Kiểm tra URL hợp lệ tự động
  - Phát ngay lập tức sau khi nhập
- **Cách sử dụng**:
  1. Dán URL Cloudflare Stream vào input
  2. Bấm nút "☁️ PHÁT TỪ CLOUDFLARE STREAM"
  3. Video phát ngay (có âm thanh cho Player)

### Tính Năng 2: Tự Động Load, Phát Video & Fullscreen
- **Vấn đề**: Admin muốn video tự động load, phát khi mở trang, và chiếm toàn bộ màn hình
- **Giải pháp**: 
  - Thêm hàm `autoLoadAndPlayFirstVideo()`
  - Cải tiến CSS để video lấp đầy toàn bộ admin screen
- **Cách hoạt động**:
  - Video đầu tiên tự động được chọn và phát ngay khi Admin đăng nhập
  - Video chiếm toàn bộ diện tích screen (fullscreen)
  - Tự động stream đến Player
  - Không cần bấm nút gì cả
- **CSS Changes**:
  - `.camera-section`: Đổi từ `height: 30vh` → `flex: 1` (chiếm hết không gian)
  - `#adminCamera` & `#adminVideo`: Thêm `flex: 1` để fill screen

### Tính Năng 3: Debug Logs Cho Freeze Position
- Thêm log `🎬 FREEZE ACTIVE` mỗi 30 frame để theo dõi đứng hình
- Hiển thị pixel position, percentage, startX, freezeWidth trong log
- Giúp debug các vấn đề về vị trí đứng hình

## 2025-11-27: Thêm Tính Năng Phát Video Siêu Nhanh Từ Thiết Bị

### Tính Năng Mới: Phát Video Từ Máy (Không Cần Upload)
- **Vấn đề**: Upload video 5GB lên server mất rất nhiều thời gian
- **Giải pháp**: Thêm tính năng phát video trực tiếp từ thiết bị bằng Blob URL
  - Nút "⚡ PHÁT VIDEO TỪ MÁY (SIÊU NHANH)" trong admin panel
  - Tạo Blob URL từ file local, phát ngay lập tức không cần upload
  - Hỗ trợ chọn nhiều video cùng lúc
  - Video được stream qua socket.io giống như camera mode
- **Phân biệt nguồn video**:
  - ⚡ (màu cam): Video từ máy (local) - siêu nhanh
  - ☁️ (màu xanh): Video từ server - có âm thanh cho Player
- **Lưu ý**: Video local chỉ có hình, không có âm thanh cho Player

### Tính Năng Mới: Chế Độ Phát Liên Tục (Playlist Mode)
- Thêm toggle "Phát liên tục" trong thư viện video
- Khi bật: Video tự động chuyển sang bài tiếp theo khi kết thúc
- Nút điều khiển: ⏮️ Trước | 🔀 Trộn | ⏭️ Sau
- Lưu trạng thái vào localStorage để nhớ preference

## 2025-11-23: Sửa và Cải Tiến Thanh Tua Điều Khiển Vị Trí Đứng Hình

### Thay Đổi 1: Sửa Thanh Tua Video Phía Trên (Viewer) - CHIỀU DỌC
- **Vấn đề**: 
  1. Thanh tua điều khiển vị trí đứng hình của Admin không cập nhật được cho trang Viewer
  2. Thanh tua chỉ hoạt động chiều ngang, không hoạt động chiều dọc (từ trên xuống)
- **Nguyên nhân**: 
  1. File `viewer.js` thiếu socket listener và logic kích hoạt đứng hình
  2. Logic đang sử dụng `freezeStartX` (chiều ngang) thay vì `freezeStartY` (chiều dọc)
- **Giải pháp**: 
  1. Thêm `socket.on('updateFreezePixelTop')` để nhận vị trí từ Admin
  2. Thêm `socket.on('bettingPhase')` để tự động đứng hình/thả camera theo trạng thái cửa
  3. **ĐỔI LOGIC**: Từ chiều ngang (X) sang chiều dọc (Y - từ trên xuống)
     - Thay `freezeStartX` → `freezeStartY` (vị trí Y thay vì X)
     - Thay `freezeWidth` → `freezeHeight` (chiều cao thay vì chiều rộng)
     - Vẽ phần TRÊN chạy, phần DƯỚI đứng hình (thay vì trái/phải)
- **Kết quả**: 
  - **Video Người Chơi**: Chiều NGANG (Trái chạy | Phải đứng)
  - **Video Phía Trên**: Chiều DỌC (Trên chạy | Dưới đứng) ✅ MỚI

### Thay Đổi 2: Đổi Giá Trị Mặc Định Thành 800px
- **Yêu cầu**: User muốn video mặc định chạy hoàn toàn (không đứng hình), và chỉ khi nào muốn mới kéo thanh tua về vị trí cần chụp
- **Giải pháp**: Đổi giá trị mặc định từ 400px → 800px trong tất cả các file:
  - `admin.html`: Slider value="800", hiển thị "800 px (100%)"
  - `admin.js`: `freezePixelPosition = 800`, `freezePixelTopPosition = 800`
  - `script.js`: `freezePixelPosition = 800` (Player page)
  - `viewer.js`: `freezePixelTopPosition = 800` (Viewer page)
- **Kết quả**: 
  - Mặc định: Video chạy hoàn toàn (800px = 100%)
  - Kéo về trái (0px): Toàn bộ đứng hình
  - Kéo giữa (400px): Nửa chạy, nửa đứng
  - User có toàn quyền điều khiển vị trí chụp theo ý muốn

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture

**Multi-Page Application (MPA) Design & Mobile-First**
- Uses separate HTML pages (`admin.html`, `index.html`) with Vanilla JavaScript and a shared, mobile-first responsive CSS (`style.css`).
- Optimized for mobile with a fixed viewport, touch-optimized betting interface, and fullscreen video.

**Video Streaming & Playback Features**
- Optimized video resolution (480x360 max) and frame rate (20 FPS) with highly optimized JPEG compression.
- Features "ZERO LATENCY v4.0 - True Real-Time Rendering" with zero buffer, pending frame strategy, synchronized decoding, and instant frame updates for seamless, low-latency video.
- Integrates Page Visibility API, Media Session API, Picture-in-Picture, and Wake Lock API.
- Includes a video scrubber with seeking functionality and a live video timer with visual effects and smart freeze detection.

## Backend Architecture

**Node.js + Express Server**
- Provides RESTful API endpoints and serves static files.
- Uses session-based authentication with in-memory storage.
- Data persistence via a file-based JSON database (`db.json`).
- Socket.io for real-time bidirectional communication.

## Real-Time Communication

**Socket.io Implementation**
- Facilitates bidirectional, event-based communication for camera frames, game results, and live updates, supporting room-based communication.

## Data Storage

**File-Based JSON Database**
- A single `db.json` file stores all persistent data (users, bets, transactions, rooms) using Node.js `fs` module for synchronous read/write, with direct access blocked via Express middleware.

## Authentication & Authorization

**Role-Based Access Control (RBAC)**
- Distinguishes between `admin` and `player` roles with custom session handling and middleware for authentication and authorization.

## Game Logic Architecture

**Betting Control System (Manual Mode)**
- Admin manually controls betting windows, with real-time synchronization via Socket.io. Player screens display betting status with golden glowing animations.
- Betting flow includes a 3-second countdown for cancellation before bets lock.

**Result Animations & Special Rules**
- Winning numbers and bet types are highlighted with animations.
- Supports "Bảo Tài" and "Bảo Xỉu" special rules, providing refunds for specific triple outcomes.

**Admin Interface Enhancements**
- **Multi-Row Dice Selection:** Admin selects 3 independent dice values, which are instantly broadcast to players, displaying calculated results in real-time.
- **Timeline Video Management:** Admin can manage video playback with "Mở Cửa", "Ngừng Cửa", and "Công Bố" markers. "Công Bố" markers include saved dice values for automated playback and synchronization of dice display and result announcements.
- **Timeline Template Management System:** Admin can save and apply reusable timeline templates, persisting independently of videos.
- **Video Scrubber Controls:** Custom video timeline controls with play/pause button, seek bar, time display (current/total), and skip forward/backward (±10s) buttons. Updates every 500ms during playback.
- **Enhanced Freeze Position Sliders:** Two sliders for controlling freeze frame positions (main video and top camera) with dual display showing both pixel values and percentages (e.g., "400px (50%)") plus visual gradient feedback.
- Player management includes creating, editing, and tracking "Regular Players" and "Special Players".

**Dice Recognition System**
- OpenCV.js-based pip detection with a draggable/resizable Square ROI for accurate and efficient dice recognition. Includes box stabilization and auto-announce enhancements.

# External Dependencies

## Core Dependencies

- **express**: Web server framework.
- **socket.io**: Real-time communication.
- **cors**: Cross-Origin Resource Sharing middleware.

## Browser APIs

- **MediaDevices `getUserMedia` API**: Admin camera access.
- **WebSocket Protocol**: Underlying transport for Socket.io.
- **Media Session API**: Playback controls.
- **Page Visibility API**: Detects tab/app switches.
- **Picture-in-Picture API**: Allows video to float.
- **Screen Wake Lock API**: Prevents screen dimming/locking.

## Storage

- **Node.js File System (fs)**: For file-based database operations.

## Development & Deployment

- **Replit Platform**: Designated hosting and deployment environment.