// Public configuration only. Never put database credentials or JWT secrets here.
window.RBAC_CONFIG = {
  apiBase: ["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? "http://localhost:3001/api/v1"
    : "https://b9-rbac-api.onrender.com/api/v1",
};
