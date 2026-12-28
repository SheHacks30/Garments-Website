import Tailor from '../models/Tailor.js';
import JobCard from '../models/JobCard.js';
import TailoringOrder from '../models/TailoringOrder.js';
import { forbidden } from '../utils/app-error.js';

const ASSIGNED_JOB_STATUSES = ['active', 'completed'];

export async function getTailorForUser(user) {
  const tailor = await Tailor.findOne({ userId: user._id, active: true });
  if (!tailor) throw forbidden('No tailor profile is linked to this account');
  return tailor;
}

/**
 * Clients assigned to a tailor's bench are the clients on job cards that have
 * been handed to that tailor. This is the single source of truth for tailor
 * data scoping across measurements and appointments.
 */
export async function assignedOrderIds(tailorId) {
  return JobCard.distinct('tailoringOrder', {
    tailor: tailorId,
    status: { $in: ASSIGNED_JOB_STATUSES },
    tailoringOrder: { $ne: null },
  });
}

export async function assignedCustomerIds(tailorId) {
  const orderIds = await assignedOrderIds(tailorId);
  if (!orderIds.length) return [];
  return TailoringOrder.distinct('customer', { _id: { $in: orderIds } });
}

export async function isCustomerAssignedToTailor(tailorId, customerId) {
  const orderIds = await TailoringOrder.distinct('_id', { customer: customerId });
  if (!orderIds.length) return false;
  const assigned = await JobCard.exists({
    tailor: tailorId,
    tailoringOrder: { $in: orderIds },
    status: { $in: ASSIGNED_JOB_STATUSES },
  });
  return Boolean(assigned);
}

export async function assertCustomerAssignedToTailor(tailorId, customerId) {
  if (!(await isCustomerAssignedToTailor(tailorId, customerId))) {
    throw forbidden('You can only work with clients assigned to your bench');
  }
}

export async function assertOrderAssignedToTailor(tailorId, orderId) {
  const assigned = await JobCard.exists({
    tailor: tailorId,
    tailoringOrder: orderId,
    status: { $in: ASSIGNED_JOB_STATUSES },
  });
  if (!assigned) throw forbidden('That commission is not assigned to you');
}
