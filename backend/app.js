const express = require("express");
const cors = require("cors");
const { fail, detail, HttpError } = require("./utils/http");

function createApp(allowedOrigins = [], checkDatabase = null) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type"],
    exposedHeaders: ["Location"],
  }));
  app.use(express.json({ limit: "100kb" }));

  // TODO(HTTP-01) [ĐÃ LÀM]: mount các router sau khi hoàn thiện kiểm tra auth/validation/RBAC.
  app.use("/api/v1", require("./routes/auth"));
  app.use("/api/v1/users", require("./routes/users"));
  app.use("/api/v1/roles", require("./routes/roles"));
  app.use("/api/v1/permissions", require("./routes/permissions"));
  app.get("/health", async (req, res) => {
    if (checkDatabase) await checkDatabase();
    res.json({ status: "ok", ...(checkDatabase ? { database: "connected" } : {}) });
  });
  app.use((req, res) => res.status(404).json({
    error: { code: "ENDPOINT_NOT_FOUND", message: "Endpoint không tồn tại." },
  }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return fail(res, error.status, error.code, error.message, error.details);
    const isMalformed = error.type === "entity.parse.failed";
    const isTooLarge = error.type === "entity.too.large";
    if (error.name === "ValidationError") {
      const details = Object.values(error.errors).map((fieldError) => detail(
        fieldError.path,
        fieldError.kind === "required" ? "REQUIRED" : "INVALID_VALUE",
        fieldError.message,
      ));
      return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
    }
    if (error.code === 11000) {
      // TODO(HTTP-02) [ĐÃ LÀM]: phân biệt EMAIL_ALREADY_EXISTS / ROLE_CODE_EXISTS qua keyPattern.
      if (error.keyPattern?.email) return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
      if (error.keyPattern?.code) return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
      return fail(res, 409, "CONFLICT", "Dữ liệu bị trùng.");
    }
    const status = isMalformed || isTooLarge ? 400 : 500;
    return res.status(status).json({
      error: {
        code: isMalformed ? "MALFORMED_JSON" : isTooLarge ? "VALIDATION_ERROR" : "INTERNAL_ERROR",
        message: isMalformed ? "Body không phải JSON hợp lệ."
          : isTooLarge ? "Body vượt quá giới hạn 100kb."
            : "Đã có lỗi phía server. Vui lòng thử lại sau.",
      },
    });
  });
  return app;
}

module.exports = { createApp };
