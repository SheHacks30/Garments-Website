import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateInvoice, taxContext } from '../src/services/pricing.service.js';
import { settleReturn } from '../src/services/return-ledger.service.js';

const settings = {
  address: { state: 'Maharashtra', stateCode: '27' },
  tax: { pricesIncludeTax: true, roundOffInvoice: false },
};

const customer = (overrides = {}) => ({
  gstin: '',
  address: { state: 'Gujarat', stateCode: '24' },
  ...overrides,
});

const line = (unitPrice = 100000, quantity = 1) => ({
  unitPrice,
  quantity,
  taxRate: 5,
});

test('B2C inter-state supply uses the delivery address and IGST', () => {
  const context = taxContext(settings, customer());
  assert.equal(context.taxMode, 'inter');
  assert.equal(context.buyerStateCode, '24');
  assert.equal(context.sellerStateCode, '27');
  assert.equal(context.placeOfSupply, 'Gujarat');

  const invoice = calculateInvoice({ items: [line()], settings, customer: customer() });
  assert.equal(invoice.taxMode, 'inter');
  assert.equal(invoice.igst, 4762);
  assert.equal(invoice.cgst, 0);
  assert.equal(invoice.sgst, 0);
});

test('B2C intra-state supply uses CGST and SGST', () => {
  const context = taxContext(settings, customer({ address: { state: 'Maharashtra', stateCode: '27' } }));
  assert.equal(context.taxMode, 'intra');
  assert.equal(context.buyerStateCode, '27');

  const invoice = calculateInvoice({
    items: [line()],
    settings,
    customer: customer({ address: { state: 'Maharashtra', stateCode: '27' } }),
  });
  assert.equal(invoice.igst, 0);
  assert.equal(invoice.cgst, 2381);
  assert.equal(invoice.sgst, 2381);
});

test('B2B supply follows the GSTIN state even when the address differs', () => {
  const b2b = customer({ gstin: '24ABCDE1234F1Z5', address: { state: 'Maharashtra', stateCode: '27' } });
  const context = taxContext(settings, b2b);
  assert.equal(context.taxMode, 'inter');
  assert.equal(context.buyerStateCode, '24');
  assert.equal(context.placeOfSupply, '24');
});

test('B2B supply with the seller GSTIN state remains intra-state', () => {
  const b2b = customer({ gstin: '27ABCDE1234F1Z5', address: { state: 'Gujarat', stateCode: '24' } });
  const context = taxContext(settings, b2b);
  assert.equal(context.taxMode, 'intra');
  assert.equal(context.buyerStateCode, '27');
  assert.equal(context.placeOfSupply, '27');
});

test('missing or invalid state codes fall back safely to intra-state', () => {
  const context = taxContext(settings, customer({ address: { state: 'Gujarat', stateCode: 'XY' } }));
  assert.equal(context.taxMode, 'intra');
  assert.equal(context.buyerStateCode, '');

  const walkIn = taxContext(settings, null);
  assert.equal(walkIn.taxMode, 'intra');
  assert.equal(walkIn.placeOfSupply, 'Maharashtra');
});

test('partial-paid full return refunds only the cash still retained and clears the balance', () => {
  const settlement = settleReturn({ total: 565000, paid: 282500, returnedAmount: 0 }, 565000, 'cash');
  assert.equal(settlement.refundAmount, 282500);
  assert.equal(settlement.paid, 0);
  assert.equal(settlement.returnedAmount, 565000);
  assert.equal(settlement.balance, 0);
  assert.equal(settlement.paymentStatus, 'paid');
});

test('unpaid invoice never produces a cash refund but clears the receivable', () => {
  const settlement = settleReturn({ total: 565000, paid: 0, returnedAmount: 0 }, 565000, 'cash');
  assert.equal(settlement.refundAmount, 0);
  assert.equal(settlement.paid, 0);
  assert.equal(settlement.balance, 0);
  assert.equal(settlement.paymentStatus, 'paid');
});

test('cash refund on a partial return reduces net cash but leaves the remaining balance', () => {
  const settlement = settleReturn({ total: 565000, paid: 282500, returnedAmount: 0 }, 100000, 'cash');
  assert.equal(settlement.refundAmount, 100000);
  assert.equal(settlement.paid, 182500);
  assert.equal(settlement.balance, 282500);
  assert.equal(settlement.paymentStatus, 'partial');
});

test('store credit does not refund cash and offsets the invoice balance', () => {
  const settlement = settleReturn({ total: 565000, paid: 282500, returnedAmount: 0 }, 100000, 'store_credit');
  assert.equal(settlement.refundAmount, 0);
  assert.equal(settlement.paid, 282500);
  assert.equal(settlement.balance, 182500);
  assert.equal(settlement.paymentStatus, 'partial');
});

test('sequential returns can never refund more than the original cash collected', () => {
  const first = settleReturn({ total: 565000, paid: 282500, returnedAmount: 0 }, 200000, 'cash');
  assert.equal(first.refundAmount, 200000);
  assert.equal(first.paid, 82500);

  const second = settleReturn(
    { total: 565000, paid: first.paid, returnedAmount: first.returnedAmount },
    365000,
    'cash',
  );
  assert.equal(second.refundAmount, 82500);
  assert.equal(second.paid, 0);
  assert.equal(second.balance, 0);
  assert.equal(second.refundAmount + first.refundAmount, 282500);
});

test('fully paid partial return refunds the returned value and keeps the invoice settled', () => {
  const settlement = settleReturn({ total: 565000, paid: 565000, returnedAmount: 0 }, 100000, 'cash');
  assert.equal(settlement.refundAmount, 100000);
  assert.equal(settlement.paid, 465000);
  assert.equal(settlement.balance, 0);
  assert.equal(settlement.paymentStatus, 'paid');
});
