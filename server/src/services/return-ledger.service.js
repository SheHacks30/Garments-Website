/**
 * Return / credit-note settlement against an invoice.
 *
 * `paid` on an invoice is the net cash retained against it: customer receipts
 * less refunds already paid back. A return may never refund more cash than is
 * still retained, and an unpaid invoice can never produce a cash refund.
 * The returned value first clears any outstanding balance; only cash that was
 * actually collected can leave the till.
 */
export function settleReturn(invoice, returnValue, refundMethod = 'cash') {
  const returnTotal = Math.max(0, Math.round(Number(returnValue) || 0));
  const total = Math.max(0, Math.round(Number(invoice.total) || 0));
  const returnedBefore = Math.max(0, Math.round(Number(invoice.returnedAmount) || 0));
  const paidBefore = Math.max(0, Math.round(Number(invoice.paid) || 0));

  const refundAmount = refundMethod === 'store_credit' ? 0 : Math.min(returnTotal, paidBefore);
  const returnedAmount = returnedBefore + returnTotal;
  const paid = paidBefore - refundAmount;
  const balance = Math.max(0, total - returnedAmount - paid);
  const paymentStatus = balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

  return { refundAmount, returnedAmount, paid, balance, paymentStatus };
}
