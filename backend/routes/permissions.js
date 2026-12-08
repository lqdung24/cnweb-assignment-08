const express = require("express");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { detail, notAllowedFields } = require("../utils/http");
const { validateDetails } = require("../utils/validation");

const router = express.Router();
router.get("/", authenticate, requirePermission("permissions:read"), async (req, res) => {
  // TODO(PERMISSION-01) [ĐÃ LÀM]: danh mục chỉ đọc, lọc resource, sắp xếp resource/code.
  const details = notAllowedFields(req.query, ["resource"]);
  if (req.query.resource !== undefined && (typeof req.query.resource !== "string" || !req.query.resource.trim())) {
    details.push(detail("resource", "INVALID_VALUE", "resource phải là chuỗi không rỗng."));
  }
  validateDetails(details, "INVALID_QUERY_PARAMETER");
  const filter = req.query.resource ? { resource: req.query.resource.trim() } : {};
  const data = await Permission.find(filter).sort({ resource: 1, code: 1 })
    .select("code resource action description -_id").lean();
  res.json({ data, meta: { totalItems: data.length } });
});

module.exports = router;
