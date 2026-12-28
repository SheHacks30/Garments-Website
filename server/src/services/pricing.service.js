import { roundPaiseToRupee, sumBy } from '../utils/money.js';
import { conflict } from '../utils/app-error.js';

const STATE_CODE = /^\d{2}$/;

export function normalizeStateCode(value) {
  const code = String(value ?? '').trim();
  return STATE_CODE.test(code) ? code : '';
}

export function taxContext(settings, customer) {
  const sellerStateCode = normalizeStateCode(settings.address?.stateCode);
  const gstin = String(customer?.gstin || '').trim();
  const addressStateCode = normalizeStateCode(customer?.address?.stateCode);
  // B2B place of supply follows the GSTIN state; B2C follows the delivery address.
  const buyerStateCode = gstin ? normalizeStateCode(gstin.slice(0, 2)) : addressStateCode;
  const interState = Boolean(sellerStateCode && buyerStateCode && buyerStateCode !== sellerStateCode);
  const addressState = customer?.address?.state || '';
  const placeOfSupply = gstin
    ? addressState && addressStateCode === buyerStateCode
      ? addressState
      : buyerStateCode || addressState
    : addressState || buyerStateCode || settings.tax?.placeOfSupply || settings.address?.state || '';
  return {
    taxMode: interState ? 'inter' : 'intra',
    placeOfSupply,
    sellerStateCode,
    buyerStateCode,
  };
}

export function calculateLine({
  unitPrice,
  quantity,
  taxRate = 0,
  discountPercent = 0,
  pricesIncludeTax = true,
  taxMode = 'intra',
}) {
  const safeUnit = Math.max(0, Math.round(unitPrice));
  const qty = Math.max(1, Math.round(quantity));
  const rate = Math.max(0, Number(taxRate) || 0);
  const discountRate = Math.min(100, Math.max(0, Number(discountPercent) || 0));

  const grossAmount = safeUnit * qty;
  const discountAmount = Math.round((grossAmount * discountRate) / 100);
  const netAmount = grossAmount - discountAmount;

  let taxableValue;
  let taxAmount;
  let lineTotal;

  if (rate === 0) {
    taxableValue = netAmount;
    taxAmount = 0;
    lineTotal = netAmount;
  } else if (pricesIncludeTax) {
    taxableValue = Math.round((netAmount * 100) / (100 + rate));
    taxAmount = netAmount - taxableValue;
    lineTotal = netAmount;
  } else {
    taxableValue = netAmount;
    taxAmount = Math.round((netAmount * rate) / 100);
    lineTotal = netAmount + taxAmount;
  }

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (taxMode === 'inter') igst = taxAmount;
  else {
    cgst = Math.round(taxAmount / 2);
    sgst = taxAmount - cgst;
  }

  return {
    quantity: qty,
    unitPrice: safeUnit,
    grossAmount,
    discountAmount,
    taxableValue,
    taxRate: rate,
    cgst,
    sgst,
    igst,
    lineTotal,
  };
}

export function calculateInvoice({
  items,
  discountPercent = 0,
  settings,
  customer,
  additionalDiscount = 0,
}) {
  const context = taxContext(settings, customer);
  const pricedItems = items.map((item) =>
    calculateLine({
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      taxRate: item.taxRate,
      discountPercent,
      pricesIncludeTax: settings.tax?.pricesIncludeTax !== false,
      taxMode: context.taxMode,
    }),
  );

  const subtotal = sumBy(pricedItems, (line) => line.grossAmount);
  const discountTotal = sumBy(pricedItems, (line) => line.discountAmount) + additionalDiscount;
  const taxableValue = sumBy(pricedItems, (line) => line.taxableValue);
  const cgst = sumBy(pricedItems, (line) => line.cgst);
  const sgst = sumBy(pricedItems, (line) => line.sgst);
  const igst = sumBy(pricedItems, (line) => line.igst);
  const taxTotal = cgst + sgst + igst;
  const unroundedTotal = sumBy(pricedItems, (line) => line.lineTotal) - additionalDiscount;
  const roundedTotal = settings.tax?.roundOffInvoice !== false ? roundPaiseToRupee(unroundedTotal) : unroundedTotal;
  const roundOff = roundedTotal - unroundedTotal;

  if (roundedTotal < 0) throw conflict('The discount exceeds the value of this sale');

  return {
    ...context,
    lines: pricedItems,
    subtotal,
    discountTotal,
    taxableValue,
    taxTotal,
    cgst,
    sgst,
    igst,
    roundOff,
    total: roundedTotal,
  };
}

export function validateDiscount(role, settings, discountPercent) {
  const configured = Number(settings.discountLimits?.[role.key] ?? role.maxDiscountPercent ?? 0);
  const ceiling = Math.min(Number(role.maxDiscountPercent ?? 0), configured);
  if (Number(discountPercent) > ceiling) {
    throw conflict(
      `A ${discountPercent}% discount exceeds your ${ceiling}% authorisation. A manager or owner must post this sale.`,
      { allowedDiscountPercent: ceiling },
    );
  }
  return ceiling;
}
