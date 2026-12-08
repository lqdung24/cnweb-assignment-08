const { writeFile, mkdir } = require("node:fs/promises");
const path = require("node:path");

const variables = [
  ["baseUrl", "http://localhost:3001/api/v1"],
  ...["admin", "manager", "auditor", "member"].flatMap((name) => [
    [`${name}Email`, ""], [`${name}Password`, ""], [`${name}Token`, ""],
  ]),
  ["adminId", ""], ["managerId", ""], ["memberId", ""],
  ["superRoleId", ""], ["managerRoleId", ""], ["auditorRoleId", ""], ["memberRoleId", ""], ["customRoleId", ""],
  ["testPassword", ""], ["testEmail", ""], ["createdId", ""],
];
function request(name, method, endpoint, token, body, status, code, extra = [], headers = []) {
  const script = [`pm.test("HTTP ${status}", () => pm.response.to.have.status(${status}));`];
  if (code) script.push(`pm.test("Error ${code}", () => pm.expect(pm.response.json().error.code).to.eql("${code}"));`);
  script.push(...extra);
  return {
    name,
    request: {
      method,
      header: [...headers, ...(body === undefined ? [] : [{ key: "Content-Type", value: "application/json" }])],
      auth: token ? { type: "bearer", bearer: [{ key: "token", value: `{{${token}Token}}`, type: "string" }] } : { type: "noauth" },
      url: `{{baseUrl}}${endpoint}`,
      ...(body === undefined ? {} : { body: { mode: "raw", raw: typeof body === "string" ? body : JSON.stringify(body, null, 2), options: { raw: { language: "json" } } } }),
    },
    event: [{ listen: "test", script: { type: "text/javascript", exec: script } }],
  };
}
const r = request;
const setup = [];
for (const name of ["admin", "manager", "auditor", "member"]) {
  setup.push(r(`Login ${name}`, "POST", "/auth/tokens", null,
    { grantType: "password", email: `{{${name}Email}}`, password: `{{${name}Password}}` }, 200, null,
    [`pm.collectionVariables.set("${name}Token", pm.response.json().accessToken);`]));
  if (name !== "auditor") setup.push(r(`Identify ${name}`, "GET", "/me", name, undefined, 200, null,
    [`pm.collectionVariables.set("${name}Id", pm.response.json().id);`]));
}
setup.push(r("Resolve role IDs", "GET", "/roles?limit=100", "admin", undefined, 200, null, [
  'const mapping = {"super-admin":"superRoleId","user-manager":"managerRoleId","auditor":"auditorRoleId","member":"memberRoleId","custom-role":"customRoleId"};',
  "for (const role of pm.response.json().data) if (mapping[role.code]) pm.collectionVariables.set(mapping[role.code], role.id);",
  'pm.test("Seed includes custom-role", () => pm.expect(pm.collectionVariables.get("customRoleId")).to.be.ok);',
]));
setup.push(r("Remove custom role from member for permission tests", "DELETE", "/users/{{memberId}}/roles/{{customRoleId}}", "admin", undefined, 204));
const body = { email: "{{testEmail}}", fullName: "Postman Test User", password: "{{testPassword}}" };
const cases = [
  r("T01 No token", "GET", "/users", null, undefined, 401, "UNAUTHENTICATED"),
  r("T02 Member denied users list", "GET", "/users", "member", undefined, 403, "FORBIDDEN"),
  r("T03 Pagination", "GET", "/users?page=2&limit=3&sort=fullName", "auditor", undefined, 200, null,
    ['pm.test("Pagination metadata", () => { const m=pm.response.json().meta; pm.expect(m.page).to.eql(2); pm.expect(m.limit).to.eql(3); });']),
  r("T04 Search/filter", "GET", "/users?q=nguyen&status=active", "auditor", undefined, 200),
  r("T05 Invalid limit", "GET", "/users?limit=500", "auditor", undefined, 400, "INVALID_QUERY_PARAMETER"),
  r("T06 Create user", "POST", "/users", "manager", body, 201, null, [
    'pm.collectionVariables.set("createdId", pm.response.json().id);',
    'pm.test("Location and safe fields", () => { pm.expect(pm.response.headers.get("Location")).to.include(pm.response.json().id); pm.expect(pm.response.json()).not.to.have.property("passwordHash"); });',
  ]),
  r("T07 Duplicate email", "POST", "/users", "manager", body, 409, "EMAIL_ALREADY_EXISTS"),
  r("T08 Weak password", "POST", "/users", "manager", { ...body, password: "123" }, 400, "VALIDATION_ERROR",
    ['pm.test("Weak password detail", () => pm.expect(pm.response.json().error.details.some(d=>d.issue==="WEAK_PASSWORD")).to.eql(true));']),
  r("T09 Escalation on creation", "POST", "/users", "manager", { ...body, roleIds: ["{{superRoleId}}"] }, 403, "PRIVILEGE_ESCALATION"),
  r("T10 Partial update", "PATCH", "/users/{{createdId}}", "manager", { phone: "+84911222333" }, 200, null,
    ['pm.test("Other fields unchanged", () => pm.expect(pm.response.json().fullName).to.eql("Postman Test User"));']),
  r("T11 Forbidden field", "PATCH", "/users/{{createdId}}", "manager", { roles: [] }, 400, "VALIDATION_ERROR",
    ['pm.test("Field not allowed", () => pm.expect(pm.response.json().error.details[0].issue).to.eql("FIELD_NOT_ALLOWED"));']),
  r("T12 Self lock", "PATCH", "/users/{{managerId}}", "manager", { status: "locked" }, 403, "SELF_ACTION_FORBIDDEN"),
  r("T13 Assign first time", "PUT", "/users/{{createdId}}/roles/{{auditorRoleId}}", "manager", undefined, 204),
  r("T13 Assign second time", "PUT", "/users/{{createdId}}/roles/{{auditorRoleId}}", "manager", undefined, 204),
  r("T13 Verify no duplicate role", "GET", "/users/{{createdId}}/roles", "auditor", undefined, 200, null,
    ['pm.test("Role assigned once", () => pm.expect(pm.response.json().data.filter(r=>r.id===pm.collectionVariables.get("auditorRoleId")).length).to.eql(1));']),
  r("T14 Escalation on assignment", "PUT", "/users/{{createdId}}/roles/{{superRoleId}}", "manager", undefined, 403, "PRIVILEGE_ESCALATION"),
  r("T15 Revoke manager", "DELETE", "/users/{{managerId}}/roles/{{managerRoleId}}", "admin", undefined, 204),
  r("T15 Old token loses permission", "GET", "/users", "manager", undefined, 403, "FORBIDDEN"),
  r("T15 Restore manager for remaining tests", "PUT", "/users/{{managerId}}/roles/{{managerRoleId}}", "admin", undefined, 204),
  r("T16 Manager cannot delete", "DELETE", "/users/{{createdId}}", "manager", undefined, 403, "FORBIDDEN"),
  r("T17 Soft delete", "DELETE", "/users/{{createdId}}", "admin", undefined, 204),
  r("T17 Deleted detail is missing", "GET", "/users/{{createdId}}", "admin", undefined, 404, "USER_NOT_FOUND"),
  r("T17 Deleted login fails", "POST", "/auth/tokens", null, { grantType: "password", email: "{{testEmail}}", password: "{{testPassword}}" }, 401, "INVALID_CREDENTIALS"),
  r("T18 Invalid resource ID", "GET", "/users/abc", "admin", undefined, 404, "USER_NOT_FOUND"),
  r("T19 Duplicate role code", "POST", "/roles", "admin", { code: "member", name: "Duplicate" }, 409, "ROLE_CODE_EXISTS"),
  r("T20 System role permissions", "PUT", "/roles/{{memberRoleId}}/permissions", "admin", { permissions: [] }, 409, "SYSTEM_ROLE_PROTECTED"),
  r("T21 Prepare role-in-use", "PUT", "/users/{{memberId}}/roles/{{customRoleId}}", "admin", undefined, 204),
  r("T21 Role in use", "DELETE", "/roles/{{customRoleId}}", "admin", undefined, 409, "ROLE_IN_USE"),
  r("T21 Remove temporary role assignment", "DELETE", "/users/{{memberId}}/roles/{{customRoleId}}", "admin", undefined, 204),
  r("T22 Unknown permission", "PUT", "/roles/{{customRoleId}}/permissions", "admin", { permissions: ["users:fly"] }, 400, "PERMISSION_NOT_FOUND"),
  r("T23 Forged role header ignored", "GET", "/users", "member", undefined, 403, "FORBIDDEN", [], [{ key: "X-User-Role", value: "admin" }]),
  r("T24 Malformed JSON", "POST", "/users", "manager", '{"email":', 400, "MALFORMED_JSON"),
];

async function main() {
  const destination = path.join(__dirname, "..", "postman");
  await mkdir(destination, { recursive: true });
  await writeFile(path.join(destination, "rbac.postman_collection.json"), JSON.stringify({
    info: {
      name: "RBAC — T01–T24",
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      description: "Run ONLY on disposable test data. Set four account emails/passwords and testPassword privately. T15 revokes/restores manager; T17 soft-deletes a new fixture; T21 assigns/removes custom-role from member. Set a fresh testEmail for every run. Accounts must have exactly their system role before setup, apart from member custom-role which setup removes. No credentials are included.",
    },
    variable: variables.map(([key, value]) => ({ key, value, type: "string" })),
    item: [{ name: "00 Setup — read description before running", item: setup }, { name: "T01–T24", item: cases }],
  }, null, 2) + "\n");
}
main().catch(() => { console.error("Cannot generate Postman collection."); process.exitCode = 1; });
