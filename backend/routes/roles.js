const express = require("express");
const Role = require("../models/Role");
const User = require("../models/User");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { HttpError, isObjectId, escapeRegex, pageMeta, roleView } = require("../utils/http");
const { readBody, roleFields, listQuery } = require("../utils/validation");
const { missingPermissions, checkPermissionList } = require("../utils/rbac");
const { mutation } = require("../utils/mutation");

const router = express.Router();
router.use(authenticate);
const countUsers = (id) => User.countDocuments({ roles: id, status: { $ne: "deleted" } });
const view = async (role) => roleView(role, await countUsers(role._id));

async function loadRole(id) {
  const role = isObjectId(id) ? await Role.findById(id) : null;
  if (!role) throw new HttpError(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  return role;
}

async function validatePermissions(codes) {
  const error = await checkPermissionList(codes);
  if (error) throw new HttpError(error.status, error.code, "Danh sách quyền không hợp lệ.", error.details);
  return [...new Set(codes)];
}

function checkPrivilege(codes, permissions) {
  if (missingPermissions(codes, permissions).length) {
    throw new HttpError(403, "PRIVILEGE_ESCALATION", "Không thể thêm hoặc bớt quyền mà bạn không có.");
  }
}

function protectSystem(role) {
  if (role.isSystem) throw new HttpError(409, "SYSTEM_ROLE_PROTECTED", "Không được xóa hoặc đổi bộ quyền của vai trò hệ thống.");
}

router.get("/", requirePermission("roles:read"), async (req, res) => {
  // TODO(ROLE-01) [ĐÃ LÀM]: danh sách có tìm kiếm, phân trang, sắp xếp và userCount.
  const { page, limit, sort } = listQuery(req.query, {
    fields: ["name", "code", "createdAt"], defaultSort: "name",
  });
  const filter = {};
  if (req.query.q) {
    const regex = { $regex: escapeRegex(req.query.q.trim()), $options: "i" };
    filter.$or = [{ name: regex }, { code: regex }];
  }
  const [items, totalItems] = await Promise.all([
    Role.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Role.countDocuments(filter),
  ]);
  res.json({ data: await Promise.all(items.map(view)), meta: pageMeta(page, limit, totalItems) });
});

router.post("/", requirePermission("roles:create"), mutation(async (req, res) => {
  // TODO(ROLE-02) [ĐÃ LÀM]: tạo role, kiểm tra danh mục quyền/vượt quyền/trùng code, 201 + Location.
  const body = readBody(req.body, ["code", "name", "description", "permissions"]);
  const clean = roleFields(body, true);
  const permissions = await validatePermissions(body.permissions === undefined ? [] : body.permissions);
  checkPrivilege(permissions, req.permissions);
  if (await Role.exists({ code: clean.code })) throw new HttpError(409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
  const role = await Role.create({ ...clean, permissions });
  res.status(201).location(`${req.baseUrl}/${role._id}`).json(await view(role));
}));

router.get("/:roleId", requirePermission("roles:read"), async (req, res) => {
  res.json(await view(await loadRole(req.params.roleId)));
});

router.patch("/:roleId", requirePermission("roles:update"), mutation(async (req, res) => {
  // TODO(ROLE-03) [ĐÃ LÀM]: chỉ sửa name/description; cấm đổi code/isSystem/permissions qua PATCH.
  const role = await loadRole(req.params.roleId);
  Object.assign(role, roleFields(readBody(req.body, ["name", "description"])));
  await role.save();
  res.json(await view(role));
}));

router.delete("/:roleId", requirePermission("roles:delete"), mutation(async (req, res) => {
  // TODO(ROLE-04) [ĐÃ LÀM]: không xóa role hệ thống hoặc role đang dùng.
  const role = await loadRole(req.params.roleId);
  protectSystem(role);
  if (await countUsers(role._id)) throw new HttpError(409, "ROLE_IN_USE", "Vai trò đang được gán cho người dùng.");
  await role.deleteOne();
  res.status(204).end();
}));

router.get("/:roleId/permissions", requirePermission("roles:read"), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  const data = await Permission.find({ code: { $in: role.permissions } })
    .sort({ resource: 1, code: 1 }).select("code resource action description -_id").lean();
  res.json({ data, meta: { totalItems: data.length } });
});

router.put("/:roleId/permissions", requirePermission("roles:update"), mutation(async (req, res) => {
  // TODO(ROLE-05) [ĐÃ LÀM]: thay bộ quyền, bảo vệ role hệ thống và chống vượt quyền ở phần thêm/bớt.
  const role = await loadRole(req.params.roleId);
  const body = readBody(req.body, ["permissions"]);
  const permissions = await validatePermissions(body.permissions);
  protectSystem(role);
  const changed = [
    ...permissions.filter((code) => !role.permissions.includes(code)),
    ...role.permissions.filter((code) => !permissions.includes(code)),
  ];
  checkPrivilege(changed, req.permissions);
  role.permissions = permissions;
  await role.save();
  res.json(await view(role));
}));

module.exports = router;
