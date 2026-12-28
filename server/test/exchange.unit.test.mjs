import test from 'node:test';
import assert from 'node:assert/strict';
import { settleExchange } from '../src/services/exchange-ledger.service.js';

test('equal-value exchange on a fully paid invoice transfers the credit cleanly', () => {
  const result = settleExchange({
    invoiceTotal: 100000,
    invoicePaid: 100000,
    returnValue: 100000,
    exchangeTotal: 100000,
  });
  assert.equal(result.originalPaid, 0);
  assert.equal(result.originalBalance, 0);
  assert.equal(result.creditApplied, 100000);
  assert.equal(result.refundAmount, 0);
  assert.equal(result.exchangePaid, 100000);
  assert.equal(result.exchangeBalance, 0);
  assert.equal(result.difference, 0);
});

test('partial-paid exchange clears the revised original and carries only real cash', () => {
  const result = settleExchange({
    invoiceTotal: 100000,
    invoicePaid: 50000,
    returnValue: 60000,
    exchangeTotal: 70000,
  });
  assert.equal(result.originalPaid, 40000);
  assert.equal(result.originalBalance, 0);
  assert.equal(result.creditApplied, 10000);
  assert.equal(result.refundAmount, 0);
  assert.equal(result.exchangePaid, 10000);
  assert.equal(result.exchangeBalance, 60000);
  assert.equal(result.difference, 10000);
});

test('a cheaper replacement refunds only the genuine excess cash', () => {
  const result = settleExchange({
    invoiceTotal: 100000,
    invoicePaid: 100000,
    returnValue: 40000,
    exchangeTotal: 30000,
  });
  assert.equal(result.originalPaid, 60000);
  assert.equal(result.originalBalance, 0);
  assert.equal(result.creditApplied, 30000);
  assert.equal(result.refundAmount, 10000);
  assert.equal(result.exchangePaid, 30000);
  assert.equal(result.exchangeBalance, 0);
  assert.equal(result.difference, -10000);
});

test('an unpaid original invoice never creates exchange cash', () => {
  const result = settleExchange({
    invoiceTotal: 100000,
    invoicePaid: 0,
    returnValue: 60000,
    exchangeTotal: 70000,
  });
  assert.equal(result.originalPaid, 0);
  assert.equal(result.originalBalance, 40000);
  assert.equal(result.creditApplied, 0);
  assert.equal(result.refundAmount, 0);
  assert.equal(result.exchangePaid, 0);
  assert.equal(result.exchangeBalance, 70000);
});

test('store credit keeps the excess instead of paying cash out', () => {
  const result = settleExchange({
    invoiceTotal: 100000,
    invoicePaid: 100000,
    returnValue: 40000,
    exchangeTotal: 30000,
    cashRefund: false,
  });
  assert.equal(result.creditApplied, 30000);
  assert.equal(result.refundAmount, 0);
  assert.equal(result.originalPaid, 70000);
  assert.equal(result.originalBalance, 0);
  assert.equal(result.exchangePaid, 30000);
  assert.equal(result.exchangeBalance, 0);
});

test('a later exchange uses the already-returned amount', () => {
  const result = settleExchange({
    invoiceTotal: 100000,
    invoicePaid: 40000,
    returnedBefore: 20000,
    returnValue: 10000,
    exchangeTotal: 5000,
  });
  assert.equal(result.returnedAmount, 30000);
  assert.equal(result.originalPaid, 40000);
  assert.equal(result.originalBalance, 30000);
  assert.equal(result.creditApplied, 0);
  assert.equal(result.refundAmount, 0);
  assert.equal(result.exchangeBalance, 5000);
});

test('settlement invariants hold across a grid of values', () => {
  for (const total of [0, 50000, 100000, 250000]) {
    for (const paid of [0, 25000, 50000, 100000, 250000]) {
      for (const returnedBefore of [0, 25000, 100000]) {
        for (const returnValue of [0, 25000, 75000]) {
          for (const exchangeTotal of [0, 30000, 100000]) {
            const result = settleExchange({
              invoiceTotal: total,
              invoicePaid: paid,
              returnedBefore,
              returnValue,
              exchangeTotal,
            });
            assert.ok(result.creditApplied >= 0);
            assert.ok(result.refundAmount >= 0);
            assert.ok(result.creditApplied <= exchangeTotal);
            assert.ok(result.creditApplied + result.refundAmount <= paid);
            assert.equal(
              result.originalPaid + result.creditApplied + result.refundAmount,
              paid,
              'original paid + transferred credit + cash refund must equal cash retained',
            );
            assert.ok(result.originalBalance >= 0);
            assert.ok(result.exchangeBalance >= 0);
          }
        }
      }
    }
  }
});
