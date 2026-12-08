# TODO RBAC — danh sách, cách triển khai và giải thích

Nguồn: `Ex3. Fullstack RBAC - 20261.pdf`, mục II, III và IV.

**Quy ước:** `[x]` = code đã làm và có kiểm thử tương ứng; `[ ]` = cần
dữ liệu/quyền truy cập của người học hoặc chưa kiểm tra được. Chú thích
`TODO(ID)` trong code được giữ lại với trạng thái, không xóa sau khi làm.

## 1. Seed và models

| TODO | Trạng thái | File | Cách làm và lý do |
|---|---|---|---|
| SEED-01 | [x] | `backend/seed.js` | 10 permission, 4 role hệ thống và custom-role. Manager có 6 quyền, auditor 3, member 0; giữ custom-role người dùng đã thêm. |
| Models | [x] | `backend/models/*.js` | Mongoose ODM: unique index email/code; user tham chiếu Role bằng ObjectId, role lưu mã permission. Validate email/name/phone/status, immutable code/isSystem. |
| Mật khẩu seed | [x] | `backend/seed.js` | File người dùng chỉ chứa tên biến `passwordEnv`; mật khẩu lấy từ env, validate rồi bcrypt hash. Không đưa mật khẩu thật vào Git. |
| Seed an toàn | [x] | `backend/seed.js` | Validate tất cả user trước khi kết nối, yêu cầu email duy nhất và đủ vai trò. Chỉ ghi khi 3 collection trống; không `deleteMany`, không reset database. |
| SEED-02 — dữ liệu thật | [ ] | `backend/seed-users.local.json` (Git ignored) | Bạn cần điền họ tên/email bản thân và nhóm thật, user đầu tiên super-admin. Ví dụ ở `backend/seed-users.example.json`; placeholder bị từ chối. |
| Chạy seed thật | [ ] | local/Atlas | Chưa chạy vì chưa có thông tin sinh viên đầy đủ. Fixture test là dữ liệu giả ở DB riêng, không phải dữ liệu nộp bài. |

**Giải thích quan hệ:** `User.roles[]` chứa ID Role. `populate("roles")` lấy
vai trò; hợp `role.permissions` bằng `Set` để loại trùng. Không lưu quyền trong
JWT vì quyền có thể bị thu hồi trước khi token hết hạn.

**Giới hạn seed:** cần DB trống. Nếu một lỗi mạng xảy ra giữa lúc ghi, có thể
để lại dữ liệu seed một phần; script không tự xóa để thử lại. Người quản trị
phải kiểm tra và quyết định xử lý dữ liệu. Chưa có migration/seed upsert.

## 2. Xác thực và hồ sơ

| TODO | Trạng thái | Cách làm |
|---|---|---|
| AUTH-01 | [x] | `routes/auth.js` + `utils/validation.js`: allow-list, body object, kiểm tra grantType/email/password; trả 400 + details. |
| AUTH-02 | [x] | Kiểm tra bcrypt trước; locked → 403 ACCOUNT_LOCKED. Sai email/mật khẩu dùng chung thông báo 401; deleted không tìm được. |
| Bearer JWT | [x] | `middleware/auth.js`: chỉ HS256, kiểm chữ ký/hết hạn/sub ObjectId; load user và roles ở mỗi request. User không active → 401 INVALID_TOKEN. |
| GET /me | [x] | `userView` chỉ chọn trường công khai, thêm hợp quyền đã sort; không passwordHash/_id/__v. |
| lastLoginAt | [x] | Chỉ cập nhật sau khi xác thực đăng nhập thành công; JWT có sub và standard claims iat/exp. |

**Vì sao không so tên admin?** Mỗi endpoint kiểm mã permission qua
`requirePermission`. Role mới có thể dùng API mà không cần sửa tên role
hardcode ở từng route. Riêng `super-admin` là quy tắc bảo toàn của đề,
không phải cách cấp quyền endpoint.

## 3. Người dùng

| TODO | Trạng thái | Cách làm |
|---|---|---|
| USER-01 | [x] | GET /users: validate q ≥2, roleId, status, page/limit/sort và kiểu query; unknown/repeated query sai → 400 INVALID_QUERY_PARAMETER. |
| Tìm kiếm/phân trang | [x] | Escape regex trước `$regex`; `Promise.all(find,count)`; sort thêm `_id` để ổn định; loại deleted. |
| USER-02 | [x] | POST: allow-list email/fullName/phone/password/roleIds; regex và kiểu dữ liệu; password tối đa 72 byte vì bcrypt giới hạn đầu vào. |
| USER-03 | [x] | Gửi roleIds cần roles:assign, mọi role tồn tại và quyền là tập con quyền người gọi; không chọn thì gán member đã seed. |
| USER-04 | [x] | PATCH chỉ cập nhật các key gửi lên; cấm roles/password/id; check email trùng, tự khóa và super-admin cuối. |
| USER-05 | [x] | DELETE đổi status=deleted, không tự xóa/không mất admin cuối; 204 không body. Email vẫn được unique index giữ lại. |
| Chi tiết | [x] | ID sai/không tồn tại/deleted → 404 USER_NOT_FOUND, không CastError 500. |

**Vì sao PATCH?** Chỉ sửa phần được gửi, không thay cả document. Dùng
`save()` để schema validator chạy lại. `userView()` chọn rõ trường để
response nhất quán, thay vì trả document tùy ý.

## 4. Gán/gỡ vai trò

| TODO | Trạng thái | Cách làm |
|---|---|---|
| ASSIGN-01 | [x] | loadRole kiểm ID/tồn tại → 404; GET user roles trả `{data,meta}`. |
| ASSIGN-02 | [x] | PUT kiểm roles:assign và không vượt quyền, `$addToSet` để gán lặp không trùng; trả 204. |
| ASSIGN-03 | [x] | DELETE kiểm self-action, vượt quyền và admin cuối; `$pull`; gỡ role chưa có vẫn 204. |
| Thu hồi tức thì | [x] | Request tiếp theo đọc roles/permission lại từ DB, token cũ không giữ được quyền đã gỡ. |

**Idempotent** nghĩa là thực hiện lặp lại cùng thao tác có cùng trạng thái cuối:
thêm role hai lần vẫn chỉ có một phần tử, gỡ nhiều lần vẫn không có role đó.

## 5. Vai trò và danh mục quyền

| TODO | Trạng thái | Cách làm |
|---|---|---|
| ROLE-01 | [x] | GET /roles: q name/code, paging/sort, `userCount` loại deleted qua Promise.all. |
| ROLE-02 | [x] | POST validate code/name/description/permissions, danh mục quyền tồn tại, chống vượt quyền; 201 + Location; code trùng → 409. |
| ROLE-03 | [x] | PATCH chỉ name/description; code/isSystem/permissions bị từ chối. GET detail trả Role và userCount. |
| ROLE-04 | [x] | DELETE hệ thống → SYSTEM_ROLE_PROTECTED; còn user chưa deleted → ROLE_IN_USE; thành công 204. |
| ROLE-05 | [x] | PUT permissions thay cả tập, validate danh mục; chặn role hệ thống; kiểm phần chênh lệch cả thêm lẫn bớt. |
| Quyền của role | [x] | GET permissions trả code/resource/action/description + meta; không lộ document nội bộ. |
| PERMISSION-01 | [x] | GET /permissions chỉ đọc, filter resource và sort resource/code. |

**Vì sao kiểm cả quyền bị bớt?** Người chỉ có roles:update không được
tước `users:delete` của người khác khi bản thân không sở hữu quyền đó.
Giữ nguyên một quyền vượt khả năng bản thân không phải thay đổi quyền.

## 6. HTTP và bảo vệ dữ liệu

| TODO | Trạng thái | Cách làm |
|---|---|---|
| HTTP-01 | [x] | Mount auth/users/roles/permissions ở `/api/v1` trong `app.js`; middleware auth → permission → load resource → xử lý. |
| HTTP-02 | [x] | Mongo duplicate key `11000`, phân biệt keyPattern.email/code → EMAIL_ALREADY_EXISTS / ROLE_CODE_EXISTS. |
| Lỗi chung | [x] | HttpError giữ status/code/details; Mongoose validation →400; JSON lỗi→MALFORMED_JSON; fallback 500 không lộ stack/query/path. |
| Resource views | [x] | ID `id`, timestamp ISO khi serialize, không `_id`, `__v`, `passwordHash`; 204 không body. |
| BR-01–BR-09 | [x] | Unique, chống escalation, self-action, last-admin, system-role, role-in-use, đọc quyền mỗi request, locked/deleted, bỏ qua header role giả. |
| Ghi đồng thời một instance | [x] | `utils/mutation.js` serialize các mutation; sau khi chờ kiểm lại user/permission để tránh quyền cũ. Test hai request khóa admin đồng thời còn đúng một admin active. |
| Nhiều instance/process | [ ] | Mutex hiện trong bộ nhớ một Node process. Trước khi scale phải dùng transaction/khóa phân tán phù hợp, không coi mutex này là bảo đảm cross-process. |
| async/await | [x] | Không dùng chuỗi `.then()` cho API/backend/frontend. |

**CORS** chỉ giới hạn trình duyệt được đọc response, không thay xác thực
hay quyền. Backend không tin `X-User-Role` hoặc role tự gửi qua PATCH.

## 7. Frontend React CDN (`frontend/index.html`)

Giữ một file HTML theo yêu cầu nộp. HTTP được gom trong `authApi/usersApi/
rolesApi`; render gọi các hàm này. Các helper/hook/component nằm trong
cùng file thay vì thêm Vite/TypeScript không được yêu cầu trong PDF.

| TODO | Trạng thái | Cách làm |
|---|---|---|
| FE-AUTH | [x] | Axios interceptor gắn Bearer tập trung, normalize lỗi; sessionStorage, restore /me khi F5, logout xóa token. |
| Layout | [x] | Header, tabs/nút theo me.permissions; member chỉ thấy hồ sơ; toast 4 giây có cleanup. |
| FE-LIST | [x] | useDebounced 400ms, chỉ gửi q ≥2; filters/limit reset page1; 5/10/20 dòng; STT liên tục, tải/empty/error/retry. |
| FE-USER | [x] | Modal validate từng ô, trim/email lowercase/phone null; mật khẩu chỉ khi thêm; role vượt quyền disabled; PATCH chỉ phần đổi. |
| CRUD users | [x] | Nút khóa/xóa self disabled; confirm xóa; refetch sau mutation, tự về trang hợp lệ khi xóa; server error dưới field hoặc toast. |
| FE-ASSIGN | [x] | Tải role hiện tại từ API, tính diff, Promise.allSettled; báo từng lỗi, giữ thành công; chặn tự gỡ/role vượt quyền. |
| FE-ROLE | [x] | Roles và catalog tải song song ở các effect; nhóm checkbox resource, system/vượt quyền disabled. PATCH metadata rồi PUT permissions; refetch /me, đồng bộ cả lỗi lưu một phần. |
| FE-PROFILE | [x] | Họ tên/email/phone/roles/quyền hiệu lực, ngày tạo và đăng nhập gần nhất. |
| Lỗi 400/401/403/404/409 | [x] | Field/toast; 401 về login; 403 tải lại /me; 404 refetch list; network/timeout thông báo rõ; khóa Lưu khi gửi. |
| Responsive/accessibility | [x] | 768px; bảng cuộn ngang; dialog 460px/95vw, modal native giữ focus/keyboard/Escape; label/focus-visible, nút tối thiểu 44px. |
| Stale requests | [x] | AbortController khi filter/tab/unmount; clear debounce/toast timer và remove auth event listener. |
| Backend thật | [x] | Test UI trên Express/Mongoose thật với database local cô lập. |
| Mock giảng viên | [ ] | Chưa có URL/mock credentials. Chỉ đổi API base ở config.js khi được cung cấp; chưa tuyên bố đã test tương thích thực tế. |

## 8. Kiểm thử và bàn giao

- [x] Unit tests HTTP/model/validation; xem `backend/test/`.
- [x] Integration API theo T01–T24 và edge cases; xem `backend/integration/rbac.test.js`.
- [x] Postman collection có assertion: `postman/rbac.postman_collection.json`.
- [x] Script tạo lại collection: `scripts/generate-postman.js`.
- [x] Chạy collection bằng Newman trên fixtures riêng, không dữ liệu thật:
  `scripts/verify-postman.js`.
- [x] Script browser kiểm bốn vai trò, CRUD/role diff, lỗi một phần, session,
  search/paging và mobile: `scripts/verify-ui.js`.
- [x] Ảnh bốn vai trò/test mobile trong `verification/screenshots/` (dữ liệu giả).
- [ ] Ảnh nộp với danh tính sinh viên thật: chụp lại sau SEED-02.
- [x] Hướng dẫn chạy, env example, Git ignore secrets, giải thích TODO (file này).
- [ ] Cập nhật online phiên bản RBAC: chưa push/deploy code mới trong lần này.

## 9. Lệnh kiểm tra và chạy

```bash
npm install
npm run setup:local
npm run db:up
npm run db:init --workspace backend
npm run check
npm test
npm run test:integration
npm run postman:generate
```

Copy `backend/seed-users.example.json` thành `backend/seed-users.local.json`,
điền thông tin thật, thêm `SEED_USERS_FILE=seed-users.local.json` và các
biến password vào `backend/.env` riêng. Sau đó chủ động chạy:

```bash
npm run seed --workspace backend
npm run dev:backend
# Terminal khác:
npm run dev:frontend
```

Mọi test tự tạo DB tên `rbac_test_*` / `rbac_preview_*` trên MongoDB local
cổng 27018 và chỉ drop DB đó khi kết thúc; không đọc Atlas env.
Unit tests không cần database. Integration/browser/Newman cần local MongoDB.

## 10. Commit từng file và push giữ lịch sử

Nhánh làm việc: `feature/rbac-complete`, nối tiếp `feature/rbac-deploy`
đã có trên GitHub. Mỗi file thay đổi của lần bàn giao được commit riêng,
bao gồm từng file xóa `.gitkeep`; không squash, amend hoặc đổi tác giả/ngày.
File `.env`, seed riêng, PDF/DOCX/báo cáo cá nhân và cache không được commit.

Sau khi nhận bàn giao:

```bash
git switch feature/rbac-complete
git log --oneline
git push -u origin feature/rbac-complete
```

GitHub sẽ hiển thị từng commit trong tab **Commits** của nhánh/PR.
Không cần tạo lại commit lúc push; push chỉ chuyển lịch sử có sẵn lên remote.
Không dùng force-push hoặc squash nếu muốn giữ từng commit.
Nếu mở PR và merge vào main, dùng **Create a merge commit** (nếu repo cho phép)
để giữ nguyên commit; chưa được phép thì không merge.

Các ô xanh Contributions là vấn đề khác: phụ thuộc email tác giả đã xác minh
với GitHub và commit được đưa vào nhánh mặc định/nhánh đủ điều kiện. Việc
push feature branch đảm bảo lịch sử commit của nhánh, không bảo đảm ô xanh ngay.
