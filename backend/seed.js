const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const fs = require("node:fs/promises");
const path = require("node:path");
const dotenv = require("dotenv");
const { connectDatabase } = require("./config/database");
const { userFields } = require("./utils/validation");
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
].map(([code, description]) => ({
  code, resource: code.split(":")[0], action: code.split(":")[1], description,
}));

const ROLES = [
  // TODO(SEED-01) [ĐÃ LÀM]: super-admin, user-manager, auditor, member theo ma trận PDF và custom-role.
  {
    code: "super-admin", name: "Quản trị viên tối cao", isSystem: true,
    permissions: PERMISSIONS.map((permission) => permission.code),
  },
  {
    code: "user-manager", name: "Quản lý người dùng", isSystem: true,
    permissions: ["users:read", "users:create", "users:update", "roles:read", "roles:assign", "permissions:read"],
  },
  {
    code: "auditor", name: "Kiểm toán viên", isSystem: true,
    permissions: ["users:read", "roles:read", "permissions:read"],
  },
  {
    code: "member", name: "Thành viên", isSystem: true,
    permissions: [],
  },
  {
    code: "custom-role", name: "Vai trò tùy chỉnh", isSystem: false,
    permissions: PERMISSIONS.map((permission) => permission.code),
  }
];

async function loadUsers() {
  // TODO(SEED-02) [CHƯA XONG DỮ LIỆU]: nhập họ tên/email sinh viên và nhóm thật.
  // Đã làm cơ chế đọc SEED_USERS_FILE và mật khẩu qua biến môi trường; chưa seed DB thật.
  dotenv.config({ path: path.join(__dirname, ".env"), quiet: true });
  if (!process.env.SEED_USERS_FILE) throw new Error("Missing SEED_USERS_FILE.");
  const input = JSON.parse(await fs.readFile(path.resolve(__dirname, process.env.SEED_USERS_FILE), "utf8"));
  if (!Array.isArray(input) || input.length < 4) throw new Error("Seed needs at least four real users.");
  const users = input.map((entry) => {
    if (!entry || typeof entry !== "object" || typeof entry.passwordEnv !== "string") {
      throw new Error("Each user needs passwordEnv.");
    }
    if (typeof entry.fullName !== "string" || /[<>]/.test(entry.fullName)
      || typeof entry.email !== "string" || /[<>]/.test(entry.email)) {
      throw new Error("Replace example placeholders with real student data.");
    }
    const password = process.env[entry.passwordEnv];
    const clean = userFields({ email: entry.email, fullName: entry.fullName, phone: entry.phone ?? null, password }, true);
    if (!Array.isArray(entry.roles) || !entry.roles.length
      || entry.roles.some((code) => !ROLES.some((role) => role.code === code))) {
      throw new Error("Invalid seed roles.");
    }
    return { ...clean, password, roles: [...new Set(entry.roles)] };
  });
  if (new Set(users.map((user) => user.email)).size !== users.length) throw new Error("Duplicate seed emails.");
  if (!users[0].roles.includes("super-admin")
    || !["user-manager", "auditor", "member", "custom-role"].every((code) => users.some((user) => user.roles.includes(code)))) {
    throw new Error("Missing required role assignments.");
  }
  return users;
}

async function seed() {
  const users = await loadUsers();
  for (const user of users) await new User({ ...user, passwordHash: "validation-only" }).validate();
  await connectDatabase({ atlas: process.argv.includes("--atlas") });
  // Unlike the PDF sample, never automatically delete existing collections.
  const counts = await Promise.all([Permission.countDocuments(), Role.countDocuments(), User.countDocuments()]);
  if (counts.some((count) => count > 0)) {
    throw new Error("Seed requires an empty database; existing data is preserved.");
  }
  await Promise.all([Permission.createIndexes(), Role.createIndexes(), User.createIndexes()]);
  await Permission.insertMany(PERMISSIONS);
  const roles = await Role.insertMany(ROLES);
  const roleId = Object.fromEntries(roles.map((role) => [role.code, role._id]));
  for (const user of users) {
    await User.create({
      email: user.email, fullName: user.fullName, phone: user.phone ?? null,
      passwordHash: await bcrypt.hash(user.password, 10),
      roles: user.roles.map((code) => roleId[code]),
    });
  }
  console.info(`Đã tạo ${PERMISSIONS.length} quyền, ${roles.length} role, ${users.length} người dùng.`);
}

async function main() {
  try {
    await seed();
  } catch {
    console.error("Không seed được. Kiểm tra SEED_USERS_FILE, mật khẩu, vai trò bắt buộc và DB trống. Dữ liệu cũ không bị xóa.");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) main();

module.exports = { PERMISSIONS, ROLES, loadUsers };
