# Kiểm chứng RBAC

## Kết quả

- Syntax JavaScript backend/scripts: đạt.
- Unit: 16 tests đạt, gồm kiểm tra input seed riêng và từ chối placeholder.
- API integration: các nhóm T01–T24 và edge cases đạt, bao gồm token cũ sau
  thu hồi, role permissions thêm/bớt vượt quyền, self-action/last-admin,
  hai request khóa admin đồng thời trong một process.
- Newman: 41 requests, 68 assertions, 0 failures.
- Browser: bốn role; tạo/sửa user, gán/gỡ role, một assignment lỗi nhưng
  unassignment khác thành công; role create/edit/permissions; search/paging,
  delete; F5 session và token không hợp lệ; viewport desktop/mobile.
- Ảnh trong `screenshots/` chỉ có tên/email test (`example.test`), không có
  password/token. Không phải ảnh dữ liệu sinh viên thật để nộp cuối.

## Chạy lại

```bash
npm run db:up
npm run check
npm test
npm run test:integration
npm run postman:generate
```

Browser và Newman là công cụ kiểm chứng tùy chọn, không thêm vào dependencies
runtime của bài. Trong lần kiểm tra này, cài ở ngoài repository:

```bash
npm install --prefix /tmp/opencode/rbac-verification --no-package-lock --no-save playwright newman

PLAYWRIGHT_MODULE=/tmp/opencode/rbac-verification/node_modules/playwright \
CHROME_PATH=/usr/bin/google-chrome node scripts/verify-ui.js

NEWMAN_MODULE=/tmp/opencode/rbac-verification/node_modules/newman \
node scripts/verify-postman.js
```

Có thể dùng Chromium của Playwright đã được cài thay vì CHROME_PATH.
`backend/scripts/ui-preview.js` tạo fixture riêng và script tự cleanup khi kết
thúc. Password test sinh ngẫu nhiên trong bộ nhớ, không ghi vào repo.
Port HTTP chọn ngẫu nhiên; database cố định local 27018, tên ngẫu nhiên
`rbac_preview_*`. Không đọc URI production.

## Chạy Postman thủ công

Import `postman/rbac.postman_collection.json`, đọc description trước khi chạy.
Chỉ chạy trên DB test dùng một lần:

- Điền bốn email/password và testPassword ở local/private variables, không share.
- Set baseUrl; mỗi lần chọn testEmail mới vì xóa mềm vẫn giữ email unique.
- Account manager chỉ có user-manager, auditor chỉ có auditor; member chỉ member
  trước test. Setup tháo custom-role của member để T02 kiểm đúng permission.
- T15 gỡ rồi khôi phục role manager; T17 xóa mềm user test mới tạo.
- T21 tạm gán custom-role cho member rồi gỡ để T23 kiểm đúng.
- Nếu run bị dừng giữa chừng, kiểm tra/khôi phục fixture trước run kế tiếp.
- Không lưu/export token/password thật trở lại collection Git.

## Chưa xác minh

- Mock backend của giảng viên: chưa có URL/tài khoản.
- Seed dữ liệu sinh viên thật, ảnh thật: chờ người dùng cung cấp.
- Nhiều server process/replica: mutex trong RAM không bảo vệ cross-process.
- Code mới trên Render/Cloudflare: chưa push/deploy ở đợt này.
