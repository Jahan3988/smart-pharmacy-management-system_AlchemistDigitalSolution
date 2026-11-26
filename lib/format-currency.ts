export function formatCurrency(amount: number, currencyCode: string) {
  try {
    const locale = currencyCode === "PKR" ? "en-PK" : undefined;
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      currencyDisplay: currencyCode === "PKR" ? "code" : "symbol",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch (error) {
    if (error instanceof RangeError) {
      return `${currencyCode} ${new Intl.NumberFormat().format(amount)}`;
    }
    throw error;
  }
}
