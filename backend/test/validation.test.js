const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readBody, userFields, roleFields, listQuery } = require("../utils/validation");

test("Body validation rejects types, unknown fields and malformed role arrays", () => {
  for (const body of [null, [], "text"]) {
    assert.throws(() => readBody(body, []), { code: "VALIDATION_ERROR" });
  }
  assert.throws(() => readBody({ isAdmin: true }, ["email"]), (error) => error.details[0].issue === "FIELD_NOT_ALLOWED");
  const valid = { email: "  ME@EXAMPLE.TEST ", fullName: "  Test User  ", password: "Valid@2026" };
  assert.deepEqual(userFields(valid, true), { email: "me@example.test", fullName: "Test User" });
  for (const fields of [{ roleIds: "abc" }, { phone: "09123" }, { status: "deleted" }, { fullName: {} }, { password: 123 }]) {
    assert.throws(() => userFields({ ...valid, ...fields }, true), { code: "VALIDATION_ERROR" });
  }
  assert.deepEqual(userFields({ phone: null }), { phone: null });
  assert.deepEqual(userFields({}), {});
  assert.throws(() => userFields({ ...valid, password: `A1@${"đ".repeat(36)}` }, true), { code: "VALIDATION_ERROR" });
});

test("Role validation and query allow-lists reject malformed requests", () => {
  assert.deepEqual(roleFields({ code: "test-role", name: "  Test Role  " }, true), { code: "test-role", name: "Test Role" });
  for (const code of ["UPPER", "x", "1abc"]) {
    assert.throws(() => roleFields({ code, name: "Test Role" }, true), { code: "VALIDATION_ERROR" });
  }
  const options = { fields: ["name", "code"], defaultSort: "name" };
  for (const query of [{ limit: ["1", "2"] }, { page: "1.2" }, { sort: [] }, { q: "a" }, { extra: "x" }]) {
    assert.throws(() => listQuery(query, options), { code: "INVALID_QUERY_PARAMETER" });
  }
});
