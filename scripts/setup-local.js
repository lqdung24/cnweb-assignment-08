const { randomBytes } = require("node:crypto");
const { readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");

async function setup() {
  const directory = path.join(__dirname, "..", "backend");
  const template = await readFile(path.join(directory, ".env.example"), "utf8");
  const contents = template.replace("JWT_SECRET=", `JWT_SECRET=${randomBytes(48).toString("hex")}`);
  try {
    await writeFile(path.join(directory, ".env"), contents, { flag: "wx", mode: 0o600 });
    console.info("Đã tạo backend/.env cho local (không đưa lên Git).");
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    console.info("Giữ nguyên backend/.env đã tồn tại.");
  }
}

async function main() {
  try {
    await setup();
  } catch {
    console.error("Không tạo được cấu hình local.");
    process.exitCode = 1;
  }
}

main();
