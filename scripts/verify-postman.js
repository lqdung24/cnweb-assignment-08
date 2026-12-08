const { randomUUID } = require("node:crypto");
const { createPreview } = require("../backend/scripts/ui-preview");
const collection = require("../postman/rbac.postman_collection.json");

async function main() {
  const newman = require(process.env.NEWMAN_MODULE || "newman");
  const preview = await createPreview();
  try {
    const values = { baseUrl: `${preview.baseUrl}/api/v1`, testEmail: `postman-${randomUUID()}@example.test`, testPassword: preview.password };
    for (const [name, role] of Object.entries({ admin: "super-admin", manager: "user-manager", auditor: "auditor", member: "member" })) {
      values[`${name}Email`] = `${role}@example.test`;
      values[`${name}Password`] = preview.password;
    }
    const result = await new Promise((resolve, reject) => {
      newman.run({
        collection, reporters: [],
        envVar: Object.entries(values).map(([key, value]) => ({ key, value })),
      }, (error, summary) => error ? reject(error) : resolve(summary));
    });
    console.info(`Postman: ${result.run.stats.requests.total} requests, ${result.run.stats.assertions.total} assertions, ${result.run.failures.length} failures.`);
    for (const failure of result.run.failures) console.error(failure.source.name, failure.error.message);
    if (result.run.failures.length) process.exitCode = 1;
  } finally { await preview.close(); }
}
main().catch(() => { console.error("Postman verification failed. Check optional Newman installation and local MongoDB."); process.exitCode = 1; });
