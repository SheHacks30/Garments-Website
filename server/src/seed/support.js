import { taxContext } from '../services/pricing.service.js';

export function seededRandom(seed = 20261213) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const random = seededRandom();

export const pick = (items) => items[Math.floor(random() * items.length)];

export const randInt = (min, max) => Math.floor(random() * (max - min + 1)) + min;

export const chance = (probability) => random() < probability;

export const addDays = (date, days) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

export const addHours = (date, hours) => new Date(new Date(date).getTime() + hours * 60 * 60 * 1000);

export const atTime = (date, hours = 11, minutes = 30) => {
  const next = new Date(date);
  next.setHours(hours, minutes, 0, 0);
  return next;
};

export const daysAgo = (days, hours = 11, minutes = 30) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return atTime(addDays(today, -days), hours, minutes);
};

export const daysAhead = (days, hours = 11, minutes = 30) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return atTime(addDays(today, days), hours, minutes);
};

export const monthStart = (offset = 0) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + offset, 1, 0, 0, 0, 0);
};

export const dateOnly = (date) => {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
};

export const financialYear = () => {
  const year = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
};

export const sequence = (state, key, width = 5) => {
  state[key] = (state[key] || 0) + 1;
  return String(state[key]).padStart(width, '0');
};

export const initials = (name) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

export const slugify = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export const gstBreakup = (taxAmount, taxMode) => {
  if (taxMode === 'inter') return { cgst: 0, sgst: 0, igst: taxAmount };
  const cgst = Math.round(taxAmount / 2);
  return { cgst, sgst: taxAmount - cgst, igst: 0 };
};

export const computeTaxContext = (settings, customer) => taxContext(settings, customer);

export const formatDate = (date) =>
  new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

export const closeEnough = (a, b, tolerance = 0.01) => Math.abs(Number(a) - Number(b)) <= tolerance;
