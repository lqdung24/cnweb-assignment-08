const mongoose = require("mongoose");

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details && details.length) error.details = details;
  return res.status(status).json({ error });
}

const detail = (field, issue, message) => ({ field, issue, message });

function notAllowedFields(body, allowed) {
  return Object.keys(body || {})
    .filter((key) => !allowed.includes(key))
    .map((key) => detail(key, "FIELD_NOT_ALLOWED", `Trường '${key}' không được phép gửi lên endpoint này.`));
}

const isObjectId = (id) => typeof id === "string" && mongoose.isValidObjectId(id)
  && String(new mongoose.Types.ObjectId(id)) === String(id);

function parsePaging(query, details) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 10 : Number(query.limit);
  if (Array.isArray(query.page) || (query.page !== undefined && !/^[1-9]\d*$/.test(String(query.page)))
    || !Number.isSafeInteger(page) || page < 1) {
    details.push(detail("page", "INVALID_VALUE", "page phải là số nguyên ≥ 1."));
  }
  if (Array.isArray(query.limit) || (query.limit !== undefined && !/^[1-9]\d*$/.test(String(query.limit)))
    || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    details.push(detail("limit", "OUT_OF_RANGE", "limit phải trong khoảng 1–100."));
  }
  return { page, limit };
}

function parseSort(raw, allowed, details) {
  const sort = {};
  if (typeof raw !== "string" || !raw.trim()) {
    details.push(detail("sort", "INVALID_VALUE", "sort phải là chuỗi trường sắp xếp."));
    return sort;
  }
  for (const part of String(raw).split(",").map((value) => value.trim()).filter(Boolean)) {
    const field = part.replace(/^-/, "");
    if (!allowed.includes(field)) {
      details.push(detail("sort", "FIELD_NOT_SORTABLE", `Không sắp xếp được theo '${field}'.`));
      continue;
    }
    sort[field] = part.startsWith("-") ? -1 : 1;
  }
  return sort;
}

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pageMeta = (page, limit, totalItems) => ({
  page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)),
});
const roleSummary = (role) => ({ id: String(role._id), code: role.code, name: role.name });

function userView(user) {
  return {
    id: String(user._id),
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    status: user.status,
    roles: (user.roles || []).filter((role) => role && role.code).map(roleSummary),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function roleView(role, userCount) {
  return {
    id: String(role._id),
    code: role.code,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: [...role.permissions],
    userCount,
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

module.exports = {
  fail, detail, notAllowedFields, isObjectId, parsePaging, parseSort,
  escapeRegex, pageMeta, userView, roleView, roleSummary, HttpError,
};
