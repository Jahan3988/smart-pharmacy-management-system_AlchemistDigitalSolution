import assert from "node:assert/strict";
import test from "node:test";
import { canAccessPath } from "../lib/authorization.mjs";

test("cashiers can access sales, stock lookup, receipts, customer returns, and settings", () => {
  for (const path of [
    "/",
    "/medicines",
    "/inventory",
    "/sales",
    "/receipts",
    "/customer-returns",
    "/settings",
  ]) {
    assert.equal(canAccessPath("cashier", path), true, `${path} should be allowed`);
  }

  for (const path of [
    "/categories",
    "/suppliers",
    "/purchase-orders",
    "/invoice-scanner",
    "/supplier-returns",
    "/alerts",
    "/reports",
    "/user-management",
    "/purchase-orders/123",
  ]) {
    assert.equal(canAccessPath("cashier", path), false, `${path} should be denied`);
  }
});

test("admins can access every pharmacy module", () => {
  for (const path of [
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
  ]) {
    assert.equal(canAccessPath("admin", path), true, `${path} should be allowed`);
  }
});

test("unknown roles and unknown routes fail closed", () => {
  assert.equal(canAccessPath("manager", "/reports"), false);
  assert.equal(canAccessPath("cashier", "/reports/monthly"), false);
  assert.equal(canAccessPath("admin", "/internal"), false);
});
