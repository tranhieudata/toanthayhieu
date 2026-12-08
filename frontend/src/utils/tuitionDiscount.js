export function parseDiscountValue(discountType, input) {
  if (typeof input === 'number') {
    const valid = input >= 0 && (discountType === 'percent' ? input <= 100 : Number.isSafeInteger(input));
    return valid ? input : null;
  }
  const value = String(input).trim();
  if (!value) return 0;

  if (discountType === 'percent') {
    if (!/^\d+(?:[.,]\d+)?\s*%?$/.test(value)) return null;
    const percent = Number(value.replace(',', '.').replace('%', '').trim());
    return percent <= 100 ? percent : null;
  }

  const amount = value.replace(/\s*[₫đ]$/i, '');
  if (!/^(?:\d+|\d{1,3}([.,\s])\d{3}(?:\1\d{3})*)$/.test(amount)) return null;
  const dong = Number(amount.replace(/[.,\s]/g, ''));
  return Number.isSafeInteger(dong) ? dong : null;
}
