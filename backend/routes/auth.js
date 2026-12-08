const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { fail, detail, userView } = require("../utils/http");
const { readBody, validateDetails, stringField, EMAIL_RE } = require("../utils/validation");

const router = express.Router();

router.post("/auth/tokens", async (req, res) => {
  // TODO(AUTH-01) [ĐÃ LÀM]: validate body, allow-list, kiểu email/password và grantType.
  const { grantType, email, password } = readBody(req.body, ["grantType", "email", "password"]);
  const details = [];
  if (grantType !== "password") details.push(detail("grantType", "UNSUPPORTED", "grantType phải là 'password'."));
  stringField({ email }, "email", details, { min: 1, pattern: EMAIL_RE });
  if (typeof password !== "string" || !password) details.push(detail("password", "REQUIRED", "Thiếu mật khẩu dạng chuỗi."));
  validateDetails(details);

  const user = await User.findOne({
    email: String(email).trim().toLowerCase(), status: { $ne: "deleted" },
  }).select("+passwordHash");
  const isValid = user && await bcrypt.compare(String(password), user.passwordHash);
  if (!isValid) return fail(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
  // TODO(AUTH-02) [ĐÃ LÀM]: tài khoản locked trả 403 ACCOUNT_LOCKED sau khi kiểm tra mật khẩu.
  if (user.status === "locked") return fail(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");

  user.lastLoginAt = new Date();
  await user.save();
  const ttl = Number(process.env.ACCESS_TOKEN_TTL || 3600);
  const accessToken = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: ttl });
  res.set("Cache-Control", "no-store");
  return res.json({ tokenType: "Bearer", accessToken, expiresIn: ttl });
});

router.get("/me", authenticate, (req, res) => {
  res.json({ ...userView(req.user), permissions: [...req.permissions].sort() });
});

module.exports = router;
