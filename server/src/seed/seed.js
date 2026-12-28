import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { ALL_PERMISSIONS, ROLE_DEFINITIONS } from '../config/permissions.js';
import User from '../models/User.js';
import Role from '../models/Role.js';
import Settings from '../models/Settings.js';
import Supplier from '../models/Supplier.js';
import Customer from '../models/Customer.js';
import Tailor from '../models/Tailor.js';
import { seedRetail } from './retail.js';
import { seedAtelier } from './atelier.js';
import { seedFinance } from './finance.js';
import { clients, staff, suppliers, tailors } from './catalogue.js';
import { financialYear, initials } from './support.js';
import { provisionClientAccount } from '../services/client-portal.service.js';
import { seedDemoMessages } from './portal.js';

async function clearDatabase() {
  const names = mongoose.modelNames();
  await Promise.all(names.map((name) => mongoose.model(name).deleteMany({})));
  console.log(`[seed] Cleared ${names.length} collections`);
}

async function seedBase() {
  const roles = await Role.insertMany(
    ROLE_DEFINITIONS.map((definition) => ({
      key: definition.key,
      name: definition.name,
      description: definition.description,
      permissions: definition.permissions,
      maxDiscountPercent: definition.maxDiscountPercent,
      protected: definition.protected || false,
      accent: definition.accent,
    })),
  );
  const roleMap = new Map(roles.map((role) => [role.key, role]));

  const passwordHash = await bcrypt.hash(env.seedPassword, 12);
  const users = [];
  for (const entry of staff) {
    const role = roleMap.get(entry.role);
    const user = await User.create({
      name: entry.name,
      email: entry.email,
      passwordHash,
      role: entry.role,
      phone: entry.phone,
      initials: initials(entry.name),
      accent: role.accent,
      active: true,
    });
    users.push(user);
  }
  const byRole = Object.fromEntries(users.map((user) => [user.role, user]));

  const settings = await Settings.create({
    key: 'house',
    companyName: 'Automora Atelier',
    legalName: 'Automora Tech Solutions LLP',
    tagline: 'Shirts, blazers and a quieter kind of bespoke',
    gstin: '27AAOCA4819F1ZM',
    pan: 'AAOCA4819F',
    phone: '+91 22 4003 1919',
    email: 'atelier@automora.house',
    website: 'www.automora.house',
    address: {
      line1: '17 Kalaghoda Precinct',
      line2: 'Above the old picture house',
      city: 'Mumbai',
      state: 'Maharashtra',
      stateCode: '27',
      pincode: '400001',
      country: 'India',
    },
    branch: { name: 'The House — Flagship', code: 'HOUSE-01' },
    financialYear: { start: '04-01', currentLabel: financialYear() },
    invoicePrefix: `ATL/INV/${financialYear()}/`,
    creditNotePrefix: `ATL/CN/${financialYear()}/`,
    orderPrefix: `ATL/JOB/${new Date().getFullYear()}/`,
    invoiceTerms:
      'Ready-made pieces may be exchanged within seven days in original condition with the invoice. Bespoke commissions are non-returnable after cutting; fitting alterations are included for thirty days.',
    invoiceFooter: 'With gratitude — Automora Atelier, Bombay.',
    bank: {
      name: 'HDFC Bank',
      accountName: 'Automora Tech Solutions LLP',
      accountNumber: '50200018673419',
      ifsc: 'HDFC0001234',
    },
    notificationProviders: { whatsapp: '', sms: '', email: '', enabled: false },
    seededAt: new Date(),
    updatedBy: byRole.owner._id,
  });

  const supplierDocs = await Supplier.create(
    suppliers.map((supplier) => ({
      code: supplier.code,
      name: supplier.name,
      gstin: supplier.gstin,
      contactPerson: supplier.contactPerson,
      mobile: supplier.mobile,
      email: supplier.email,
      address: supplier.address,
      city: supplier.city,
      state: supplier.state,
      stateCode: supplier.stateCode,
      pincode: supplier.pincode,
      fabricSupplier: supplier.fabricSupplier,
      notes: supplier.notes,
      active: true,
    })),
  );

  const customers = [];
  for (const client of clients) {
    const customer = await Customer.create({
      code: client.code,
      name: client.name,
      mobile: client.mobile,
      email: client.email,
      address: {
        line1: client.name === 'Nota Bene Studio' ? '3rd Floor, Grants Building' : `Residence ${client.code.slice(-2)}`,
        line2: '',
        city: client.city,
        state: client.state,
        stateCode: client.stateCode,
        pincode:
          client.city === 'Mumbai'
            ? '400001'
            : client.city === 'Pune'
              ? '411001'
              : client.city === 'New Delhi'
                ? '110001'
                : client.city === 'Bengaluru'
                  ? '560001'
                  : client.city === 'Kochi'
                    ? '682001'
                    : '122001',
        country: 'India',
      },
      gstin: client.gstin || '',
      notes: client.notes,
      preferences: client.preferences,
      consent: {
        marketing: client.consent.marketing,
        channels: client.consent.channels,
        updatedAt: new Date(),
        capturedBy: byRole.sales._id,
      },
      birthday: null,
      active: true,
      createdBy: byRole.sales._id,
      updatedBy: byRole.sales._id,
    });
    customers.push(customer);
  }

  const clientAccounts = [];
  for (const customer of customers) {
    const provisioned = await provisionClientAccount(customer, { passwordHash });
    clientAccounts.push(provisioned.account);
  }

  const tailorDocs = [];
  for (const entry of tailors) {
    const linkedUser = users.find((user) => user.email === entry.userEmail);
    const tailor = await Tailor.create({
      code: entry.code,
      name: entry.name,
      phone: entry.phone,
      email: entry.email,
      skills: entry.skills,
      specialities: entry.specialities,
      capacity: entry.capacity,
      userId: linkedUser?._id || null,
      notes: entry.notes,
      active: true,
    });
    tailorDocs.push(tailor);
  }

  return {
    roles,
    roleMap,
    users,
    byRole,
    settings,
    suppliers: supplierDocs,
    supplierByCode: new Map(supplierDocs.map((supplier) => [supplier.code, supplier])),
    customers,
    customerByCode: new Map(customers.map((customer) => [customer.code, customer])),
    clientAccounts,
    tailors: tailorDocs,
    tailorUser: byRole.tailor,
    sequences: {},
  };
}

async function run() {
  const started = Date.now();
  await connectDB();
  await clearDatabase();
  console.log('[seed] Creating the house, staff and client book');
  const ctx = await seedBase();

  console.log('[seed] Creating catalogue, stock ledger, purchases and retail history');
  await seedRetail(ctx);

  console.log('[seed] Creating cloth library, measurements, commissions and production');
  await seedAtelier(ctx);

  console.log('[seed] Creating expenses, supplier payments, governance and closing entries');
  await seedFinance(ctx);

  console.log('[seed] Creating client portal conversations');
  const portalMessages = await seedDemoMessages();

  ctx.settings.seededAt = new Date();
  await ctx.settings.save();

  const summary = {
    staff: ctx.users.length,
    clients: ctx.customers.length,
    clientAccounts: ctx.clientAccounts.length,
    portalMessages,
    products: ctx.retailStats.products,
    variants: ctx.retailStats.variants,
    invoices: ctx.retailStats.invoices,
    salesReturns: ctx.retailStats.returns,
    purchaseOrders: ctx.retailStats.purchaseOrders,
    fabrics: ctx.atelierStats.fabrics,
    rolls: ctx.atelierStats.rolls,
    measurementProfiles: ctx.atelierStats.measurementProfiles,
    tailoringOrders: ctx.atelierStats.tailoringOrders,
    jobCards: ctx.atelierStats.jobCards,
    appointments: ctx.atelierStats.appointments,
    expenses: ctx.financeStats.expenses,
    tailorPayouts: ctx.financeStats.tailorPayouts,
    payments: ctx.allPayments.length,
    notifications: ctx.financeStats.notifications,
    auditEvents: ctx.financeStats.auditEvents,
    inventoryMovements: ctx.retailStats.inventoryMovements,
  };

  console.log('\n[seed] Automora Atelier seeded successfully\n');
  console.table(summary);
  console.log(`\nDemo password for every account: ${env.seedPassword}`);
  console.log('  owner@automora.house      · full house control');
  console.log('  manager@automora.house    · operations');
  console.log('  sales@automora.house      · POS & bespoke intake');
  console.log('  inventory@automora.house  · stock & fabric');
  console.log('  tailor@automora.house     · assigned job cards');
  console.log('  accounts@automora.house   · finance');
  console.log(`  client portal demo        · ayaan.mehta@example.com / ${env.seedPassword}`);
  console.log('  (every seeded client email also has a portal account with the same demo password)');
  console.log(`\nCompleted in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error('\n[seed] Failed:', error);
  try {
    await mongoose.disconnect();
  } catch {
    // ignore
  }
  process.exit(1);
});
