// Serialize RBAC mutations in this single Node process, including resource reads.
// Multiple server instances need a DB transaction/distributed locking strategy.
let isLocked = false;
const waiters = [];
const User = require("../models/User");
const { HttpError } = require("./http");

async function acquire() {
  if (isLocked) await new Promise((resolve) => waiters.push(resolve));
  else isLocked = true;
  return () => {
    const next = waiters.shift();
    if (next) next();
    else isLocked = false;
  };
}

function mutation(handler) {
  return async (req, res) => {
    const release = await acquire();
    try {
      // Re-read privileges after waiting: another mutation may have revoked them.
      const user = await User.findById(req.user._id).populate("roles");
      if (!user || user.status !== "active") throw new HttpError(401, "INVALID_TOKEN", "Phiên đăng nhập không còn hiệu lực.");
      const permissions = new Set(user.roles.filter(Boolean).flatMap((role) => role.permissions));
      if ((req.requiredPermissions || []).some((code) => !permissions.has(code))) {
        throw new HttpError(403, "FORBIDDEN", "Quyền của bạn đã thay đổi.");
      }
      req.user = user;
      req.permissions = permissions;
      return await handler(req, res);
    } finally {
      release();
    }
  };
}

module.exports = { mutation };
