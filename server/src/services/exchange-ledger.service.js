/**
 * Exchange settlement against an original invoice.
 *
 * The returned value first clears the revised original invoice. Any cash the
 * client has already paid beyond that revised value becomes an exchange credit:
 * it is applied to the replacement invoice, and only a genuine excess is
 * refunded. No cash is invented when the original invoice was unpaid.
 */
export function settleExchange({
  invoiceTotal,
  invoicePaid,
  returnedBefore = 0,
  returnValue,
  exchangeTotal,
  cashRefund = true,
}) {
  const total = Math.max(0, Math.round(Number(invoiceTotal) || 0));
  const paidBefore = Math.max(0, Math.round(Number(invoicePaid) || 0));
  const priorReturned = Math.max(0, Math.round(Number(returnedBefore) || 0));
  const returnedValue = Math.max(0, Math.round(Number(returnValue) || 0));
  const replacement = Math.max(0, Math.round(Number(exchangeTotal) || 0));

  const returnedAmount = priorReturned + returnedValue;
  const revisedOriginal = Math.max(0, total - returnedAmount);
  const overpaid = Math.max(0, paidBefore - revisedOriginal);
  const creditApplied = Math.min(overpaid, replacement);
  const refundAmount = cashRefund ? Math.max(0, overpaid - creditApplied) : 0;

  const originalPaid = Math.max(0, paidBefore - creditApplied - refundAmount);
  const originalBalance = Math.max(0, total - returnedAmount - originalPaid);
  const originalPaymentStatus = originalBalance <= 0 ? 'paid' : originalPaid > 0 ? 'partial' : 'unpaid';

  const exchangePaid = creditApplied;
  const exchangeBalance = Math.max(0, replacement - exchangePaid);
  const exchangePaymentStatus = exchangeBalance <= 0 ? 'paid' : exchangePaid > 0 ? 'partial' : 'unpaid';

  return {
    returnedAmount,
    originalPaid,
    originalBalance,
    originalPaymentStatus,
    creditApplied,
    refundAmount,
    exchangePaid,
    exchangeBalance,
    exchangePaymentStatus,
    difference: replacement - returnedValue,
  };
}
