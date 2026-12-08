const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const { authenticate, requirePermission } = require("../middleware/auth");
const { HttpError, isObjectId, escapeRegex, pageMeta, userView, roleSummary } = require("../utils/http");
const { readBody, userFields, listQuery } = require("../utils/validation");
const { missingPermissions, isLastSuperAdmin } = require("../utils/rbac");
const { mutation } = require("../utils/mutation");

const router = express.Router();
router.use(authenticate);

async function loadUser(id) {
  const user = isObjectId(id)
    ? await User.findOne({ _id: id, status: { $ne: "deleted" } }).populate("roles") : null;
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  return user;
}

async function loadRole(id) {
  // TODO(ASSIGN-01) [ĐÃ LÀM]: loadRole trả 404 khi ID sai/không tồn tại; GET user roles ở dưới.
  const role = isObjectId(id) ? await Role.findById(id) : null;
  if (!role) throw new HttpError(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  return role;
}

function checkRolePrivilege(role, permissions) {
  if (missingPermissions(role.permissions, permissions).length) {
    throw new HttpError(403, "PRIVILEGE_ESCALATION", `Vai trò '${role.code}' vượt quá quyền của bạn.`);
  }
}

function forbidSelf(req, user) {
  if (String(user._id) === String(req.user._id)) {
    throw new HttpError(403, "SELF_ACTION_FORBIDDEN", "Không được tự khóa, xóa hoặc gỡ vai trò của mình.");
  }
}

async function protectLastAdmin(user) {
  if (await isLastSuperAdmin(user)) {
    throw new HttpError(409, "LAST_SUPER_ADMIN", "Phải còn ít nhất một super-admin đang hoạt động.");
  }
}

router.get("/", requirePermission("users:read"), async (req, res) => {
  // TODO(USER-01) [ĐÃ LÀM]: validate q, roleId, page/limit/sort và kiểu query trong listQuery.
  const { page, limit, sort } = listQuery(req.query, {
    fields: ["fullName", "email", "createdAt", "lastLoginAt"], defaultSort: "-createdAt", users: true,
  });
  const filter = { status: req.query.status || { $ne: "deleted" } };
  if (req.query.roleId) filter.roles = req.query.roleId;
  if (req.query.q) {
    const regex = { $regex: escapeRegex(req.query.q.trim()), $options: "i" };
    filter.$or = [{ fullName: regex }, { email: regex }];
  }
  const [items, totalItems] = await Promise.all([
    User.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});

router.post("/", requirePermission("users:create"), mutation(async (req, res) => {
  // TODO(USER-02) [ĐÃ LÀM]: validate body và roleIds là mảng ObjectId, password/email/name/phone.
  const body = readBody(req.body, ["email", "fullName", "phone", "password", "roleIds"]);
  const clean = userFields(body, true);
  if ("roleIds" in body && !req.permissions.has("roles:assign")) {
    throw new HttpError(403, "FORBIDDEN", "Gán vai trò khi tạo người dùng cần roles:assign.");
  }
  const ids = [...new Set((body.roleIds || []).map((id) => id.toLowerCase()))];
  let roles;
  if (ids.length) {
    roles = await Role.find({ _id: { $in: ids } });
    if (roles.length !== ids.length) throw new HttpError(400, "ROLE_NOT_FOUND", "Có vai trò không tồn tại trong roleIds.");
    // TODO(USER-03) [ĐÃ LÀM]: chống vượt quyền khi tạo user qua missingPermissions.
    for (const role of roles) checkRolePrivilege(role, req.permissions);
  } else {
    roles = await Role.find({ code: "member" });
    if (!roles.length) throw new HttpError(500, "INTERNAL_ERROR", "Chưa seed vai trò member.");
    checkRolePrivilege(roles[0], req.permissions);
  }
  if (await User.exists({ email: clean.email })) {
    throw new HttpError(409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
  }
  const user = await User.create({
    ...clean, passwordHash: await bcrypt.hash(body.password, 10), roles: roles.map((role) => role._id),
  });
  await user.populate("roles");
  res.status(201).location(`${req.baseUrl}/${user._id}`).json(userView(user));
}));

router.get("/:userId", requirePermission("users:read"), async (req, res) => {
  res.json(userView(await loadUser(req.params.userId)));
});

router.patch("/:userId", requirePermission("users:update"), mutation(async (req, res) => {
  // TODO(USER-04) [ĐÃ LÀM]: PATCH allow-list, giữ trường không gửi, cấm tự khóa/bảo vệ admin cuối.
  const user = await loadUser(req.params.userId);
  const clean = userFields(readBody(req.body, ["email", "fullName", "phone", "status"]));
  if (clean.status === "locked") {
    forbidSelf(req, user);
    await protectLastAdmin(user);
  }
  if (clean.email && await User.exists({ email: clean.email, _id: { $ne: user._id } })) {
    throw new HttpError(409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
  }
  Object.assign(user, clean);
  await user.save();
  res.json(userView(user));
}));

router.delete("/:userId", requirePermission("users:delete"), mutation(async (req, res) => {
  // TODO(USER-05) [ĐÃ LÀM]: xóa mềm, cấm tự xóa và bảo vệ super-admin active cuối cùng.
  const user = await loadUser(req.params.userId);
  forbidSelf(req, user);
  await protectLastAdmin(user);
  user.status = "deleted";
  await user.save();
  res.status(204).end();
}));

router.get("/:userId/roles", requirePermission("users:read"), async (req, res) => {
  // TODO(ASSIGN-01) [ĐÃ LÀM]: trả vai trò của user dưới dạng { data, meta }.
  const user = await loadUser(req.params.userId);
  res.json({ data: user.roles.map(roleSummary), meta: { totalItems: user.roles.length } });
});

router.put("/:userId/roles/:roleId", requirePermission("roles:assign"), mutation(async (req, res) => {
  // TODO(ASSIGN-02) [ĐÃ LÀM]: gán role không vượt quyền, $addToSet idempotent, trả 204.
  const user = await loadUser(req.params.userId);
  const role = await loadRole(req.params.roleId);
  if (req.body !== undefined) readBody(req.body, []);
  checkRolePrivilege(role, req.permissions);
  await User.updateOne({ _id: user._id }, { $addToSet: { roles: role._id } });
  res.status(204).end();
}));

router.delete("/:userId/roles/:roleId", requirePermission("roles:assign"), mutation(async (req, res) => {
  // TODO(ASSIGN-03) [ĐÃ LÀM]: gỡ role với kiểm tra self/escalation/last-admin, $pull, trả 204.
  const user = await loadUser(req.params.userId);
  const role = await loadRole(req.params.roleId);
  forbidSelf(req, user);
  checkRolePrivilege(role, req.permissions);
  if (role.code === "super-admin" && user.roles.some((item) => item._id.equals(role._id))) {
    await protectLastAdmin(user);
  }
  await User.updateOne({ _id: user._id }, { $pull: { roles: role._id } });
  res.status(204).end();
}));

module.exports = router;
