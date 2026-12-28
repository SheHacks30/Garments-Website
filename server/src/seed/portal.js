import Customer from '../models/Customer.js';
import ClientAccount from '../models/ClientAccount.js';
import TailoringOrder from '../models/TailoringOrder.js';
import JobCard from '../models/JobCard.js';
import Message from '../models/Message.js';

const demoConversations = [
  {
    customerEmail: 'ayaan.mehta@example.com',
    messages: [
      {
        senderType: 'client',
        minutesAgo: 190,
        readByClient: true,
        readByTailor: true,
        body: 'Good evening Imran — how is the midnight blazer progressing? No rush, just wanted to check before Friday.',
      },
      {
        senderType: 'tailor',
        minutesAgo: 170,
        readByClient: false,
        readByTailor: true,
        body: 'The canvas is basted and the lapel roll is set. I will have it ready for a fitting this Friday.',
      },
    ],
  },
  {
    customerEmail: 'farhan.merchant@example.com',
    messages: [
      {
        senderType: 'client',
        minutesAgo: 45,
        readByClient: true,
        readByTailor: false,
        body: 'Hello, could the trouser hem be finished with a slight break? Thank you.',
      },
    ],
  },
  {
    customerEmail: 'zoya.q@example.com',
    messages: [
      {
        senderType: 'client',
        minutesAgo: 2880,
        readByClient: true,
        readByTailor: true,
        body: 'The stone trousers are perfect, thank you Imran.',
      },
      {
        senderType: 'tailor',
        minutesAgo: 2870,
        readByClient: true,
        readByTailor: true,
        body: 'A pleasure, Zoya. Wear them well.',
      },
    ],
  },
];

async function findDemoOrder(customer) {
  const orders = await TailoringOrder.find({ customer: customer._id }).sort({ createdAt: -1 });
  for (const order of orders) {
    const job = await JobCard.findOne({ tailoringOrder: order._id, tailor: { $ne: null } });
    if (job) return { order, job };
  }
  return null;
}

/**
 * Seed a few realistic client ↔ tailor conversations on bench orders. Safe to
 * call from both the seed and the backfill script: it no-ops when messages
 * already exist or the referenced demo clients/orders are absent.
 */
export async function seedDemoMessages() {
  if ((await Message.countDocuments()) > 0) return 0;
  let created = 0;

  for (const plan of demoConversations) {
    const customer = await Customer.findOne({ email: plan.customerEmail });
    if (!customer) continue;
    const account = await ClientAccount.findOne({ customer: customer._id });
    if (!account) continue;
    const match = await findDemoOrder(customer);
    if (!match) continue;
    const { order, job } = match;

    for (const entry of plan.messages) {
      const at = new Date(Date.now() - entry.minutesAgo * 60000);
      const message = await Message.create({
        customer: customer._id,
        order: order._id,
        tailor: job.tailor,
        tailorName: job.tailorName,
        senderType: entry.senderType,
        senderAccount: entry.senderType === 'client' ? account._id : job.tailor,
        senderName: entry.senderType === 'client' ? customer.name : job.tailorName || 'Atelier tailor',
        body: entry.body,
        readByClient: entry.readByClient,
        readByTailor: entry.readByTailor,
      });
      await Message.updateOne(
        { _id: message._id },
        { $set: { createdAt: at, updatedAt: at } },
        { timestamps: false },
      );
      created += 1;
    }
  }

  return created;
}
