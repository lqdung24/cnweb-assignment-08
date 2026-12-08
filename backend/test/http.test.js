const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const mongoose = require("mongoose");
const {
  notAllowedFields, isObjectId, parsePaging, parseSort,
  escapeRegex, pageMeta, userView,
} = require("../utils/http");
const { missingPermissions, checkPermissionList } = require("../utils/rbac");
const { createApp } = require("../app");
const { PERMISSIONS, ROLES } = require("../seed");

test("HTTP helpers validate paging, sort, allow-list and ObjectId", () => {
  const details = [];
  assert.deepEqual(parsePaging({}, details), { page: 1, limit: 10 });
  parsePaging({ page: 0, limit: 500 }, details);
  assert.deepEqual(details.map((entry) => entry.field), ["page", "limit"]);
  const sortErrors = [];
  assert.deepEqual(parseSort("-createdAt,fullName", ["createdAt", "fullName"], sortErrors), {
    createdAt: -1, fullName: 1,
  });
  parseSort("passwordHash", ["createdAt"], sortErrors);
  assert.equal(sortErrors[0].issue, "FIELD_NOT_SORTABLE");
  assert.equal(notAllowedFields({ email: "a", roles: [] }, ["email"])[0].issue, "FIELD_NOT_ALLOWED");
  assert.equal(isObjectId("abc"), false);
  assert.equal(isObjectId(undefined), false);
  assert.equal(isObjectId(String(new mongoose.Types.ObjectId())), true);
});

test("Resource view excludes private fields and renders populated roles", () => {
  const id = new mongoose.Types.ObjectId();
  const result = userView({
    _id: id, email: "member@example.com", fullName: "Member",
    passwordHash: "private", __v: 1,
    roles: [{ _id: id, code: "member", name: "Thành viên" }, null],
  });
  assert.equal(result.id, String(id));
  assert.equal(result.roles[0].code, "member");
  for (const field of ["passwordHash", "_id", "__v"]) assert.equal(field in result, false);
  assert.equal(new RegExp(escapeRegex("((a+b.*")).test("((a+b.*"), true);
  assert.equal(pageMeta(1, 10, 0).totalPages, 1);
});

test("RBAC helper detects missing permissions; invalid permission lists avoid DB queries", async () => {
  assert.deepEqual(missingPermissions(["users:read", "users:delete", "users:delete"], new Set(["users:read"])), ["users:delete"]);
  assert.equal((await checkPermissionList("users:read")).code, "VALIDATION_ERROR");
});

test("Seed catalog imports without connecting or writing to MongoDB", () => {
  assert.equal(PERMISSIONS.length, 10);
  assert.equal(ROLES[0].code, "super-admin");
  assert.equal(ROLES.length, 5);
  assert.deepEqual(ROLES.find((role) => role.code === "member").permissions, []);
  assert.equal(ROLES.find((role) => role.code === "user-manager").permissions.length, 6);
  assert.equal(ROLES.find((role) => role.code === "auditor").permissions.length, 3);
  assert.equal(mongoose.connection.readyState, 0);
});

test("Business routes require authentication; malformed login avoids DB queries", async (t) => {
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  for (const endpoint of ["/me", "/users", "/roles", "/permissions"]) {
    assert.equal((await fetch(`${base}${endpoint}`)).status, 401);
  }
  const login = await fetch(`${base}/auth/tokens`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grantType: "password", email: "invalid" }),
  });
  assert.equal(login.status, 400);
});
