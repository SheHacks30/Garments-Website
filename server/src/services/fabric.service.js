import FabricRoll from '../models/FabricRoll.js';
import FabricMovement from '../models/FabricMovement.js';
import Fabric from '../models/Fabric.js';
import { conflict, notFound } from '../utils/app-error.js';

const DECIMAL = 1000;
const EPSILON = 0.0005;
const toMilli = (value) => Math.round(Number(value) * DECIMAL);
const fromMilli = (value) => Number(value) / DECIMAL;

async function movement({ roll, type, quantity, order, req, notes, session, jobCard }) {
  const [entry] = await FabricMovement.create(
    [
      {
        fabric: roll.fabric._id || roll.fabric,
        roll: roll._id,
        rollNumber: roll.rollNumber,
        fabricName: roll.fabricSnapshot?.name || roll.fabricName || 'Fabric roll',
        type,
        quantity,
        balanceAvailable: roll.availableQty,
        balanceReserved: roll.reservedQty,
        tailoringOrder: order?._id || null,
        orderNumber: order?.orderNumber || '',
        jobCard: jobCard || null,
        notes,
        createdBy: req.user._id,
        createdByName: req.user.name,
      },
    ],
    session ? { session } : undefined,
  );
  return entry;
}

export async function reserveFabric({ rollId, quantity, order, req, session, notes = '' }) {
  const amount = toMilli(quantity);
  if (!amount || amount <= 0) throw conflict('Fabric reservation must be greater than zero');

  const roll = await FabricRoll.findOneAndUpdate(
    { _id: rollId, status: 'open', availableQty: { $gte: quantity } },
    { $inc: { availableQty: -quantity, reservedQty: quantity } },
    { new: true, session },
  );
  if (!roll) {
    const current = await FabricRoll.findById(rollId);
    if (!current) throw notFound('Fabric roll not found');
    throw conflict(`Only ${current.availableQty} metre(s) are unreserved on roll ${current.rollNumber}`, {
      available: current.availableQty,
      requested: quantity,
    });
  }

  await movement({ roll, type: 'reservation', quantity, order, req, session, notes: notes || 'Reserved for bespoke order' });
  return roll;
}

export async function releaseFabric({ rollId, quantity, order, req, session, notes = '' }) {
  const roll = await FabricRoll.findOneAndUpdate(
    { _id: rollId, reservedQty: { $gte: quantity } },
    { $inc: { availableQty: quantity, reservedQty: -quantity } },
    { new: true, session },
  );
  if (!roll) throw conflict('The roll does not have that much reserved fabric');
  await movement({ roll, type: 'release', quantity, order, req, session, notes });
  return roll;
}

export async function issueFabric({ rollId, quantity, order, req, session, notes = '' }) {
  const roll = await FabricRoll.findOneAndUpdate(
    { _id: rollId, reservedQty: { $gte: quantity } },
    { $inc: { reservedQty: -quantity, issuedQty: quantity } },
    { new: true, session },
  );
  if (!roll) {
    const current = await FabricRoll.findById(rollId);
    if (!current) throw notFound('Fabric roll not found');
    throw conflict(`Only ${current.reservedQty} reserved metre(s) can be issued`, {
      reserved: current.reservedQty,
      requested: quantity,
    });
  }
  await movement({ roll, type: 'issue', quantity, order, req, session, notes });
  return roll;
}

export async function recordFabricUse({ rollId, type, quantity, order, req, session, notes = '' }) {
  if (!['consumption', 'wastage'].includes(type)) throw conflict('Invalid fabric usage type');
  const roll = await FabricRoll.findById(rollId).session(session);
  if (!roll) throw notFound('Fabric roll not found');
  const issued = fromMilli(
    toMilli(roll.issuedQty) - toMilli(roll.consumedQty) - toMilli(roll.wastageQty) - toMilli(roll.returnedQty),
  );
  if (quantity <= 0 || quantity > issued) {
    throw conflict(`Only ${issued.toFixed(3)} issued metre(s) remain to be reconciled`, { availableToReconcile: issued });
  }
  const update = type === 'consumption' ? { consumedQty: quantity } : { wastageQty: quantity };
  const updated = await FabricRoll.findByIdAndUpdate(rollId, { $inc: update }, { new: true, session });
  await movement({ roll: updated, type, quantity, order, req, session, notes });
  return updated;
}

/**
 * Return unused issued fabric from an order to the roll's available stock.
 * Issued quantity stays cumulative; returned quantity offsets the outstanding
 * balance alongside consumption and wastage.
 */
export async function returnIssuedFabric({ rollId, quantity, order, req, session, notes = '' }) {
  const amount = Math.round(Number(quantity) * DECIMAL) / DECIMAL;
  if (!Number.isFinite(amount) || amount <= 0) throw conflict('Return quantity must be greater than zero');

  const roll = await FabricRoll.findById(rollId).session(session);
  if (!roll) throw notFound('Fabric roll not found');
  const outstanding = fromMilli(
    toMilli(roll.issuedQty) - toMilli(roll.consumedQty) - toMilli(roll.wastageQty) - toMilli(roll.returnedQty),
  );
  if (amount > outstanding + EPSILON) {
    throw conflict(`Only ${outstanding.toFixed(3)} issued metre(s) remain returnable`, {
      returnable: outstanding,
      requested: amount,
    });
  }

  const update = { $inc: { availableQty: amount, returnedQty: amount } };
  if (roll.status === 'exhausted') update.$set = { status: 'open' };
  const updated = await FabricRoll.findByIdAndUpdate(rollId, update, { new: true, session });
  const entry = await movement({
    roll: updated,
    type: 'return',
    quantity: amount,
    order,
    req,
    session,
    notes: notes || 'Unused issued fabric returned to stock',
  });
  return { roll: updated, movement: entry, previousStatus: roll.status };
}

export async function registerFabricRoll({ payload, req, session }) {
  const fabric = await Fabric.findById(payload.fabricId).session(session);
  if (!fabric) throw notFound('Fabric not found');
  const roll = await FabricRoll.create(
    [
      {
        rollNumber: payload.rollNumber,
        fabric: fabric._id,
        fabricSnapshot: {
          code: fabric.code,
          name: fabric.name,
          color: fabric.color,
          composition: fabric.composition,
          unit: fabric.unit,
        },
        lotNumber: payload.lotNumber,
        supplier: payload.supplier || fabric.supplier || null,
        supplierName: payload.supplierName || fabric.supplierName,
        purchasedQty: payload.quantity,
        availableQty: payload.quantity,
        costPerMetre: payload.costPerMetre ?? fabric.costPerMetre,
        notes: payload.notes || '',
        receivedAt: payload.receivedAt || new Date(),
        createdBy: req.user._id,
      },
    ],
    session ? { session } : undefined,
  );
  const created = Array.isArray(roll) ? roll[0] : roll;
  await movement({ roll: created, type: 'purchase', quantity: payload.quantity, req, session, notes: 'Fabric roll received' });
  return created;
}
