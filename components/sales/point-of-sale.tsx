"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  Barcode,
  Check,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import {
  completeSaleAction,
  searchPosMedicinesAction,
  type PosProduct,
  type SaleReceipt,
} from "@/app/sales/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format-currency";

type Option = { id: string; name: string };
type CartLine = { product: PosProduct; quantity: number };
type SaleSubmission = Parameters<typeof completeSaleAction>[0];
type PaymentMethod = "cash" | "card" | "bank_transfer" | "mobile" | "other";

const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "mobile", label: "Mobile payment" },
  { value: "other", label: "Other" },
];

const saleErrorMessages: Record<string, string> = {
  "invalid-sale": "Review the cart and payment details, then try again.",
  "insufficient-stock":
    "Some items no longer have enough unexpired stock. The sale was not charged; refresh the list and update the cart.",
  "medicine-unavailable":
    "A medicine in this cart is no longer available. Remove it and try again.",
  "location-unavailable":
    "This location is no longer active. Choose another location and try again.",
};

function moneyRound(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function availableQuantity(product: PosProduct) {
  return product.batches.reduce(
    (total, batch) => total + batch.available_quantity,
    0,
  );
}

function estimateLine(product: PosProduct, quantity: number, discountRate: number) {
  let remaining = quantity;
  let subtotal = 0;
  let discountAmount = 0;
  let taxAmount = 0;

  for (const batch of product.batches) {
    if (remaining <= 0) break;
    const batchQuantity = Math.min(remaining, batch.available_quantity);
    const batchSubtotal = moneyRound(batchQuantity * batch.selling_price);
    const batchDiscount = moneyRound(batchSubtotal * discountRate / 100);
    subtotal += batchSubtotal;
    discountAmount += batchDiscount;
    taxAmount += moneyRound(
      (batchSubtotal - batchDiscount) * product.tax_rate / 100,
    );
    remaining -= batchQuantity;
  }

  const net = moneyRound(subtotal - discountAmount);
  return {
    subtotal: moneyRound(subtotal),
    discountAmount: moneyRound(discountAmount),
    taxAmount: moneyRound(taxAmount),
    total: moneyRound(net + taxAmount),
  };
}

function formatReceiptDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

function paymentLabel(value: string) {
  return value.replaceAll("_", " ");
}

export function PointOfSale({
  categories,
  currencyCode,
  locations,
}: {
  categories: Option[];
  currencyCode: string;
  locations: Option[];
}) {
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [pageCount, setPageCount] = useState(1);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState("");
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [discountRate, setDiscountRate] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [checkingOut, setCheckingOut] = useState(false);
  const [pendingSubmission, setPendingSubmission] =
    useState<SaleSubmission | null>(null);
  const [saleError, setSaleError] = useState("");
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);
  const [receiptSize, setReceiptSize] = useState<"thermal" | "a4">("thermal");
  const requestNumber = useRef(0);

  useEffect(() => {
    const currentRequest = ++requestNumber.current;
    if (!locationId) {
      return () => {
        if (requestNumber.current === currentRequest) requestNumber.current += 1;
      };
    }
    const timeout = window.setTimeout(async () => {
      setLoadingProducts(true);
      setProductsError("");
      try {
        const result = await searchPosMedicinesAction({
          search,
          categoryId,
          locationId,
          page,
        });
        if (requestNumber.current !== currentRequest) return;
        setProducts(result.products);
        setPageCount(result.pageCount);
      } catch (error) {
        if (requestNumber.current !== currentRequest) return;
        setProductsError(
          error instanceof Error
            ? error.message
            : "Unable to search the medicine catalog.",
        );
      } finally {
        if (requestNumber.current === currentRequest) setLoadingProducts(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timeout);
      if (requestNumber.current === currentRequest) requestNumber.current += 1;
    };
  }, [categoryId, locationId, page, search]);

  const cartLines = useMemo(() => Object.values(cart), [cart]);
  const totals = useMemo(
    () =>
      cartLines.reduce(
        (sum, line) => {
          const estimate = estimateLine(
            line.product,
            line.quantity,
            discountRate,
          );
          return {
            subtotal: sum.subtotal + estimate.subtotal,
            discount: sum.discount + estimate.discountAmount,
            tax: sum.tax + estimate.taxAmount,
            total: sum.total + estimate.total,
          };
        },
        { subtotal: 0, discount: 0, tax: 0, total: 0 },
      ),
    [cartLines, discountRate],
  );

  function addToCart(product: PosProduct) {
    setSaleError("");
    const quantity = (cart[product.id]?.quantity ?? 0) + 1;
    if (quantity > availableQuantity(product)) {
      setSaleError(`Only ${availableQuantity(product)} unexpired unit(s) are available.`);
      return;
    }
    setCart((current) => ({ ...current, [product.id]: { product, quantity } }));
  }

  function changeQuantity(productId: string, quantity: number) {
    setCart((current) => {
      const line = current[productId];
      if (!line) return current;
      if (quantity <= 0) {
        const next = { ...current };
        delete next[productId];
        return next;
      }
      const clampedQuantity = Math.min(
        Math.floor(quantity),
        availableQuantity(line.product),
      );
      return {
        ...current,
        [productId]: { ...line, quantity: Math.max(1, clampedQuantity) },
      };
    });
  }

  async function completeSale() {
    if (!cartLines.length || !locationId || checkingOut) return;
    setCheckingOut(true);
    setSaleError("");
    const submission = pendingSubmission ?? {
      locationId,
      paymentMethod,
      discountRate,
      idempotencyKey: crypto.randomUUID(),
      items: cartLines.map(({ product, quantity }) => ({
        medicineId: product.id,
        quantity,
      })),
    };
    if (!pendingSubmission) setPendingSubmission(submission);

    try {
      const result = await completeSaleAction(submission);
      if (!result.success) {
        setSaleError(saleErrorMessages[result.error] ?? "Unable to complete this sale.");
        setPendingSubmission(null);
        return;
      }
      setReceipt(result.receipt);
      setCart({});
      setDiscountRate(0);
      setPendingSubmission(null);
    } catch (error) {
      setSaleError(
        `Sale status could not be confirmed. Retry safely without changing the cart.${
          error instanceof Error ? ` ${error.message}` : ""
        }`,
      );
    } finally {
      setCheckingOut(false);
    }
  }

  function changeLocation(nextLocationId: string) {
    if (pendingSubmission) return;
    setLocationId(nextLocationId);
    setCart({});
    setSaleError("");
    setPage(1);
  }

  const latestExpiry = (product: PosProduct) =>
    product.batches[0]?.expiry_date ?? "";

  return (
    <>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
            Point of sale
          </h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Search eligible stock and complete a batch-tracked sale.
          </p>
        </div>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-[#68766e] sm:min-w-56">
          Stock location
          <select
            className="h-10 rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#33443a] outline-none focus:border-[#07875d]"
            disabled={Boolean(pendingSubmission)}
            value={locationId}
            onChange={(event) => changeLocation(event.target.value)}
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!locations.length ? (
        <Card>
          <CardContent className="flex min-h-56 flex-col items-center justify-center text-center">
            <AlertCircle className="size-8 text-amber-600" />
            <p className="mt-3 text-sm font-semibold text-[#35463c]">
              No active stock locations
            </p>
            <p className="mt-1 text-xs text-[#849189]">
              Ask a pharmacy administrator to configure a location before making a sale.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.8fr)]">
          <Card>
            <CardHeader>
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div>
                  <CardTitle>Find medicine</CardTitle>
                  <p className="mt-1 text-xs text-[#8b9790]">
                    Search by medicine, generic formula, brand, or barcode.
                  </p>
                </div>
                <label className="relative block lg:w-[360px]">
                  <span className="sr-only">Search medicine or barcode</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#97a39b]" />
                  <input
                    autoComplete="off"
                    className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-9 text-sm outline-none focus:border-[#07875d]"
                    maxLength={100}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                    placeholder="Name, generic formula, barcode..."
                    value={search}
                  />
                  {search ? (
                    <button
                      aria-label="Clear medicine search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#93a097] hover:bg-[#f1f5f2]"
                      onClick={() => setSearch("")}
                      type="button"
                    >
                      <X className="size-4" />
                    </button>
                  ) : (
                    <Barcode className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#a2ada6]" />
                  )}
                </label>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <label className="text-xs text-[#77847c]">
                  <span className="sr-only">Filter by category</span>
                  <select
                    className="h-9 min-w-40 rounded-lg border border-[#e1e8e4] bg-white px-3 text-xs outline-none focus:border-[#07875d]"
                    onChange={(event) => {
                      setCategoryId(event.target.value);
                      setPage(1);
                    }}
                    value={categoryId}
                  >
                    <option value="">All categories</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="text-[11px] text-[#8b9790]">
                  FEFO eligible stock only
                </span>
              </div>
            </CardHeader>
            <CardContent>
              {productsError && (
                <div
                  className="mb-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2.5 text-xs text-red-800"
                  role="alert"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  {productsError}
                </div>
              )}
              {loadingProducts ? (
                <div className="flex min-h-64 items-center justify-center text-sm text-[#849189]">
                  Searching eligible stock...
                </div>
              ) : products.length ? (
                <div className="divide-y divide-[#edf1ee]">
                  {products.map((product) => {
                    const quantity = availableQuantity(product);
                    return (
                      <article
                        className="flex flex-col justify-between gap-3 py-4 first:pt-1 sm:flex-row sm:items-center"
                        key={product.id}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-[#33443a]">
                              {product.name}
                            </h3>
                            <span className="rounded-full bg-[#f0f6f2] px-2 py-0.5 text-[10px] font-medium text-[#61766a]">
                              {product.category_name}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#77847c]">
                            {[product.generic_name, product.strength, product.dosage_form]
                              .filter(Boolean)
                              .join(" · ") || "No generic or strength details"}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#9aa59f]">
                            {product.barcode && (
                              <span className="font-mono">Barcode: {product.barcode}</span>
                            )}
                            <span>Next expiry {latestExpiry(product)}</span>
                            <span>{quantity} {product.unit}(s) available</span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                          <div className="text-right">
                            <p className="text-sm font-semibold text-[#273b30]">
                              {formatCurrency(
                                product.batches[0]?.selling_price ?? 0,
                                currencyCode,
                              )}
                            </p>
                            <p className="text-[10px] text-[#95a098]">per {product.unit}</p>
                          </div>
                          <Button
                            className="h-9 rounded-lg px-3"
                            disabled={Boolean(pendingSubmission)}
                            onClick={() => addToCart(product)}
                            type="button"
                            variant="outline"
                          >
                            <Plus className="size-4 text-[#07875d]" />
                            Add
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex min-h-64 flex-col items-center justify-center text-center">
                  <Search className="size-7 text-[#b1bdb5]" />
                  <p className="mt-3 text-sm font-medium text-[#536159]">
                    No eligible stock found
                  </p>
                  <p className="mt-1 text-xs text-[#8b9790]">
                    Try another search or category. Expired and out-of-stock batches are excluded.
                  </p>
                </div>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-[#edf1ee] pt-3">
                <span className="text-[11px] text-[#8b9790]">
                  Page {page} of {pageCount}
                </span>
                <div className="flex gap-2">
                  <Button
                    aria-label="Previous results page"
                    className="size-8"
                    disabled={page <= 1 || loadingProducts}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    size="icon"
                    type="button"
                    variant="outline"
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button
                    aria-label="Next results page"
                    className="size-8"
                    disabled={page >= pageCount || loadingProducts}
                    onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                    size="icon"
                    type="button"
                    variant="outline"
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="xl:sticky xl:top-24">
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Current sale</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">
                  {cartLines.reduce((sum, line) => sum + line.quantity, 0)} unit(s)
                  {" · "}
                  {cartLines.length} medicine(s)
                </p>
              </div>
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#eaf6ef] text-[#07875d]">
                <ShoppingCart className="size-[17px]" />
              </span>
            </CardHeader>
            <CardContent>
              {saleError && (
                <div
                  className="mb-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2.5 text-xs leading-5 text-red-800"
                  role="alert"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  {saleErrorMessages[saleError] ?? saleError}
                </div>
              )}
              {cartLines.length ? (
                <div className="max-h-[390px] divide-y divide-[#edf1ee] overflow-y-auto pr-1">
                  {cartLines.map(({ product, quantity }) => {
                    const estimate = estimateLine(product, quantity, discountRate);
                    const max = availableQuantity(product);
                    return (
                      <div className="py-3 first:pt-1" key={product.id}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#34443a]">
                              {product.name}
                            </p>
                            <p className="mt-1 text-[10px] text-[#8b9790]">
                              {product.generic_name || product.strength || "Medicine"}
                            </p>
                          </div>
                          <button
                            aria-label={`Remove ${product.name} from sale`}
                            className="rounded-lg p-1.5 text-[#99a39d] hover:bg-red-50 hover:text-red-600"
                            disabled={Boolean(pendingSubmission)}
                            onClick={() =>
                              setCart((current) => {
                                const next = { ...current };
                                delete next[product.id];
                                return next;
                              })
                            }
                            type="button"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                        <div className="mt-2 flex items-center justify-between">
                          <div className="inline-flex items-center gap-1 rounded-lg border border-[#e5ebe7] p-0.5">
                            <button
                              aria-label={`Decrease ${product.name} quantity`}
                              className="rounded-md p-1 text-[#637168] hover:bg-[#f1f5f2]"
                              disabled={Boolean(pendingSubmission)}
                              onClick={() => changeQuantity(product.id, quantity - 1)}
                              type="button"
                            >
                              <Minus className="size-3.5" />
                            </button>
                            <input
                              aria-label={`${product.name} quantity`}
                              className="w-10 bg-transparent text-center text-xs font-semibold text-[#34443a] outline-none"
                              disabled={Boolean(pendingSubmission)}
                              max={max}
                              min={1}
                              onChange={(event) => {
                                const value = Number(event.target.value);
                                if (Number.isFinite(value) && value > 0) {
                                  changeQuantity(product.id, value);
                                }
                              }}
                              type="number"
                              value={quantity}
                            />
                            <button
                              aria-label={`Increase ${product.name} quantity`}
                              className="rounded-md p-1 text-[#637168] hover:bg-[#f1f5f2]"
                              disabled={quantity >= max || Boolean(pendingSubmission)}
                              onClick={() => changeQuantity(product.id, quantity + 1)}
                              type="button"
                            >
                              <Plus className="size-3.5" />
                            </button>
                          </div>
                          <span className="text-xs font-semibold text-[#34443a]">
                            {formatCurrency(estimate.total, currencyCode)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex min-h-32 flex-col items-center justify-center rounded-xl border border-dashed border-[#dfe7e2] text-center">
                  <ShoppingCart className="size-6 text-[#a8b4ac]" />
                  <p className="mt-2 text-xs font-medium text-[#627168]">Your cart is empty</p>
                  <p className="mt-1 text-[10px] text-[#95a098]">
                    Add a medicine to start a sale.
                  </p>
                </div>
              )}

              <div className="mt-4 border-t border-[#edf1ee] pt-4">
                <label className="flex items-center justify-between gap-4 text-xs font-medium text-[#58675e]">
                  Discount
                  <span className="flex items-center gap-2">
                    <input
                      className="h-9 w-20 rounded-lg border border-[#dfe7e2] px-2 text-right text-sm outline-none focus:border-[#07875d]"
                      disabled={Boolean(pendingSubmission)}
                      max="100"
                      min="0"
                      onChange={(event) =>
                        setDiscountRate(
                          Math.min(100, Math.max(0, Number(event.target.value) || 0)),
                        )
                      }
                      step="0.01"
                      type="number"
                      value={discountRate}
                    />
                    <span>%</span>
                  </span>
                </label>
                <label className="mt-3 flex flex-col gap-1.5 text-xs font-medium text-[#58675e]">
                  Payment method
                  <select
                    className="h-10 rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm outline-none focus:border-[#07875d]"
                    disabled={Boolean(pendingSubmission)}
                    onChange={(event) =>
                      setPaymentMethod(event.target.value as PaymentMethod)
                    }
                    value={paymentMethod}
                  >
                    {paymentMethods.map((method) => (
                      <option key={method.value} value={method.value}>
                        {method.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <dl className="mt-4 space-y-2 border-t border-[#edf1ee] pt-4 text-xs">
                <div className="flex justify-between text-[#758179]">
                  <dt>Subtotal</dt>
                  <dd>{formatCurrency(totals.subtotal, currencyCode)}</dd>
                </div>
                <div className="flex justify-between text-[#758179]">
                  <dt>Discount</dt>
                  <dd className="text-[#07875d]">
                    −{formatCurrency(totals.discount, currencyCode)}
                  </dd>
                </div>
                <div className="flex justify-between text-[#758179]">
                  <dt>Tax</dt>
                  <dd>{formatCurrency(totals.tax, currencyCode)}</dd>
                </div>
                <div className="flex justify-between border-t border-[#edf1ee] pt-3 text-sm font-semibold text-[#293b30]">
                  <dt>Net total</dt>
                  <dd>{formatCurrency(totals.total, currencyCode)}</dd>
                </div>
              </dl>

              <Button
                className="mt-4 h-11 w-full rounded-xl"
                disabled={!cartLines.length || checkingOut}
                onClick={completeSale}
                type="button"
              >
                {checkingOut ? (
                  "Completing sale..."
                ) : pendingSubmission ? (
                  "Retry sale safely"
                ) : (
                  <>
                    <Check className="size-4" />
                    Complete sale
                  </>
                )}
              </Button>
              <p className="mt-2 text-center text-[10px] leading-4 text-[#98a39c]">
                Stock is revalidated and deducted atomically when the sale is submitted.
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {receipt && (
        <div
          aria-labelledby="receipt-title"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-[#10231b]/55 p-3 sm:p-6"
          role="dialog"
        >
          <div className="my-auto w-full max-w-[820px] rounded-2xl bg-white shadow-2xl">
            <div className="receipt-controls flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] p-4 sm:p-5">
              <div>
                <h2 className="text-sm font-semibold text-[#26392e]" id="receipt-title">
                  Sale completed
                </h2>
                <p className="mt-1 text-xs text-[#7b8981]">
                  Invoice {receipt.invoiceNumber}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="h-9"
                  onClick={() => setReceiptSize("thermal")}
                  type="button"
                  variant={receiptSize === "thermal" ? "default" : "outline"}
                >
                  Thermal
                </Button>
                <Button
                  className="h-9"
                  onClick={() => setReceiptSize("a4")}
                  type="button"
                  variant={receiptSize === "a4" ? "default" : "outline"}
                >
                  A4
                </Button>
                <Button
                  className="h-9"
                  onClick={() => window.print()}
                  type="button"
                  variant="outline"
                >
                  <Printer className="size-4" />
                  Print
                </Button>
                <Button
                  aria-label="Close receipt"
                  className="size-9"
                  onClick={() => setReceipt(null)}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <X className="size-4" />
                </Button>
              </div>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-[#f5f7f6] p-4 sm:p-6">
              <div className={`receipt-print-root receipt-${receiptSize}`}>
                <div className="text-center">
                  <h3 className="text-xl font-bold tracking-tight text-black">
                    {receipt.pharmacyName}
                  </h3>
                  <p className="mt-1 text-sm font-semibold text-black">SALES INVOICE</p>
                  <p className="mt-3 text-xs text-black">
                    <strong>Invoice:</strong> {receipt.invoiceNumber}
                  </p>
                  <p className="mt-1 text-xs text-black">{receipt.locationName}</p>
                  {receipt.locationAddress && (
                    <p className="mt-1 text-xs text-black">
                      {receipt.locationAddress}
                    </p>
                  )}
                  {receipt.locationPhone && (
                    <p className="mt-1 text-xs text-black">{receipt.locationPhone}</p>
                  )}
                  <p className="mt-1 text-xs text-black">
                    <strong>Date:</strong>{" "}
                    {formatReceiptDate(receipt.createdAt, receipt.timeZone)}
                  </p>
                  <p className="mt-1 text-xs text-black">
                    <strong>Cashier:</strong> {receipt.cashierName}
                  </p>
                  <p className="mt-1 text-xs capitalize text-black">
                    <strong>Payment:</strong> {paymentLabel(receipt.paymentMethod)}
                  </p>
                </div>
                <div className="my-4 border-t border-dashed border-black" />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-[11px] text-black">
                    <thead>
                      <tr className="border-b border-black text-[10px] uppercase">
                        <th className="py-2 pr-2">Medicine / batch</th>
                        <th className="px-2 py-2 text-right">Qty</th>
                        <th className="px-2 py-2 text-right">Price</th>
                        <th className="px-2 py-2 text-right">Discount</th>
                        <th className="px-2 py-2 text-right">Tax</th>
                        <th className="py-2 pl-2 text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receipt.items.map((item, index) => (
                        <tr className="border-b border-dotted border-[#aeb7b1]" key={`${item.batchNumber}-${index}`}>
                          <td className="py-2 pr-2">
                            <span className="block font-semibold">{item.medicineName}</span>
                            <span className="mt-0.5 block text-[10px]">
                              Batch {item.batchNumber}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-right">{item.quantity}</td>
                          <td className="px-2 py-2 text-right">
                            {formatCurrency(item.unitPrice, receipt.currencyCode)}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {formatCurrency(item.discountAmount, receipt.currencyCode)}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {formatCurrency(item.taxAmount, receipt.currencyCode)}
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold">
                            {formatCurrency(item.lineTotal, receipt.currencyCode)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <dl className="ml-auto mt-4 w-full max-w-[260px] space-y-2 text-xs text-black">
                  <div className="flex justify-between">
                    <dt>Subtotal</dt>
                    <dd>{formatCurrency(receipt.subtotal, receipt.currencyCode)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Discount ({receipt.discountRate}%)</dt>
                    <dd>−{formatCurrency(receipt.discountAmount, receipt.currencyCode)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Tax</dt>
                    <dd>{formatCurrency(receipt.taxAmount, receipt.currencyCode)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-black pt-2 text-sm font-bold">
                    <dt>Net total</dt>
                    <dd>{formatCurrency(receipt.totalAmount, receipt.currencyCode)}</dd>
                  </div>
                </dl>
                <p className="mt-6 text-center text-[10px] text-black">
                  Thank you for your purchase.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
