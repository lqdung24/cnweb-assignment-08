const { test } = require("node:test");
const assert = require("node:assert/strict");
const Permission = require("../models/Permission");
const Role = require("../models/Role");
const User = require("../models/User");

test("Models use the required collections and unique indexes", () => {
  for (const [model, collection, field] of [
    [Permission, "permissions", "code"],
    [Role, "roles", "code"],
    [User, "users", "email"],
  ]) {
    assert.equal(model.collection.name, collection);
    assert.ok(model.schema.indexes().some(([keys, options]) => keys[field] === 1 && options.unique));
  }
});

test("User normalizes input and has the defaults required by the PDF", async () => {
  const user = new User({
    email: "  MEMBER@EXAMPLE.COM ",
    fullName: "  Test Member  ",
    passwordHash: "test-hash",
  });
  await user.validate();
  assert.equal(user.email, "member@example.com");
  assert.equal(user.fullName, "Test Member");
  assert.equal(user.status, "active");
  assert.equal(user.phone, null);
  assert.equal(user.lastLoginAt, null);
  assert.equal(user.roles.length, 0);
  assert.equal(User.schema.path("roles").embeddedSchemaType.options.ref, "Role");
  assert.equal(User.schema.path("passwordHash").options.select, false);
  assert.equal(user.toJSON().passwordHash, undefined);
  assert.equal(User.schema.options.timestamps, true);
});

test("User rejects invalid values and missing required fields", async () => {
  const invalid = new User({
    email: "invalid", fullName: "A", phone: "0912345678", status: "disabled",
  });
  await assert.rejects(invalid.validate(), (error) => {
    for (const field of ["email", "fullName", "phone", "status", "passwordHash"]) {
      assert.ok(error.errors[field], field);
    }
    return true;
  });
  await assert.rejects(new User({ fullName: "A".repeat(101) }).validate(), (error) => {
    assert.ok(error.errors.fullName);
    return true;
  });
  await new User({
    email: "member@example.com", fullName: "Test Member",
    passwordHash: "test-hash", phone: "+84912345678",
  }).validate();
});

test("Role validates code/name and protects immutable fields", async () => {
  const role = new Role({ code: "tro-giang", name: "  Trợ giảng  " });
  await role.validate();
  assert.equal(role.name, "Trợ giảng");
  assert.equal(role.isSystem, false);
  assert.equal(role.description, null);
  assert.deepEqual([...role.permissions], []);
  assert.equal(Role.schema.options.timestamps, true);

  for (const code of ["ABc", "ab", "1admin", "role_name", "a".repeat(51)]) {
    await assert.rejects(new Role({ code, name: "Test Role" }).validate(), (error) => {
      assert.ok(error.errors.code);
      return true;
    });
  }
  await assert.rejects(new Role({ code: "valid", name: "A" }).validate(), (error) => {
    assert.ok(error.errors.name);
    return true;
  });
  role.isNew = false;
  role.code = "changed";
  role.isSystem = true;
  assert.equal(role.code, "tro-giang");
  assert.equal(role.isSystem, false);
});

test("Permission requires code, resource and action", async () => {
  await assert.rejects(new Permission().validate(), (error) => {
    for (const field of ["code", "resource", "action"]) assert.ok(error.errors[field]);
    return true;
  });
  const permission = new Permission({ code: "users:read", resource: "users", action: "read" });
  await permission.validate();
  assert.equal(permission.description, "");
});
