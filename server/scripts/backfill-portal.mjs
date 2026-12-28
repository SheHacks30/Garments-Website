import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Customer from '../src/models/Customer.js';
import ClientAccount from '../src/models/ClientAccount.js';
import { provisionClientAccount } from '../src/services/client-portal.service.js';
import { seedDemoMessages } from '../src/seed/portal.js';

async function run() {
  await connectDB();
  const passwordHash = await bcrypt.hash(env.seedPassword, 12);
  const customers = await Customer.find().sort({ createdAt: 1 });
  let created = 0;
  let existing = 0;

  for (const customer of customers) {
    const already = await ClientAccount.exists({ customer: customer._id });
    if (already) {
      existing += 1;
      continue;
    }
    await provisionClientAccount(customer, { passwordHash });
    created += 1;
  }

  const messages = await seedDemoMessages();
  console.log(`[portal] Client accounts — ${created} created, ${existing} existing, ${customers.length} clients`);
  console.log(`[portal] Demo conversations — ${messages} message(s) created`);
  console.log(`[portal] Existing client logins use the demo password: ${env.seedPassword}`);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error('[portal] Backfill failed:', error);
  try {
    await mongoose.disconnect();
  } catch {
    // ignore
  }
  process.exit(1);
});
