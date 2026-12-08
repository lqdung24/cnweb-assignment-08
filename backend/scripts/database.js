const mongoose = require("mongoose");
const { connectDatabase } = require("../config/database");

async function main() {
  const flags = process.argv.slice(2);
  if (flags.some((flag) => !["--init", "--atlas"].includes(flag))) {
    console.error("Chỉ hỗ trợ --init và --atlas.");
    process.exitCode = 1;
    return;
  }

  try {
    await connectDatabase({ atlas: flags.includes("--atlas") });
    await mongoose.connection.db.admin().ping();
    console.info(`Mongoose kết nối và ping thành công: database ${mongoose.connection.name}.`);

    if (flags.includes("--init")) {
      const models = [
        require("../models/Permission"),
        require("../models/Role"),
        require("../models/User"),
      ];
      for (const model of models) {
        await model.createCollection();
        // Add declared indexes only; never drop existing indexes via syncIndexes.
        await model.createIndexes();
        const indexes = await model.collection.indexes();
        console.info(`Collection ${model.collection.name}: ${indexes.map((index) => index.name).join(", ")}.`);
      }
      console.info("Đã khởi tạo collection và index. Không seed hoặc xóa dữ liệu.");
    }
  } catch (error) {
    // Driver errors may contain credentials or server addresses: do not print them.
    const kind = error instanceof Error ? error.name : "UnknownError";
    console.error(`Không thể kiểm tra/khởi tạo database (${kind}). Kiểm tra cấu hình, quyền database user, unique index và IP Access List.`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main();
