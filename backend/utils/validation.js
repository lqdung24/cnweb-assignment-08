const { HttpError, detail, notAllowedFields, isObjectId, parsePaging, parseSort } = require("./http");

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;

function validateDetails(details, code = "VALIDATION_ERROR") {
  if (details.length) throw new HttpError(400, code,
    code === "INVALID_QUERY_PARAMETER" ? "Tham số truy vấn không hợp lệ." : "Dữ liệu đầu vào không hợp lệ.", details);
}

function readBody(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Body phải là đối tượng JSON.",
      [detail("body", "INVALID_TYPE", "Body phải là đối tượng JSON.")]);
  }
  validateDetails(notAllowedFields(body, allowed));
  return body;
}

function stringField(body, key, details, { required = false, min = 0, max = Infinity, nullable = false, pattern } = {}) {
  if (!(key in body)) {
    if (required) details.push(detail(key, "REQUIRED", `Thiếu trường ${key}.`));
    return;
  }
  const value = body[key];
  if (nullable && value === null) return;
  if (typeof value !== "string") {
    details.push(detail(key, "INVALID_TYPE", `${key} phải là chuỗi${nullable ? " hoặc null" : ""}.`));
    return;
  }
  const clean = value.trim();
  if (clean.length < min || clean.length > max || (pattern && !pattern.test(clean))) {
    details.push(detail(key, "INVALID_VALUE", `${key} không đúng định dạng hoặc độ dài cho phép.`));
  }
}

function userFields(body, creating = false) {
  const details = [];
  stringField(body, "email", details, { required: creating, min: 1, pattern: EMAIL_RE });
  stringField(body, "fullName", details, { required: creating, min: 2, max: 100 });
  stringField(body, "phone", details, { nullable: true, pattern: PHONE_RE });
  if (creating) {
    if (typeof body.password !== "string") {
      details.push(detail("password", body.password === undefined ? "REQUIRED" : "INVALID_TYPE", "Mật khẩu phải là chuỗi."));
    } else if (!PASSWORD_RE.test(body.password) || Buffer.byteLength(body.password, "utf8") > 72) {
      details.push(detail("password", "WEAK_PASSWORD", "Mật khẩu 8 ký tự trở lên, có chữ hoa, số, ký tự đặc biệt và tối đa 72 byte."));
    }
    if ("roleIds" in body && (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId))) {
      details.push(detail("roleIds", "INVALID_VALUE", "roleIds phải là mảng ObjectId hợp lệ."));
    }
  }
  if ("status" in body && !["active", "locked"].includes(body.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }
  validateDetails(details);
  const clean = {};
  for (const key of ["email", "fullName", "phone", "status"]) {
    if (key in body) clean[key] = typeof body[key] === "string" ? body[key].trim() : body[key];
  }
  if (clean.email) clean.email = clean.email.toLowerCase();
  return clean;
}

function roleFields(body, creating = false) {
  const details = [];
  stringField(body, "name", details, { required: creating, min: 2, max: 100 });
  stringField(body, "description", details, { nullable: true });
  if (creating) stringField(body, "code", details, { required: true, pattern: /^[a-z][a-z0-9-]{2,49}$/ });
  validateDetails(details);
  const clean = {};
  for (const key of ["code", "name", "description"]) {
    if (key in body) clean[key] = typeof body[key] === "string" ? body[key].trim() : body[key];
  }
  return clean;
}

function listQuery(query, { fields, defaultSort, users = false }) {
  const details = notAllowedFields(query, ["q", "sort", "page", "limit", ...(users ? ["status", "roleId"] : [])]);
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort === undefined ? defaultSort : query.sort, fields, details);
  if (query.q !== undefined && (typeof query.q !== "string" || query.q.trim().length < 2)) {
    details.push(detail("q", "INVALID_VALUE", "q phải là chuỗi có ít nhất 2 ký tự."));
  }
  if (users && query.status !== undefined && !["active", "locked"].includes(query.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }
  if (users && query.roleId !== undefined && !isObjectId(query.roleId)) {
    details.push(detail("roleId", "INVALID_VALUE", "roleId phải là ObjectId hợp lệ."));
  }
  if (!Number.isSafeInteger((page - 1) * limit)) details.push(detail("page", "OUT_OF_RANGE", "page quá lớn."));
  validateDetails(details, "INVALID_QUERY_PARAMETER");
  return { page, limit, sort };
}

module.exports = {
  PASSWORD_RE, EMAIL_RE, PHONE_RE, readBody, stringField,
  validateDetails, userFields, roleFields, listQuery,
};
