require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem role và quyền của role"],
  ["roles:create", "Tạo role"],
  ["roles:update", "Sửa role, thay bộ quyền của role"],
  ["roles:delete", "Xóa role"],
  ["roles:assign", "Gán / gỡ role cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({ code, resource: code.split(":")[0], action: code.split(":")[1], description }));

const ROLES = [
  { code: "super-admin", name: "Quản trị viên tối cao", isSystem: true, permissions: PERMISSIONS.map((p) => p.code) },
  {
    code: "user-manager",
    name: "Quản lý người dùng",
    isSystem: true,
    permissions: ["users:read", "users:create", "users:update", "roles:read", "roles:assign", "permissions:read"],
  },
  {
    code: "auditor",
    name: "Kiểm toán viên",
    isSystem: true,
    permissions: ["users:read", "roles:read", "permissions:read"],
  },
  {
    code: "member",
    name: "Thành viên",
    isSystem: true,
    permissions: [],
  },
    {
    code: "teacher-assistant",
    name: "Trợ giảng",
    description: "Hỗ trợ xem danh sách người dùng",
    isSystem: false,
    permissions: ["users:read", "roles:read"],
    }

];

// TODO: dữ liệu THẬT theo yêu cầu "Dữ liệu tối thiểu" (mục 1.11)
const USERS = [
  { email: "dung.lq235301@sis.hust.edu.vn", fullName: "Lê Quang Dũng", phone: "+84832027598", password: "Admin@2026", roles: ["super-admin"] },
{ email: "hung.dd235340@sis.hust.edu.vn", fullName: "Dương Đình Hưng", phone: "+84832027591", password: "User@2026", roles: ["user-manager"] }, 
{ email: "dan.tb235291@sis.hust.edu.vn", fullName: "Trần Bá Dân", phone: "+84832027592", password: "User@2026", roles: ["auditor"] }, 
// 3. Bạn ngồi xung quanh -> member (và gán role tự tạo cho ít nhất 1 người) 
{ email: "an.td235256@sis.hust.edu.vn", fullName: "Trần Dương An", phone: "+84832027593", password: "User@2026", roles: ["member"] },
  { email: "binh.th235276@sis.hust.edu.vn", fullName: "Trịnh Hải Bình", phone: "+84832027594", password: "User@2026", roles: ["member", "teacher-assistant"] },
  // 4. 4 tài khoản riêng cho giảng viên kiểm tra (mục 1.2 báo cáo)
  { email: "gv.admin@hust.edu.vn", fullName: "Giảng viên (Super Admin)", phone: null, password: "GvAdmin@2026", roles: ["super-admin"] },
  { email: "gv.manager@hust.edu.vn", fullName: "Giảng viên (User Manager)", phone: null, password: "GvManager@2026", roles: ["user-manager"] },
  { email: "gv.auditor@hust.edu.vn", fullName: "Giảng viên (Auditor)", phone: null, password: "GvAuditor@2026", roles: ["auditor"] },
  { email: "gv.member@hust.edu.vn", fullName: "Giảng viên (Member)", phone: null, password: "GvMember@2026", roles: ["member"] },
];

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([Permission.deleteMany({}), Role.deleteMany({}), User.deleteMany({})]);
  await Promise.all([Permission.init(), Role.init(), User.init()]); // tạo unique index

  await Permission.insertMany(PERMISSIONS);
  const roles = await Role.insertMany(ROLES);
  const roleId = Object.fromEntries(roles.map((r) => [r.code, r._id]));

  for (const u of USERS) {
    await User.create({
      email: u.email, fullName: u.fullName, phone: u.phone ?? null,
      passwordHash: await bcrypt.hash(u.password, 10),
      roles: u.roles.map((code) => roleId[code]),
    });
  }
  console.log(`Đã tạo ${PERMISSIONS.length} quyền, ${roles.length} role, ${USERS.length} người dùng.`);
  await mongoose.disconnect();
})();
