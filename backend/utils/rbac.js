const Role = require("../models/Role");
const User = require("../models/User");
const Permission = require("../models/Permission");
const { detail } = require("./http");

const missingPermissions = (codes, myPermissions) => [...new Set(codes)]
  .filter((code) => !myPermissions.has(code));

async function isLastSuperAdmin(user) {
  const superAdmin = await Role.findOne({ code: "super-admin" });
  if (user.status !== "active" || !superAdmin || !user.roles.some((role) => String(role._id || role) === String(superAdmin._id))) {
    return false;
  }
  const others = await User.countDocuments({
    _id: { $ne: user._id }, status: "active", roles: superAdmin._id,
  });
  return others === 0;
}

async function checkPermissionList(permissions) {
  if (!Array.isArray(permissions) || !permissions.every((code) => typeof code === "string")) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      details: [detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền.")],
    };
  }
  const known = new Set((await Permission.find({ code: { $in: permissions } })).map((permission) => permission.code));
  const unknown = permissions.filter((code) => !known.has(code));
  if (unknown.length) {
    return {
      status: 400,
      code: "PERMISSION_NOT_FOUND",
      details: unknown.map((code) => detail("permissions", "NOT_FOUND", `Quyền '${code}' không tồn tại.`)),
    };
  }
  return null;
}

module.exports = { missingPermissions, isLastSuperAdmin, checkPermissionList };
