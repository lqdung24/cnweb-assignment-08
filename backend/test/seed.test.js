const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, writeFile, unlink, rmdir } = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const { loadUsers } = require("../seed");

test("Seed reads private input, validates all roles and rejects placeholders before DB connection", async (t) => {
  const directory = await mkdtemp("/tmp/opencode/rbac-seed-test-");
  const filename = path.join(directory, "users.json");
  const previousFile = process.env.SEED_USERS_FILE;
  const previousPassword = process.env.RBAC_TEST_SEED_PASSWORD;
  process.env.SEED_USERS_FILE = filename;
  process.env.RBAC_TEST_SEED_PASSWORD = "Synthetic@2026";
  t.after(async () => {
    await unlink(filename);
    await rmdir(directory);
    if (previousFile === undefined) delete process.env.SEED_USERS_FILE;
    else process.env.SEED_USERS_FILE = previousFile;
    if (previousPassword === undefined) delete process.env.RBAC_TEST_SEED_PASSWORD;
    else process.env.RBAC_TEST_SEED_PASSWORD = previousPassword;
  });
  const input = ["super-admin", "user-manager", "auditor", "member"].map((code) => ({
    email: `${code}@example.test`, fullName: `Test ${code}`,
    roles: code === "member" ? [code, "custom-role"] : [code],
    passwordEnv: "RBAC_TEST_SEED_PASSWORD",
  }));
  await writeFile(filename, JSON.stringify(input));
  const users = await loadUsers();
  assert.equal(users.length, 4);
  assert.equal(users[0].roles[0], "super-admin");
  assert.equal(mongoose.connection.readyState, 0);
  const invalid = structuredClone(input);
  invalid[0].email = "<MSSV>@sis.hust.edu.vn";
  await writeFile(filename, JSON.stringify(invalid));
  await assert.rejects(loadUsers(), /placeholder/);
  invalid[0] = input[0];
  invalid[1].email = input[0].email;
  await writeFile(filename, JSON.stringify(invalid));
  await assert.rejects(loadUsers(), /Duplicate/);
  invalid[1] = input[1];
  invalid[3].roles = ["member"];
  await writeFile(filename, JSON.stringify(invalid));
  await assert.rejects(loadUsers(), /role assignments/);
  assert.equal(mongoose.connection.readyState, 0);
});
