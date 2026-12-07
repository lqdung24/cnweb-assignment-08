const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createApp } = require("../app");

test("Local scaffold: health, JSON errors and CORS", async (t) => {
  const server = createApp(["http://localhost:5500"]).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });

  const missing = await fetch(`${base}/api/v1/missing`);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.code, "ENDPOINT_NOT_FOUND");

  const malformed = await fetch(`${base}/api/v1/users`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: '{"email":',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error.code, "MALFORMED_JSON");

  const preflight = await fetch(`${base}/api/v1/users`, {
    method: "OPTIONS",
    headers: { Origin: "http://localhost:5500", "Access-Control-Request-Method": "PATCH" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:5500");
  const blocked = await fetch(`${base}/health`, { headers: { Origin: "https://example.com" } });
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});
