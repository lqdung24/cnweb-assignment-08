const mongoose = require("mongoose");
const Permission = require("./Permission");

const roleSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, "Mã vai trò không được để trống."],
      unique: true,
      trim: true,
      match: [/^[a-z][a-z0-9-]{2,49}$/, "Mã vai trò phải dài 3–50 ký tự, bắt đầu bằng chữ thường; chỉ chứa chữ thường, số và dấu gạch nối."],
      immutable: true,
    },
    name: {
      type: String,
      required: [true, "Tên vai trò không được để trống."],
      trim: true,
      minlength: [2, "Tên vai trò phải có ít nhất 2 ký tự."],
      maxlength: [100, "Tên vai trò tối đa 100 ký tự."],
    },
    description: { type: String, default: null },
    isSystem: { type: Boolean, default: false, immutable: true },
    permissions: {
      type: [String],
      default: [],
      validate: {
        async validator(codes) {
          if (codes.length === 0) return true;
          const uniqueCodes = [...new Set(codes)];
          const count = await Permission.countDocuments({ code: { $in: uniqueCodes } });
          return count === uniqueCodes.length;
        },
        message: "Có mã quyền không tồn tại trong danh mục Permission.",
      },
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Role", roleSchema);
