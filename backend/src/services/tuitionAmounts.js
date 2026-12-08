function calculateTuition(record, adjustment) {
  const effectiveSessions = Math.max(0, record.totalSessions - (record.holidaySessions || 0));
  const sessions = Math.max(0, effectiveSessions - (adjustment.absentSessions || 0) + (adjustment.extraSessions || 0));
  const value = adjustment.discountValue || 0;
  const discount = adjustment.discountType === 'percent'
    ? Math.round(record.feePerSession * value / 100)
    : value;
  const fullDiscount = adjustment.discountType === 'percent' && value === 100;
  const netFeePerSession = fullDiscount ? 0 : Math.max(0, record.feePerSession - discount);

  return { sessions, netFeePerSession, amount: sessions * netFeePerSession };
}

const invalidDiscountMessage = 'Mức giảm mỗi buổi phải từ 0 đến 100% hoặc là số nguyên không âm tính bằng đồng.';

function isValidTuitionDiscount(discount) {
  const { discountType, discountValue } = discount || {};
  if (!Number.isFinite(discountValue) || discountValue < 0) return false;
  return (
    (discountType === 'percent' && discountValue <= 100)
    || (discountType === 'fixed' && Number.isSafeInteger(discountValue))
  );
}

module.exports = { calculateTuition, isValidTuitionDiscount, invalidDiscountMessage };

