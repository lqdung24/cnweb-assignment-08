const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { createApp } = require("../app");
const { PERMISSIONS, ROLES } = require("../seed");
const Permission = require("../models/Permission");
const Role = require("../models/Role");
const User = require("../models/User");

test("RBAC HTTP integration on an isolated local test database", { timeout: 60000 }, async (t) => {
  const dbName = `rbac_test_${randomUUID().replaceAll("-", "")}`;
  // Never read production URI or use the assignment database for destructive tests.
  await mongoose.connect("mongodb://127.0.0.1:27018", { dbName, serverSelectionTimeoutMS: 5000 });
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomUUID() + randomUUID();
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  await Promise.all([Permission.init(), Role.init(), User.init()]);
  await Permission.insertMany(PERMISSIONS);
  const roles = await Role.insertMany(ROLES);
  const role = Object.fromEntries(roles.map((item) => [item.code, String(item._id)]));
  const password = `Test@${randomUUID()}`;
  const passwordHash = await bcrypt.hash(password, 4);
  const users = {};
  for (const code of ["super-admin", "user-manager", "auditor", "member"]) {
    users[code] = await User.create({ email: `${code}@example.test`, fullName: `Test ${code}`, passwordHash, roles: [role[code]] });
  }
  const server = createApp(["http://localhost:5500"]).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const tokens = {};
  async function request(method, endpoint, token, body) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${base}${endpoint}`, {
      method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = response.status === 204 ? null : await response.json();
    return { response, data };
  }
  async function expect(method, endpoint, token, body, status, code) {
    const result = await request(method, endpoint, token, body);
    assert.equal(result.response.status, status, `${method} ${endpoint}: ${JSON.stringify(result.data)}`);
    if (code) assert.equal(result.data.error.code, code);
    return result;
  }
  for (const code of Object.keys(users)) {
    const { data } = await expect("POST", "/auth/tokens", null,
      { grantType: "password", email: users[code].email, password }, 200);
    tokens[code] = data.accessToken;
    assert.equal(jwt.decode(data.accessToken).sub, String(users[code]._id));
    assert.equal(jwt.decode(data.accessToken).permissions, undefined);
  }
  const admin = tokens["super-admin"];
  const manager = tokens["user-manager"];
  const auditor = tokens.auditor;
  const memberId = String(users.member._id);
  let createdId;

  await t.test("T01–T05: authorization, paging, search, invalid queries", async () => {
    await expect("GET", "/users", null, undefined, 401, "UNAUTHENTICATED");
    await expect("GET", "/users", tokens.member, undefined, 403, "FORBIDDEN");
    const { data } = await expect("GET", "/users?page=2&limit=3&sort=fullName", auditor, undefined, 200);
    assert.equal(data.meta.totalItems, 4);
    assert.equal(data.data.length, 1);
    assert.equal(data.meta.totalPages, 2);
    const search = await expect("GET", "/users?q=auditor&status=active", auditor, undefined, 200);
    assert.equal(search.data.data.length, 1);
    for (const query of ["limit=500", "q=a", "roleId=bad", "sort=passwordHash", "page=1&page=2"]) {
      await expect("GET", `/users?${query}`, auditor, undefined, 400, "INVALID_QUERY_PARAMETER");
    }
    await expect("GET", "/users?q=%28%28", auditor, undefined, 200);
  });
  await t.test("T06–T12: create/update validation and privilege checks", async () => {
    const body = { email: "new@example.test", fullName: "Test New", password };
    const result = await expect("POST", "/users", manager, body, 201);
    createdId = result.data.id;
    assert.equal(result.response.headers.get("location"), `/api/v1/users/${createdId}`);
    assert.equal(result.data.passwordHash, undefined);
    assert.equal(result.data._id, undefined);
    assert.equal(result.data.roles[0].code, "member");
    await expect("POST", "/users", manager, body, 409, "EMAIL_ALREADY_EXISTS");
    const weak = await expect("POST", "/users", manager, { ...body, password: "123" }, 400, "VALIDATION_ERROR");
    assert.ok(weak.data.error.details.some((item) => item.issue === "WEAK_PASSWORD"));
    await expect("POST", "/users", manager, { ...body, email: "elevated@example.test", roleIds: [role["super-admin"]] }, 403, "PRIVILEGE_ESCALATION");
    const updated = await expect("PATCH", `/users/${createdId}`, manager, { phone: "+84911222333" }, 200);
    assert.equal(updated.data.fullName, body.fullName);
    const forbidden = await expect("PATCH", `/users/${createdId}`, manager, { roles: [] }, 400, "VALIDATION_ERROR");
    assert.equal(forbidden.data.error.details[0].issue, "FIELD_NOT_ALLOWED");
    await expect("PATCH", `/users/${users["user-manager"]._id}`, manager, { status: "locked" }, 403, "SELF_ACTION_FORBIDDEN");
    await expect("POST", "/users", manager, { ...body, roleIds: "bad" }, 400, "VALIDATION_ERROR");
  });
  await t.test("T13–T18: idempotent assignment, immediate revocation and soft delete", async () => {
    const assignment = `/users/${createdId}/roles/${role.auditor}`;
    await expect("PUT", assignment, manager, undefined, 204);
    await expect("PUT", assignment, manager, undefined, 204);
    assert.equal((await User.findById(createdId)).roles.filter((id) => String(id) === role.auditor).length, 1);
    await expect("PUT", `/users/${createdId}/roles/${role["super-admin"]}`, manager, undefined, 403, "PRIVILEGE_ESCALATION");
    await expect("DELETE", `/users/${createdId}`, manager, undefined, 403, "FORBIDDEN");
    await expect("DELETE", `/users/${createdId}`, admin, undefined, 204);
    await expect("GET", `/users/${createdId}`, admin, undefined, 404, "USER_NOT_FOUND");
    await expect("POST", "/auth/tokens", null, { grantType: "password", email: "new@example.test", password }, 401, "INVALID_CREDENTIALS");
    await expect("POST", "/users", admin, { email: "new@example.test", fullName: "Again", password }, 409, "EMAIL_ALREADY_EXISTS");
    await expect("GET", "/users/abc", admin, undefined, 404, "USER_NOT_FOUND");
    await expect("DELETE", `/users/${users["user-manager"]._id}/roles/${role["user-manager"]}`, admin, undefined, 204);
    await expect("GET", "/users", manager, undefined, 403, "FORBIDDEN");
    await expect("PUT", `/users/${users["user-manager"]._id}/roles/${role["user-manager"]}`, admin, undefined, 204);
  });
  await t.test("T19–T24: role protections and malformed JSON", async () => {
    await expect("POST", "/roles", admin, { code: "member", name: "Duplicate" }, 409, "ROLE_CODE_EXISTS");
    await expect("PUT", `/roles/${role.member}/permissions`, admin, { permissions: [] }, 409, "SYSTEM_ROLE_PROTECTED");
    await expect("PUT", `/users/${memberId}/roles/${role["custom-role"]}`, admin, undefined, 204);
    await expect("DELETE", `/roles/${role["custom-role"]}`, admin, undefined, 409, "ROLE_IN_USE");
    await expect("PUT", `/roles/${role["custom-role"]}/permissions`, admin, { permissions: ["users:fly"] }, 400, "PERMISSION_NOT_FOUND");
    await expect("DELETE", `/users/${memberId}/roles/${role["custom-role"]}`, admin, undefined, 204);
    const spoof = await fetch(`${base}/users`, { headers: { Authorization: `Bearer ${tokens.member}`, "X-User-Role": "admin" } });
    assert.equal(spoof.status, 403);
    const malformed = await fetch(`${base}/users`, {
      method: "POST", headers: { Authorization: `Bearer ${manager}`, "Content-Type": "application/json" }, body: '{"bad":',
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error.code, "MALFORMED_JSON");
  });
  await t.test("Last-admin, self-action, locked login, token and role CRUD edge cases", async () => {
    const operator = await Role.create({ code: "operator", name: "Test operator", permissions: PERMISSIONS.map((item) => item.code) });
    const op = await User.create({ email: "operator@example.test", fullName: "Operator Test", passwordHash, roles: [operator._id] });
    const opToken = jwt.sign({ sub: String(op._id) }, process.env.JWT_SECRET);
    const adminId = String(users["super-admin"]._id);
    await expect("PATCH", `/users/${adminId}`, opToken, { status: "locked" }, 409, "LAST_SUPER_ADMIN");
    await expect("DELETE", `/users/${adminId}`, opToken, undefined, 409, "LAST_SUPER_ADMIN");
    await expect("DELETE", `/users/${adminId}/roles/${role["super-admin"]}`, opToken, undefined, 409, "LAST_SUPER_ADMIN");
    await expect("DELETE", `/users/${adminId}`, admin, undefined, 403, "SELF_ACTION_FORBIDDEN");
    await expect("DELETE", `/users/${adminId}/roles/${role.member}`, admin, undefined, 403, "SELF_ACTION_FORBIDDEN");
    await expect("PATCH", `/users/${memberId}`, admin, { status: "locked" }, 200);
    await expect("POST", "/auth/tokens", null, { grantType: "password", email: users.member.email, password }, 403, "ACCOUNT_LOCKED");
    await expect("GET", "/me", tokens.member, undefined, 401, "INVALID_TOKEN");
    await expect("PATCH", `/users/${memberId}`, admin, { status: "active" }, 200);
    await expect("GET", "/me", jwt.sign({ sub: "abc" }, process.env.JWT_SECRET), undefined, 401, "INVALID_TOKEN");
    await expect("GET", "/me", jwt.sign({ sub: memberId }, process.env.JWT_SECRET, { expiresIn: -1 }), undefined, 401, "TOKEN_EXPIRED");
    const result = await expect("POST", "/roles", admin, { code: "temporary", name: "Temporary", permissions: ["users:read"] }, 201);
    const id = result.data.id;
    await expect("PATCH", `/roles/${id}`, admin, { name: "Updated" }, 200);
    await expect("PATCH", `/roles/${id}`, admin, { permissions: [] }, 400, "VALIDATION_ERROR");
    await expect("PUT", `/roles/${id}/permissions`, admin, { permissions: ["roles:read"] }, 200);
    assert.equal((await expect("GET", `/roles/${id}/permissions`, auditor, undefined, 200)).data.data[0].code, "roles:read");
    await expect("DELETE", `/roles/${id}`, admin, undefined, 204);
    await expect("GET", `/roles/${id}`, admin, undefined, 404, "ROLE_NOT_FOUND");
    assert.equal((await expect("GET", "/permissions?resource=users", auditor, undefined, 200)).data.data.length, 4);
    const before = await expect("GET", "/me", admin, undefined, 200);
    assert.deepEqual(before.data.permissions, [...before.data.permissions].sort());
    assert.ok(before.data.lastLoginAt);
    const restricted = await Role.create({ code: "restricted", name: "Restricted operator", permissions: ["roles:update", "roles:read"] });
    const restrictedUser = await User.create({ email: "restricted@example.test", fullName: "Restricted User", passwordHash, roles: [restricted._id] });
    const restrictedToken = jwt.sign({ sub: String(restrictedUser._id) }, process.env.JWT_SECRET);
    const target = await Role.create({ code: "protected-perms", name: "Protected permissions", permissions: ["users:delete"] });
    await expect("PUT", `/roles/${target._id}/permissions`, restrictedToken, { permissions: [] }, 403, "PRIVILEGE_ESCALATION");
    await expect("PUT", `/roles/${target._id}/permissions`, restrictedToken, { permissions: ["users:create"] }, 403, "PRIVILEGE_ESCALATION");
    // Check every request derives permissions from DB, not the still-valid token.
    await expect("PUT", `/roles/${restricted._id}/permissions`, admin, { permissions: [] }, 200);
    await expect("GET", "/roles", restrictedToken, undefined, 403, "FORBIDDEN");
    // Concurrent mutations must preserve the final active super-admin in one server process.
    const secondAdmin = await User.create({ email: "second-admin@example.test", fullName: "Second Admin", passwordHash, roles: [role["super-admin"]] });
    const locked = await Promise.all([
      request("PATCH", `/users/${adminId}`, opToken, { status: "locked" }),
      request("PATCH", `/users/${secondAdmin._id}`, opToken, { status: "locked" }),
    ]);
    assert.deepEqual(locked.map((item) => item.response.status).sort(), [200, 409]);
    assert.equal(await User.countDocuments({ status: "active", roles: role["super-admin"] }), 1);
  });
});
