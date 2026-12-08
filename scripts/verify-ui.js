const path = require("node:path");
const { mkdir } = require("node:fs/promises");
const { createPreview } = require("../backend/scripts/ui-preview");

async function main() {
  // Optional tooling installed outside the repo; no runtime dependency required.
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
  const preview = await createPreview();
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    });
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const destination = path.join(__dirname, "..", "verification", "screenshots");
    await mkdir(destination, { recursive: true });
    async function login(role) {
      await page.goto(preview.baseUrl);
      await page.getByLabel("Email", { exact: true }).fill(`${role}@example.test`);
      await page.getByLabel("Mật khẩu", { exact: true }).fill(preview.password);
      await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
      await page.getByRole("button", { name: "Đăng xuất", exact: true }).waitFor();
    }
    const logout = () => page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await login("super-admin");
    await page.getByText("Preview member", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(destination, "super-admin.png"), fullPage: true });
    await page.getByRole("button", { name: "+ Thêm người dùng" }).click();
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByText("Email không hợp lệ.", { exact: true }).waitFor();
    await page.locator("#field-email").fill("ui-created@example.test");
    await page.locator("#field-fullName").fill("UI Created Test");
    await page.locator("#field-password").fill(preview.password);
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    const createdRow = page.getByRole("row").filter({ hasText: "ui-created@example.test" });
    await createdRow.waitFor();
    await createdRow.getByRole("button", { name: "Sửa", exact: true }).click();
    await page.locator("#field-phone").fill("+84911222333");
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await createdRow.getByRole("button", { name: "Vai trò", exact: true }).click();
    await page.getByRole("checkbox", { name: /Kiểm toán viên/ }).check();
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await createdRow.getByText("Kiểm toán viên", { exact: true }).waitFor();
    // Simulate one failed assignment while another operation succeeds.
    await createdRow.getByRole("button", { name: "Vai trò", exact: true }).click();
    await page.getByRole("checkbox", { name: /Kiểm toán viên/ }).uncheck();
    await page.getByRole("checkbox", { name: /Quản lý người dùng/ }).check();
    await page.route("**/api/v1/users/*/roles/*", async (route) => {
      if (route.request().method() === "PUT") {
        await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({
          error: { code: "TEST_CONFLICT", message: "Synthetic assignment failure" },
        }) });
      } else await route.continue();
    });
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.getByRole("alert").filter({ hasText: "Synthetic assignment failure" }).waitFor();
    await page.unroute("**/api/v1/users/*/roles/*");
    await createdRow.getByText("Thành viên", { exact: true }).waitFor();
    if (await createdRow.getByText("Kiểm toán viên", { exact: true }).count()) throw new Error("Successful unassignment was not preserved");
    await page.getByRole("textbox", { name: "Tìm người dùng", exact: true }).fill("ui-created");
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
    await page.getByRole("textbox", { name: "Tìm người dùng", exact: true }).fill("");
    await page.getByText("Preview member", { exact: true }).waitFor();
    await page.getByRole("button", { name: "+ Thêm người dùng" }).click();
    await page.locator("#field-email").fill("pagination@example.test");
    await page.locator("#field-fullName").fill("Pagination Test");
    await page.locator("#field-password").fill(preview.password);
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Sau", exact: true }).click();
    await page.getByText("Trang 2/2", { exact: true }).waitFor();
    await page.getByRole("row").filter({ hasText: "Preview super-admin" }).waitFor();
    await page.getByRole("button", { name: "Trước", exact: true }).click();
    await page.getByRole("row").filter({ hasText: "pagination@example.test" }).waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("row").filter({ hasText: "pagination@example.test" }).getByRole("button", { name: "Xóa", exact: true }).click();
    await page.getByText("Trang 1/1", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Vai trò", exact: true }).first().click();
    await page.getByRole("button", { name: "+ Thêm vai trò" }).click();
    await page.locator("#field-code").fill("ui-role");
    await page.locator("#field-name").fill("UI Test Role");
    await page.getByRole("checkbox", { name: /^users:read/ }).check();
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.getByRole("textbox", { name: "Tìm vai trò" }).fill("UI Test Role");
    const uiRole = page.getByRole("row").filter({ hasText: "ui-role" });
    await uiRole.waitFor();
    await uiRole.getByRole("button", { name: "Sửa", exact: true }).click();
    await page.locator("#field-name").fill("UI Role Updated");
    await page.getByRole("checkbox", { name: /^roles:read/ }).check();
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.getByRole("textbox", { name: "Tìm vai trò" }).fill("UI Role Updated");
    await uiRole.getByText("UI Role Updated", { exact: true }).waitFor();
    await logout();
    await login("user-manager");
    await page.getByText("UI Created Test", { exact: true }).waitFor();
    if (await page.getByRole("button", { name: "Xóa", exact: true }).count()) throw new Error("Manager sees delete");
    await page.screenshot({ path: path.join(destination, "user-manager.png"), fullPage: true });
    await logout();
    await login("auditor");
    await page.getByText("UI Created Test", { exact: true }).waitFor();
    if (await page.getByRole("button", { name: "+ Thêm người dùng" }).count()) throw new Error("Auditor sees create");
    if (await page.getByRole("button", { name: "Sửa", exact: true }).count()) throw new Error("Auditor sees edit");
    await page.screenshot({ path: path.join(destination, "auditor.png"), fullPage: true });
    await logout();
    await login("member");
    await page.getByRole("heading", { name: "Hồ sơ của tôi" }).waitFor();
    if (await page.getByRole("button", { name: "Người dùng", exact: true }).count()) throw new Error("Member sees users");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(destination, "member-mobile.png"), fullPage: true });
    await page.reload();
    await page.getByRole("heading", { name: "Hồ sơ của tôi" }).waitFor();
    // Force token expiration without exporting session contents.
    await page.evaluate(() => sessionStorage.setItem("rbac_token", "invalid-token"));
    await page.reload();
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await login("super-admin");
    await page.getByText("UI Created Test", { exact: true }).waitFor();
    const scroll = page.locator(".table-scroll");
    if (!(await scroll.evaluate((element) => element.scrollWidth > element.clientWidth))) throw new Error("Mobile table does not scroll");
    await page.screenshot({ path: path.join(destination, "users-mobile.png"), fullPage: true });
    if (errors.length) throw new Error(errors.join("\n"));
    console.info("UI verification OK: four roles, user create/edit/delete, partial assignment failure, search/paging, role create/edit/permissions, F5, invalid session, mobile.");
  } finally {
    if (browser) await browser.close();
    await preview.close();
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
