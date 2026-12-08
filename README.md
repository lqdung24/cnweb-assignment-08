# RBAC — khởi tạo local

Khung dự án theo `Ex3. Fullstack RBAC - 20261.pdf`.
Backend dùng Node.js / Express 5 / Mongoose; frontend React 18 CDN và Axios
trong `frontend/index.html`, không dùng Vite để giữ đúng hình thức nộp bài.

## Chạy local

Yêu cầu Node.js 22+, npm, Docker có Compose.

```bash
npm install
npm run setup:local
npm run db:up
```

Mở hai terminal tại thư mục gốc:

```bash
npm run dev:backend
```

```bash
npm run dev:frontend
```

- Frontend: http://localhost:5500 (không mở bằng `file://`).
- Backend API dự kiến: http://localhost:3001/api/v1.
- Kiểm tra hạ tầng: http://localhost:3001/health.
- MongoDB: `mongodb://127.0.0.1:27018/it4409_rbac`.
- React/Axios tải từ CDN nên trình duyệt cần Internet.

`setup:local` tạo `backend/.env` với JWT secret ngẫu nhiên; không ghi đè
file đã có. `.env` được Git bỏ qua. `.env.example` chỉ có cấu hình local,
không chứa secret thật. MongoDB Docker không có auth và chỉ bind loopback:
chỉ dùng phát triển trên máy cá nhân, không dùng cho triển khai.

```bash
npm run check
npm test
npm run db:stop
```

MongoDB lưu dữ liệu trong Docker volume; dừng container không xóa dữ liệu.
Không tự chạy seed hay xóa collection.

## Phạm vi hiện tại

Đã có cấu hình local, backend kết nối MongoDB, CORS allow-list,
lỗi JSON cơ bản và frontend kiểm tra kết nối. Các thư mục backend
`models/`, `middleware/`, `routes/`, `utils/` được giữ chỗ theo PDF.

Chưa có models, seed, xác thực JWT, API RBAC, giao diện CRUD hay collection
Postman T01–T24. `/health` là tiện ích hạ tầng ngoài đặc tả bài tập;
các API nghiệp vụ chưa triển khai và hiện trả 404.

Tiếp theo: tự triển khai Bước 1 trong PDF (models, seed, auth, `/me`),
rồi Bước 2 và Bước 3. Dữ liệu seed cần họ tên/email sinh viên thật và
các thành viên nhóm theo mục III.1.11; không dùng dữ liệu tự đoán.
PDF quy định không dùng AI sinh toàn bộ bài; khung này chỉ chuẩn bị môi trường.

## Triển khai tối thiểu

- Render: `render.yaml` khai báo backend gói Free. `HOST=0.0.0.0`
  để Render truy cập được service; local mặc định vẫn chỉ nghe loopback.
- Cấu hình `MONGODB_URI` trong Environment của Render, không đưa vào Git.
  Dùng database `it4409_rbac` và database user chỉ có quyền trên database này.
- Atlas Network Access: chỉ thêm outbound IP ranges của Render service.
- Cloudflare Pages Direct Upload: upload nội dung thư mục `frontend/`.
  Sửa nhánh production của `apiBase` trong `frontend/config.js` thành
  `https://<render-service>.onrender.com/api/v1` sau khi có URL thật.
  URL production hiện là `https://b9-rbac-api.onrender.com/api/v1`.
- CORS tối thiểu nằm ở backend, cho phép `https://b9-rbac.pages.dev`;
  nếu URL Pages thực tế khác, cập nhật `CORS_ORIGINS` tương ứng.

Trạng thái ban đầu chỉ có landing page, không đăng nhập/CRUD.
Health endpoint ping MongoDB mỗi request và trả `database: "connected"` khi
thành công. Backend chỉ bắt đầu nghe sau khi kết nối MongoDB thành công.
Frontend chờ tối đa 90 giây để tính đến cold start của Render Free.

### Địa chỉ đang triển khai

- Landing page: https://b9-rbac.pages.dev
- API health: https://b9-rbac-api.onrender.com/health
- Source branch: `feature/rbac-deploy` (không thay đổi `main`).
- Atlas: project/cluster `b9-rbac`, database `it4409_rbac`.
- Atlas cho phép outbound Render Singapore `74.220.52.0/24` và
  `74.220.60.0/24`; các dải này được Render chia sẻ với dịch vụ khác.
- Cloudflare dùng Direct Upload, không tự deploy theo Git; upload lại
  `frontend/index.html` và `frontend/config.js` sau khi sửa frontend.
- Render dùng nguồn Public Git Repository; nếu bản cập nhật chưa tự triển khai,
  chọn **Manual Deploy → Deploy latest commit**.

Đã kiểm tra nút **Kiểm tra backend** trên landing page nhận được trạng thái
`Kết nối frontend → backend → database thành công.`
