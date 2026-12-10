# PHASE 4: Phòng học Online Trực tuyến chuẩn Google Meet (`V50` — WebRTC + WebSocket)

> **Mục tiêu:** Xây dựng phòng học trực tuyến nội bộ (`#/meet/{roomCode}`) với giao diện và trải nghiệm cốt lõi giống **Google Meet** (Pre-join lobby kiểm tra Mic/Cam, Video Grid tự co giãn, Chia sẻ màn hình, Giơ tay, Reaction bay, Chat thời gian thực, Danh sách thành viên, Quyền Host cho Teacher và Điểm danh tự động gắn vào Lịch dạy).
> **Phụ thuộc:** Phase 2 & Phase 3.

---

## 1. Migration `V50__create_online_meeting_rooms.sql`

- [x] Tạo bảng `meeting_rooms`:
  - `id BIGSERIAL PRIMARY KEY`
  - `room_code VARCHAR(64) NOT NULL UNIQUE` (ví dụ `nippon-n3-k8m2x9`)
  - `title VARCHAR(200) NOT NULL`
  - `classroom_id BIGINT REFERENCES classrooms(id) ON DELETE SET NULL` (có thể gắn lớp hoặc phòng độc lập)
  - `schedule_id BIGINT REFERENCES class_schedules(id) ON DELETE SET NULL` (nếu mở từ 1 buổi học trong Lịch)
  - `host_id BIGINT NOT NULL REFERENCES users(id)`
  - `access_mode VARCHAR(20) NOT NULL DEFAULT 'CLASS_ONLY'` (`CLASS_ONLY` — chỉ HV lớp | `AUTHENTICATED` — mọi user đăng nhập có link)
  - `passcode_hash VARCHAR(255)` (tùy chọn mật khẩu phòng)
  - `status VARCHAR(20) NOT NULL DEFAULT 'LIVE'` (`SCHEDULED` | `LIVE` | `ENDED`)
  - `started_at TIMESTAMPTZ`, `ended_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- [x] Tạo bảng `meeting_participants` (lịch sử tham gia phục vụ **Điểm danh tự động**):
  - `id BIGSERIAL PRIMARY KEY`, `room_id BIGINT NOT NULL REFERENCES meeting_rooms(id) ON DELETE CASCADE`, `user_id BIGINT NOT NULL REFERENCES users(id)`
  - `role_in_room VARCHAR(20) NOT NULL DEFAULT 'PARTICIPANT'` (`HOST` | `PARTICIPANT`)
  - `joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `left_at TIMESTAMPTZ`, `duration_seconds INT NOT NULL DEFAULT 0`
  - `attendance_status VARCHAR(20) DEFAULT 'PRESENT'` (`PRESENT` | `LATE` | `LEFT_EARLY` | `ABSENT`)
- [x] Tạo bảng `meeting_chat_messages`:
  - `id BIGSERIAL PRIMARY KEY`, `room_id BIGINT NOT NULL REFERENCES meeting_rooms(id) ON DELETE CASCADE`, `sender_id BIGINT NOT NULL REFERENCES users(id)`
  - `content TEXT NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- [x] Bật `ALTER TABLE public.<tbl> ENABLE ROW LEVEL SECURITY;` cho cả 3 bảng.

---

## 2. Backend WebSocket Signaling Server & REST APIs

- [x] Thêm `spring-boot-starter-websocket` vào [pom.xml](file:///d:/Japanese%20Project/backend/pom.xml).
- [x] Cấu hình `MeetWebSocketConfig.java` đăng ký `/ws/meet/{roomCode}` với allowed origins trùng CORS của hệ thống.
- [x] Xây dựng **Join-Token ngắn hạn** (tránh đặt JWT dài hạn lên URL WebSocket):
  - `POST /api/v1/meet/rooms` (Teacher/Admin) — Tạo phòng học mới, sinh `roomCode`, trả về full URL `#/meet/{roomCode}` (tùy chọn tự gán `meeting_room_code` vào `scheduleId` hoặc `classroom.default_meet_url`).
  - `GET /api/v1/meet/rooms` — Danh sách phòng của Teacher (`LIVE` / `SCHEDULED` / `ENDED`).
  - `GET /api/v1/meet/rooms/{roomCode}` — Lấy metadata phòng (tên phòng, tên GV, số người đang online, trạng thái `LIVE/ENDED`, có yêu cầu passcode không) để hiển thị ở Pre-join Lobby.
  - `POST /api/v1/meet/rooms/{roomCode}/join-token` — Kiểm tra quyền truy cập (`CLASS_ONLY` → bắt buộc đã đăng ký lớp hoặc là Host/Admin; kiểm tra passcode nếu có) → cấp ticket 1 lần lưu Redis (TTL 60s) dùng cho WebSocket handshake.
  - `POST /api/v1/meet/rooms/{roomCode}/end` — Chỉ Host/Admin: kết thúc buổi học, đóng tất cả socket, chốt thời lượng tham gia & cập nhật trạng thái `ENDED`.
  - `GET /api/v1/meet/rooms/{roomCode}/attendance` — Chỉ Host/Admin: trả bảng điểm danh tự động (`joinedAt`, `leftAt`, `durationSeconds`, `attendanceStatus`) + xuất CSV.
  - `PUT /api/v1/meet/rooms/{roomCode}/attendance/{userId}` — Chỉ Host/Admin: chỉnh tay trạng thái điểm danh (`PRESENT` | `LATE` | `EXCUSED` | `ABSENT`) và chốt sổ điểm danh buổi học 1 click.
- [x] Xây dựng `MeetSignalingHandler.java` (Thread-safe `ConcurrentHashMap<String, Map<String, PeerSession>>`):
  - Xác thực ticket Redis khi mở kết nối WebSocket (`afterConnectionEstablished`).
  - Broadcast `PEER_JOINED` / `PEER_LEFT`, relay `OFFER` / `ANSWER` / `ICE_CANDIDATE` chính xác theo `targetUserId`.
  - Relay `MEDIA_STATE` (`micOn`, `camOn`, `screenSharing`), `RAISE_HAND`, `REACTION`, `CHAT` (lưu `meeting_chat_messages`).
  - Xử lý `HOST_ACTION`: xác minh `session.isHost()` trên server trước khi chuyển `HOST_MUTED`, `KICKED` (đóng socket target) hoặc `ROOM_ENDED`.
  - Tự ghi `meeting_participants` khi vào/ra phòng và phát thông báo SSE (`SocialEventBroadcaster`) tới học viên lớp khi Teacher bấm `"Mở phòng học ngay"`.

---

## 3. Frontend Phòng học Online chuẩn Google Meet (`MeetRoomScreen.tsx`)

- [x] **WebRTC Client (`frontend/src/utils/meetWebRtcClient.ts`):**
  - Thiết kế sạch tách tầng transport (`RTCPeerConnection` mesh + `stun:stun.l.google.com:19302` + hỗ trợ optional `VITE_TURN_URL` từ env).
  - Xử lý mượt **fallback không có Camera/Mic** (máy bàn không gắn webcam vẫn vào phòng nghe giảng, xem màn hình, chat và giơ tay bình thường — không crash!).
  - Tối ưu chất lượng video (`720p` khi <= 4 người, tự hạ `480p/15fps` khi > 4 người).
  - Hỗ trợ `replaceTrack` mượt khi bật/tắt **Chia sẻ màn hình (`getDisplayMedia`)** mà không phải tạo lại kết nối Peer.
  - Đo mức âm thanh (`AudioContext` AnalyserNode) để bật viền sáng xanh quanh ô người đang nói (**Active Speaker highlight**).
- [x] **Bước 1 — Pre-join Lobby (Phòng chờ chuẩn Google Meet):**
  - Khung xem trước Camera (hoặc Avatar khi tắt cam), nút bật/tắt Mic & Cam trước khi vào, chọn thiết bị Mic/Cam nếu máy có nhiều thiết bị.
  - Hiện tên phòng, tên lớp, tên Giảng viên, số người đang trong phòng, ô nhập Passcode (nếu có) và nút **`Tham gia ngay`** (Student) / **`Bắt đầu buổi học`** (Teacher).
- [x] **Bước 2 — Active Call Studio (Giao diện Dark Google Meet):**
  - **Top Bar:** Badge `🔴 LIVE` + đồng hồ thời lượng, Tên phòng/lớp, nút **`Sao chép link phòng`**, số người tham gia.
  - **Video Grid (`VideoGrid.tsx`):**
    - Tự co giãn 1, 2, 4, 6, 9+ ô; khi có người **Chia sẻ màn hình** hoặc bấm **Ghim (Pin)** → tự chuyển bố cục Spotlight (màn hình chính lớn + cột ô nhỏ bên phải).
    - Mỗi ô hiển thị: tên, nhãn `Giảng viên` cho Host, icon tắt mic, icon bàn tay giơ lên `✋`, viền sáng khi đang nói.
  - **Floating Reactions:** Bấm `👍 👏 ❤️ 😂 ❓` hiện bong bóng cảm xúc bay nhẹ lên từ góc dưới (giống Google Meet).
  - **Bottom Control Bar (`MeetControlBar.tsx`):**
    - `[🎤 Mic (Ctrl+D)]`, `[📷 Cam (Ctrl+E)]`, `[🖥️ Chia sẻ màn hình]`, `[✋ Giơ tay]`, `[😊 Biểu cảm]`, `[💬 Chat (chấm đỏ tin mới)]`, `[👥 Thành viên (chấm đỏ người giơ tay)]`, `[📞 Rời phòng]` (Host có tùy chọn *Rời phòng* hoặc *Kết thúc buổi học cho tất cả*).
  - **Side Panel (`MeetSidePanel.tsx`):**
    - Tab **Chat trong phòng**: tin nhắn real-time, hiển thị tên + role GV, link tự bấm được.
    - Tab **Thành viên**: ưu tiên xếp người đang giơ tay lên đầu; Teacher có nút **Tắt mic**, **Mời ra khỏi phòng**, và tab **Điểm danh nhanh**!
- [x] **Tích hợp 1-click ở Teacher Dashboard & Lịch:**
  - Nút **`🎥 Tạo phòng học trực tuyến`** trong `DashboardTeacher`, `CourseDetailScreen` và `ScheduleEditorModal` (tự điền `meetingRoomCode` vào lịch dạy ngay lập tức).

---

## 4. Verification & Checkpoint Phase 4

- [x] Unit Tests Backend (`MeetServiceTest`):
  - Chặn user không thuộc lớp `CLASS_ONLY` lấy join-token (`403`).
  - Kiểm tra xác thực passcode, chỉ Host/Admin mới được kết thúc phòng và cập nhật điểm danh.
  - Kiểm tra ticket WebSocket dùng 1 lần (`MeetTicketStore` replay bị từ chối).
  - Kiểm tra xuất báo cáo điểm danh CSV (`duration_seconds`, `attendance_status`).
- [x] `mvn -q test "-Dtest=com.nihongo.api.modules.teacher.**"` & `npm run build` (`tsc -b && vite build`) đạt **0 lỗi**.
- [ ] **Kiểm thử E2E trực quan trên 2 tab/cửa sổ Chrome song song (Teacher ↔ Student):** (chờ restart backend áp Flyway `V48`–`V50` và xác nhận Chrome debugging)
  - Teacher tạo phòng từ khóa học & gắn vào lịch hôm nay → mở phòng (Lobby → Active Studio).
  - Student bấm vào chấm đỏ Lịch trên Social Dashboard → bấm **`Vào phòng học Online`** → vào cùng phòng (dù có/không có camera ảo đều không lỗi).
  - Test đồng bộ real-time: Chat 2 chiều, Giơ tay, Reaction bay, Teacher tắt mic / kết thúc buổi học → bảng điểm danh ghi nhận đầy đủ học viên (`0` lỗi console).
- [x] Chạy `graphify update .`.
