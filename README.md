# Quản lý Người dùng & Phân quyền RBAC

Theo PDF `Ex3. Fullstack RBAC - 20261.pdf`: Express 5 + MongoDB/Mongoose,
bcryptjs/JWT; frontend React 18 CDN, Axios, HTML/CSS trong `frontend/index.html`.
Không dùng Vite hoặc framework UI mới.

## Đã triển khai trong mã nguồn local

- Đăng nhập, hồ sơ `/me`, token Bearer, đọc quyền từ DB mỗi request.
- CRUD user, search/filter/paging, khóa/mở khóa, xóa mềm.
- Gán/gỡ role idempotent, chống escalation/self-action/mất super-admin cuối.
- CRUD role, thay bộ quyền, bảo vệ role hệ thống/đang dùng, catalog chỉ đọc.
- Giao diện các trang/modal theo permission, lỗi từng field, toast,
  sessionStorage, debounce, responsive, native accessible dialog.
- Seed catalog/roles theo ma trận; thông tin sinh viên/mật khẩu đọc cấu hình riêng.
- Test API và Postman T01–T24, test browser và ảnh dữ liệu giả.

Chi tiết từng TODO, cách làm và giải thích: **[TODO.md](TODO.md)**.
Kết quả kiểm chứng: **[verification/README.md](verification/README.md)**.

## Local

Yêu cầu Node.js 22+, npm, Docker Compose; Internet để browser tải CDN.

```bash
npm install
npm run setup:local
npm run db:up
npm run db:init --workspace backend
```

`setup:local` tạo backend/.env với secret ngẫu nhiên, không ghi đè file cũ.
MongoDB local chỉ bind loopback, không dùng cấu hình Docker này cho production.
Các biến môi trường mẫu nằm trong `backend/.env.example`.

### Seed dữ liệu của bạn

1. Copy `backend/seed-users.example.json` → `backend/seed-users.local.json`.
2. Thay placeholder bằng họ tên/email thật; người đầu super-admin.
3. Bảo đảm có user-manager, auditor, member và user mang custom-role.
4. Thêm vào `backend/.env`: `SEED_USERS_FILE=seed-users.local.json` và
   các password env được khai báo bởi `passwordEnv`.
5. Password phải ≥8 ký tự, có chữ hoa/số/ký tự đặc biệt và ≤72 byte.

```bash
npm run seed --workspace backend
```

**Chưa tự seed dữ liệu thật.** Script chỉ chấp nhận DB trống và không xóa
dữ liệu cũ. Không commit password hoặc file seed cá nhân.
Nếu seed lỗi giữa chừng, kiểm tra DB thủ công, không tự reset.

Mở hai terminal:

```bash
npm run dev:backend
```

```bash
npm run dev:frontend
```

- FE http://localhost:5500, mở bằng HTTP, không dùng file://.
- API http://localhost:3001/api/v1.
- Health http://localhost:3001/health ping DB.
- MongoDB `mongodb://127.0.0.1:27018/it4409_rbac`.
- `npm run db:stop` dừng container và giữ dữ liệu.

## Database Atlas

`backend/config/database.js` quản lý kết nối chung. `autoCreate/autoIndex` tắt;
khởi tạo tường minh bằng db:init (không drop index/collection).

```bash
npm run db:check --workspace backend -- --atlas
npm run db:init --workspace backend -- --atlas
```

`--atlas` đọc file `.env` gốc: ưu tiên bộ db_url/db_user/db_password;
nếu không có đủ bộ thì dùng MONGODB_URI. Database là it4409_rbac;
IP máy cần được cho phép trong Atlas. Giá trị URI/secret không in ra log.
Server bình thường đọc MONGODB_URI trong environment hoặc `backend/.env`.

## Kiểm tra

```bash
npm run check
npm test
npm run test:integration
npm run postman:generate
```

Unit tests không cần DB. Integration cố định MongoDB local 27018, tự tạo DB
`rbac_test_*`, chỉ xóa DB test đó. Không dùng database bài tập/Atlas.
Browser/Newman verification là tooling tùy chọn, xem `verification/README.md`.

## Triển khai và Git

Hạ tầng đã có:
- https://b9-rbac.pages.dev
- https://b9-rbac-api.onrender.com/health
- Atlas project/cluster b9-rbac.

**Code RBAC mới chưa được push/deploy ở đợt này**; các URL online có thể còn
bản landing page cũ. Không dùng việc online chạy được để kết luận đã có CRUD.

- Render Free, `HOST=0.0.0.0`, MONGODB_URI/JWT_SECRET là environment riêng.
- Render đang dùng `feature/rbac-deploy`; muốn deploy nhánh mới cần chủ động
  cập nhật branch sau khi review. Chưa tự đổi cấu hình remote.
- FE public config trong `frontend/config.js`, không chứa secret.
- Cloudflare Direct Upload: upload index.html và config.js khi cập nhật FE.
- CORS_ORIGINS phải đúng domain FE. Atlas chỉ cho outbound Render Singapore
  `74.220.52.0/24`, `74.220.60.0/24` và IP dev được duyệt.
- Render Free cold start có thể >50 giây, frontend timeout 90 giây.
- Mutex hiện bảo vệ một Node process; trước khi scale cần khóa/transaction DB.

Nhánh bàn giao `feature/rbac-complete`, lịch sử nối tiếp nhánh deploy.
Mỗi file thay đổi một commit riêng. Chưa push trong bước bàn giao:

```bash
git push -u origin feature/rbac-complete
```

Không squash/force-push nếu muốn giữ từng commit trên GitHub.
File PDF/DOCX/báo cáo cá nhân có sẵn không được tự đưa vào commit.
