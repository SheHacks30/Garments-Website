/** All persisted monetary values are integer paise. */
export const rupeesToPaise = (rupees) => Math.round(Number(rupees || 0) * 100);
export const paiseToRupees = (paise) => Number(paise || 0) / 100;
export const formatRupees = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    Number(paise || 0) / 100,
  );
export const roundPaiseToRupee = (paise) => Math.round(Number(paise || 0) / 100) * 100;
export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
export const sumBy = (items, selector) => items.reduce((total, item) => total + Number(selector(item) || 0), 0);
