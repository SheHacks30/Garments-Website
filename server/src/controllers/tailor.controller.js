import { z } from 'zod';
import Tailor from '../models/Tailor.js';
import JobCard from '../models/JobCard.js';
import { asyncHandler } from '../utils/async-handler.js';
import { notFound } from '../utils/app-error.js';
import { recordAudit } from '../services/audit.service.js';

const tailorSchema = z.object({
  name: z.string().trim().min(2, 'Tailor name is required'),
  phone: z.string().trim().default(''),
  email: z.union([z.string().email(), z.literal('')]).default(''),
  skills: z.array(z.enum(['Shirt', 'Blazer', 'Trouser'])).min(1),
  specialities: z.array(z.string()).default([]),
  capacity: z.number().int().min(1).max(50).default(5),
  userId: z.string().optional().nullable(),
  notes: z.string().default(''),
  active: z.boolean().default(true),
});

export const listTailors = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.active !== 'all') filter.active = req.query.active !== 'false';
  const tailors = await Tailor.find(filter).sort({ active: -1, name: 1 });
  const counts = await JobCard.aggregate([
    { $match: { status: 'active', tailor: { $ne: null } } },
    { $group: { _id: '$tailor', activeJobs: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((row) => [String(row._id), row.activeJobs]));
  const items = tailors.map((tailor) => ({
    ...tailor.toObject(),
    activeJobs: countMap.get(String(tailor._id)) || 0,
    capacityPercent: Math.min(100, Math.round(((countMap.get(String(tailor._id)) || 0) / tailor.capacity) * 100)),
  }));
  res.json({ success: true, data: { items } });
});

export const createTailor = asyncHandler(async (req, res) => {
  const payload = tailorSchema.parse(req.body);
  const count = await Tailor.countDocuments();
  const code = `TLR-${String(count + 1).padStart(3, '0')}`;
  const tailor = await Tailor.create({ ...payload, code });
  await recordAudit(req, {
    action: 'tailor.created',
    entityType: 'Tailor',
    entityId: tailor._id,
    entityLabel: tailor.name,
    after: tailor,
  });
  res.status(201).json({ success: true, data: { tailor } });
});

export const updateTailor = asyncHandler(async (req, res) => {
  const payload = tailorSchema.partial().parse(req.body);
  const tailor = await Tailor.findById(req.params.id);
  if (!tailor) throw notFound('Tailor not found');
  const before = tailor.toObject();
  Object.entries(payload).forEach(([key, value]) => {
    tailor[key] = value;
  });
  await tailor.save();
  await recordAudit(req, {
    action: 'tailor.updated',
    entityType: 'Tailor',
    entityId: tailor._id,
    entityLabel: tailor.name,
    before,
    after: tailor,
  });
  res.json({ success: true, data: { tailor } });
});
