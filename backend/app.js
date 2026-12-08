const express = require("express");
const cors = require("cors");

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

  // Infrastructure only; exercise endpoints will be mounted under /api/v1.
  app.get("/health", async (req, res) => {
    if (checkDatabase) await checkDatabase();
    res.json({ status: "ok", ...(checkDatabase ? { database: "connected" } : {}) });
  });
  app.use((req, res) => res.status(404).json({
    error: { code: "ENDPOINT_NOT_FOUND", message: "Endpoint không tồn tại." },
  }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const isMalformed = error.type === "entity.parse.failed";
    const isTooLarge = error.type === "entity.too.large";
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
