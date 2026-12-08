const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const net = require("node:net");
const path = require("node:path");
const { before, after, test } = require("node:test");

const email = process.env.AUTH_TEST_EMAIL;
const password = process.env.AUTH_TEST_PASSWORD;
let server;
let baseUrl;
let token;
let invalidCredentialsMessage;

before(async () => {
  assert.ok(email && password, "Set AUTH_TEST_EMAIL and AUTH_TEST_PASSWORD to an existing local test account.");

  const portProbe = net.createServer();
  portProbe.listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const port = portProbe.address().port;
  await new Promise((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));
  baseUrl = `http://127.0.0.1:${port}/api/v1`;

  server = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Consume server errors without exposing database connection strings or secrets.
  server.stderr.resume();
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Test backend did not start within 20 seconds.")), 20000);
    server.once("exit", () => {
      clearTimeout(timeout);
      reject(new Error("Test backend exited before becoming ready."));
    });
    server.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("Server running on")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    server.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
});

after(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
});

async function request(method, endpoint, body, bearer) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (bearer !== undefined) headers.Authorization = `Bearer ${bearer}`;
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  return { status: response.status, body: await response.json() };
}

test("1. Valid login returns 200 and accessToken", async () => {
  const result = await request("POST", "/auth/tokens", { grantType: "password", email, password });
  assert.equal(result.status, 200);
  assert.equal(typeof result.body.accessToken, "string");
  assert.ok(result.body.accessToken.length > 0);
  token = result.body.accessToken;
});

test("2a. Wrong password returns 401 INVALID_CREDENTIALS", async () => {
  const result = await request("POST", "/auth/tokens", {
    grantType: "password", email, password: `${password}-incorrect`,
  });
  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, "INVALID_CREDENTIALS");
  assert.equal(typeof result.body.error.message, "string");
  invalidCredentialsMessage = result.body.error.message;
});

test("2b. Wrong email returns 401 with the same message", async () => {
  const result = await request("POST", "/auth/tokens", {
    grantType: "password", email: `missing-${crypto.randomUUID()}@example.invalid`, password,
  });
  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, "INVALID_CREDENTIALS");
  assert.ok(invalidCredentialsMessage);
  assert.equal(result.body.error.message, invalidCredentialsMessage);
});

test("3. Missing password returns 400 with password details", async () => {
  const result = await request("POST", "/auth/tokens", { grantType: "password", email });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, "VALIDATION_ERROR");
  assert.ok(Array.isArray(result.body.error.details));
  assert.ok(result.body.error.details.some((item) => item.field === "password" && item.issue === "REQUIRED"));
});

test("4. GET /me without Authorization returns 401 UNAUTHENTICATED", async () => {
  const result = await request("GET", "/me");
  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, "UNAUTHENTICATED");
});

test("5. GET /me with one changed token character returns 401 INVALID_TOKEN", async () => {
  assert.ok(token, "Valid login must succeed first.");
  const signatureIndex = token.lastIndexOf(".") + 1;
  const corruptedToken = token.slice(0, signatureIndex)
    + (token[signatureIndex] === "A" ? "B" : "A") + token.slice(signatureIndex + 1);
  const result = await request("GET", "/me", undefined, corruptedToken);
  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, "INVALID_TOKEN");
});

test("6. GET /me with valid token returns 200, permissions, and no passwordHash", async () => {
  assert.ok(token, "Valid login must succeed first.");
  const result = await request("GET", "/me", undefined, token);
  assert.equal(result.status, 200);
  assert.equal(result.body.email, email);
  assert.ok(Array.isArray(result.body.permissions));
  assert.ok(result.body.permissions.every((permission) => typeof permission === "string"));
  assert.equal(JSON.stringify(result.body).includes('"passwordHash"'), false);
});
