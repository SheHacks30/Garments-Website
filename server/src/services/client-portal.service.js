import bcrypt from 'bcryptjs';
import ClientAccount from '../models/ClientAccount.js';
import User from '../models/User.js';

export const PORTAL_PERMISSIONS = ['portal.view'];

const digitsOnly = (value = '') => String(value).replace(/\D/g, '');

/** Demo-only password rule: deterministic, meets the house password policy. */
export function demoClientPassword(customer) {
  const tail = digitsOnly(customer?.mobile).slice(-4).padStart(4, '0');
  return `Client@${tail}`;
}

export function syntheticPortalEmail(customer) {
  const local = digitsOnly(customer?.mobile) || String(customer?.code || 'client').toLowerCase();
  return `${local}@client.automora.house`;
}

async function availableLogin(customer) {
  const candidates = [];
  const email = String(customer.email || '').toLowerCase().trim();
  if (email) candidates.push(email);
  candidates.push(syntheticPortalEmail(customer));
  candidates.push(`${String(customer.code || 'client').toLowerCase()}@client.automora.house`);
  candidates.push(
    `${String(customer.code || 'client').toLowerCase()}-${digitsOnly(customer.mobile).slice(-4) || 'client'}@client.automora.house`,
  );

  for (const candidate of candidates) {
    if (!candidate) continue;
    const [takenByStaff, takenByAccount] = await Promise.all([
      User.exists({ email: candidate }),
      ClientAccount.exists({ email: candidate, customer: { $ne: customer._id } }),
    ]);
    if (!takenByStaff && !takenByAccount) return candidate;
  }
  return `${String(customer.code || 'client').toLowerCase()}-${Date.now()}@client.automora.house`;
}

/**
 * Create the client portal login for a customer. Returns the plaintext
 * password only on first creation so the caller can show/share it once.
 */
export async function provisionClientAccount(customer, { password, passwordHash } = {}) {
  const existing = await ClientAccount.findOne({ customer: customer._id });
  if (existing) return { account: existing, created: false, password: null };

  const login = await availableLogin(customer);
  const plain = password || demoClientPassword(customer);
  const hash = passwordHash || (await bcrypt.hash(plain, 12));
  const account = await ClientAccount.create({
    customer: customer._id,
    email: login,
    passwordHash: hash,
    active: true,
  });
  return { account, created: true, password: plain };
}

/** Keep the portal login aligned when staff edit the client's email. */
export async function syncClientAccountEmail(customer) {
  const account = await ClientAccount.findOne({ customer: customer._id });
  if (!account) return null;
  const desired = String(customer.email || '').toLowerCase().trim() || syntheticPortalEmail(customer);
  if (account.email === desired) return account;

  const [takenByStaff, takenByAccount] = await Promise.all([
    User.exists({ email: desired }),
    ClientAccount.exists({ email: desired, _id: { $ne: account._id } }),
  ]);
  if (takenByStaff || takenByAccount) return account;

  account.email = desired;
  await account.save();
  return account;
}

const initials = (name = '') =>
  String(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

export function clientPublicUser(account, customer) {
  return {
    id: account._id,
    name: customer.name,
    email: account.email,
    phone: customer.mobile,
    role: 'client',
    roleName: 'Client Atelier',
    initials: initials(customer.name),
    accent: '#b89a68',
    permissions: PORTAL_PERMISSIONS,
    customerId: customer._id,
    customerCode: customer.code,
    lastLoginAt: account.lastLoginAt,
  };
}
