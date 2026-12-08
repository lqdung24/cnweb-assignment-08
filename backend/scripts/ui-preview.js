const path = require("node:path");
const { randomUUID, randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const express = require("express");
const { createApp } = require("../app");
const { PERMISSIONS, ROLES } = require("../seed");
const Permission = require("../models/Permission");
const Role = require("../models/Role");
const User = require("../models/User");

// Synthetic fixtures only. Never reads Atlas or the assignment DB configuration.
async function createPreview(port = 0) {
  const dbName = `rbac_preview_${randomUUID().replaceAll("-", "")}`;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(48).toString("hex");
  let server;
  async function close() {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
  try {
    await mongoose.connect("mongodb://127.0.0.1:27018", { dbName, serverSelectionTimeoutMS: 5000 });
    await Promise.all([Permission.init(), Role.init(), User.init()]);
    await Permission.insertMany(PERMISSIONS);
    const roles = await Role.insertMany(ROLES);
    const password = `Preview@${randomUUID()}`;
    const passwordHash = await bcrypt.hash(password, 4);
    for (const role of roles.filter((item) => item.isSystem)) {
      await User.create({
        email: `${role.code}@example.test`, fullName: `Preview ${role.code}`, passwordHash, roles: [role._id],
      });
    }
    const app = express();
    let baseUrl;
    app.get("/config.js", (req, res) => res.type("js").send(`window.RBAC_CONFIG={apiBase:${JSON.stringify(`${baseUrl}/api/v1`)}};`));
    app.use(express.static(path.join(__dirname, "..", "..", "frontend")));
    app.use(createApp());
    await new Promise((resolve, reject) => {
      server = app.listen(port, "127.0.0.1", resolve);
      server.once("error", reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    return { baseUrl, password, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function main() {
  const preview = await createPreview(5501);
  console.info(`Synthetic UI preview at ${preview.baseUrl}. Use verify-ui.js for automated login.`);
  process.once("SIGTERM", preview.close);
  process.once("SIGINT", preview.close);
}
if (require.main === module) main().catch(() => { console.error("Cannot start isolated preview."); process.exitCode = 1; });
module.exports = { createPreview };
