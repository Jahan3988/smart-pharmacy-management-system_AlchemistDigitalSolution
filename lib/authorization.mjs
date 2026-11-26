const adminPaths = new Set([
  "/",
  "/categories",
  "/medicines",
  "/inventory",
  "/suppliers",
  "/purchase-orders",
  "/invoice-scanner",
  "/sales",
  "/receipts",
  "/customer-returns",
  "/supplier-returns",
  "/alerts",
  "/reports",
  "/settings",
  "/user-management",
]);

const cashierPaths = new Set([
  "/",
  "/medicines",
  "/inventory",
  "/sales",
  "/receipts",
  "/customer-returns",
  "/settings",
]);

export function canAccessPath(role, path) {
  if (role === "admin") return adminPaths.has(path);
  if (role === "cashier") return cashierPaths.has(path);
  return false;
}

export function getRoleLabel(role) {
  return role === "admin" ? "Admin / Pharmacist" : "Cashier / Sales Counter";
}
