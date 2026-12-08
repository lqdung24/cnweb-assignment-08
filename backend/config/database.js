const path = require("node:path");
const fs = require("node:fs");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

function getDatabaseUri({ atlas = false } = {}) {
  if (atlas) {
    const values = dotenv.parse(fs.readFileSync(path.join(__dirname, "..", "..", ".env")));
    if (!values.db_url || !values.db_user || !values.db_password) {
      if (values.MONGODB_URI) return values.MONGODB_URI;
      throw new Error("Thiếu cấu hình Atlas trong .env ở thư mục gốc.");
    }
    const uri = new URL(values.db_url);
    if (!["mongodb:", "mongodb+srv:"].includes(uri.protocol)) {
      throw new Error("Cấu hình Atlas không phải URI MongoDB.");
    }
    uri.username = encodeURIComponent(values.db_user);
    uri.password = encodeURIComponent(values.db_password);
    uri.pathname = "/it4409_rbac";
    return uri.href;
  }

  dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });
  if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI.");
  return process.env.MONGODB_URI;
}

async function connectDatabase(options = {}) {
  return mongoose.connect(getDatabaseUri(options), {
    serverSelectionTimeoutMS: 10000,
    autoIndex: false,
    autoCreate: false,
    ...(options.atlas ? { dbName: "it4409_rbac" } : {}),
  });
}

module.exports = { getDatabaseUri, connectDatabase };
