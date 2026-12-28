import mongoose from 'mongoose';
import Fabric from '../models/Fabric.js';
import FabricRoll from '../models/FabricRoll.js';
import FabricMovement from '../models/FabricMovement.js';
import MeasurementProfile from '../models/MeasurementProfile.js';
import TailoringOrder from '../models/TailoringOrder.js';
import JobCard from '../models/JobCard.js';
import Payment from '../models/Payment.js';
import Appointment from '../models/Appointment.js';
import { fabrics as fabricCatalogue, measurementValues } from './catalogue.js';
import { getStage } from '../utils/stage.js';
import {
  addDays,
  daysAgo,
  daysAhead,
  financialYear,
  pick,
  randInt,
  sequence,
} from './support.js';

const stageChains = {
  booked: ['booked'],
  fabric_issued: ['booked', 'fabric_issued'],
  cutting: ['booked', 'fabric_issued', 'cutting'],
  stitching: ['booked', 'fabric_issued', 'cutting', 'stitching'],
  trial: ['booked', 'fabric_issued', 'cutting', 'stitching', 'trial'],
  alteration: ['booked', 'fabric_issued', 'cutting', 'stitching', 'trial', 'alteration'],
  quality_check: ['booked', 'fabric_issued', 'cutting', 'stitching', 'trial', 'alteration', 'quality_check'],
  ready: ['booked', 'fabric_issued', 'cutting', 'stitching', 'trial', 'alteration', 'quality_check', 'ready'],
  delivered: ['booked', 'fabric_issued', 'cutting', 'stitching', 'trial', 'alteration', 'quality_check', 'ready', 'delivered'],
  cancelled: ['booked', 'cancelled'],
};

const tailorOrderPlan = [
  {
    customerCode: 'ATL-C0004',
    garmentType: 'Blazer',
    status: 'delivered',
    style: { name: 'The Ivory Shawl Dinner Jacket', description: 'Single-button shawl dinner jacket with silk-faced lapel.', lapel: 'Shawl', monogram: 'M.K.', notes: 'Ivory silk buttons; no vents.' },
    price: 9800000,
    quantity: 1,
    bookingDaysAgo: 52,
    deliveryOffset: -9,
    paidRatio: 1,
    priority: 'priority',
    tailorCode: 'TLR-002',
    fabricCode: 'FAB-003',
    rollNumber: 'ROLL-2604',
    reserved: 2,
    issued: 2,
    consumed: 1.7,
    wastage: 0.1,
    fittingNotes: 'Sleeve pitch adjusted 4mm forward at trial. Good.',
    qualityNotes: 'Hand-pressed; lapel roll approved.',
  },
  {
    customerCode: 'ATL-C0001',
    garmentType: 'Blazer',
    status: 'stitching',
    style: { name: 'The Midnight Bar Jacket', description: 'Soft-shouldered one-button jacket in a midnight herringbone.', lapel: 'Notch', monogram: 'A.M.', notes: 'Functioning cuffs; dark horn buttons.' },
    price: 7420000,
    quantity: 1,
    bookingDaysAgo: 27,
    deliveryOffset: 12,
    paidRatio: 0.5,
    priority: 'standard',
    tailorCode: 'TLR-001',
    fabricCode: 'FAB-001',
    rollNumber: 'ROLL-2601',
    reserved: 3.6,
    issued: 3.6,
    consumed: 2.8,
    wastage: 0.2,
    fittingNotes: '',
  },
  {
    customerCode: 'ATL-C0002',
    garmentType: 'Shirt',
    status: 'trial',
    style: { name: 'The Bombay Camp Shirt', description: 'Camp collar shirt in striped ivory cotton with a relaxed body.', collar: 'Camp', monogram: 'I.R.', notes: 'Two-button rounded cuff.' },
    price: 1580000,
    quantity: 2,
    bookingDaysAgo: 21,
    deliveryOffset: 5,
    paidRatio: 0.5,
    priority: 'standard',
    tailorCode: 'TLR-003',
    fabricCode: 'FAB-005',
    rollNumber: 'ROLL-2607',
    reserved: 2.1,
    issued: 2.1,
    consumed: 0,
    wastage: 0,
    trialInDays: 2,
    fittingNotes: 'Trial pinned at the shoulder; shorten the left sleeve slightly.',
  },
  {
    customerCode: 'ATL-C0011',
    garmentType: 'Blazer',
    status: 'alteration',
    style: { name: 'The Gurugram Peak Lapel', description: 'Warm taupe peak-lapel jacket for the wedding party.', lapel: 'Peak', monogram: 'V.M.', notes: 'Width at waist to be taken in by 1cm at trial.' },
    price: 13450000,
    quantity: 1,
    bookingDaysAgo: 35,
    deliveryOffset: 4,
    paidRatio: 0.6,
    priority: 'urgent',
    tailorCode: 'TLR-002',
    fabricCode: 'FAB-002',
    rollNumber: 'ROLL-2603',
    reserved: 3,
    issued: 3,
    consumed: 2.6,
    wastage: 0.15,
    fittingNotes: 'Waist and sleeve length altered after first fitting.',
  },
  {
    customerCode: 'ATL-C0003',
    garmentType: 'Shirt',
    status: 'ready',
    style: { name: 'The Travel Poplin', description: 'Concealed-placket shirt in performance cotton for travel.', collar: 'Cutaway', monogram: 'K.S.', notes: 'No pocket; French front.' },
    price: 1720000,
    quantity: 2,
    bookingDaysAgo: 31,
    deliveryOffset: -1,
    paidRatio: 1,
    priority: 'standard',
    tailorCode: 'TLR-003',
    fabricCode: 'FAB-004',
    rollNumber: 'ROLL-2605',
    reserved: 2.2,
    issued: 2.2,
    consumed: 1.9,
    wastage: 0.1,
  },
  {
    customerCode: 'ATL-C0007',
    garmentType: 'Trouser',
    status: 'fabric_issued',
    style: { name: 'The High-Rise Pleat', description: 'Single-pleat high-rise trouser with side adjusters.', monogram: 'A.N.', notes: 'Finish with 4cm cuff.' },
    price: 1640000,
    quantity: 1,
    bookingDaysAgo: 15,
    deliveryOffset: 10,
    paidRatio: 0.3,
    priority: 'standard',
    tailorCode: 'TLR-001',
    fabricCode: 'FAB-001',
    rollNumber: 'ROLL-2602',
    reserved: 1.8,
    issued: 1.8,
    consumed: 0,
    wastage: 0,
  },
  {
    customerCode: 'ATL-C0008',
    garmentType: 'Blazer',
    status: 'quality_check',
    style: { name: 'The Kochi Dinner Jacket', description: 'Unlined ivory jacket with a relaxed shawl collar.', lapel: 'Shawl', monogram: 'D.M.', notes: 'No shoulder padding; softly constructed.' },
    price: 8950000,
    quantity: 1,
    bookingDaysAgo: 33,
    deliveryOffset: 0,
    paidRatio: 1,
    priority: 'priority',
    tailorCode: 'TLR-002',
    fabricCode: 'FAB-003',
    rollNumber: 'ROLL-2604',
    reserved: 0,
    issued: 0,
    consumed: 0,
    wastage: 0,
    qualityNotes: 'Final check: sleeve buttons and interior pocket. Awaiting press.',
  },
  {
    customerCode: 'ATL-C0012',
    garmentType: 'Shirt',
    status: 'booked',
    style: { name: 'The First Commission', description: 'A clean ivory shirt with a semi-spread collar.', collar: 'Semi-spread', monogram: 'T.S.', notes: 'First order. Capture collar preference at trial.' },
    price: 1450000,
    quantity: 1,
    bookingDaysAgo: 4,
    deliveryOffset: 22,
    paidRatio: 0.5,
    priority: 'standard',
    tailorCode: null,
  },
  {
    customerCode: 'ATL-C0013',
    garmentType: 'Trouser',
    status: 'cutting',
    style: { name: 'The Merchant Pleat', description: 'Fuller-leg pleated trouser in Irish linen.', monogram: 'F.M.', notes: 'Side adjusters; no belt loops.' },
    price: 1860000,
    quantity: 1,
    bookingDaysAgo: 19,
    deliveryOffset: 7,
    paidRatio: 0.4,
    priority: 'standard',
    tailorCode: 'TLR-001',
    fabricCode: 'FAB-006',
    rollNumber: 'ROLL-2608',
    reserved: 1.8,
    issued: 1.2,
    consumed: 0,
    wastage: 0,
  },
  {
    customerCode: 'ATL-C0014',
    garmentType: 'Blazer',
    status: 'stitching',
    style: { name: 'The Camera Jacket', description: 'Unlined navy jacket that travels and photographs quietly.', lapel: 'Notch', monogram: 'A.I.', notes: 'Lightweight sleeve head; patch pockets.' },
    price: 6980000,
    quantity: 1,
    bookingDaysAgo: 24,
    deliveryOffset: -2,
    paidRatio: 0.5,
    priority: 'priority',
    tailorCode: 'TLR-002',
    fabricCode: 'FAB-001',
    rollNumber: 'ROLL-2601',
    reserved: 0,
    issued: 3.2,
    consumed: 2.9,
    wastage: 0.2,
  },
  {
    customerCode: 'ATL-C0006',
    garmentType: 'Trouser',
    status: 'delivered',
    style: { name: 'The Stone Holiday Trouser', description: 'Stone linen trouser with a drawstring waist.', monogram: 'Z.Q.', notes: 'Finish with a 3cm turn-up.' },
    price: 1420000,
    quantity: 1,
    bookingDaysAgo: 54,
    deliveryOffset: -15,
    paidRatio: 1,
    priority: 'standard',
    tailorCode: 'TLR-001',
    fabricCode: 'FAB-006',
    rollNumber: 'ROLL-2608',
    reserved: 0,
    issued: 1.7,
    consumed: 1.5,
    wastage: 0.2,
  },
  {
    customerCode: 'ATL-C0010',
    garmentType: 'Shirt',
    status: 'ready',
    style: { name: 'The Studio Uniform Shirt', description: 'Ivory studio shirts with a clean band collar and tonal embroidery.', collar: 'Band', monogram: 'NB', notes: 'Four pieces in the approved house palette.' },
    price: 4800000,
    quantity: 4,
    bookingDaysAgo: 46,
    deliveryOffset: 3,
    paidRatio: 0.75,
    priority: 'priority',
    tailorCode: 'TLR-003',
    fabricCode: 'FAB-004',
    rollNumber: 'ROLL-2606',
    reserved: 0,
    issued: 4,
    consumed: 3.6,
    wastage: 0.2,
  },
  {
    customerCode: 'ATL-C0005',
    garmentType: 'Blazer',
    status: 'trial',
    style: { name: 'The Delhi Camel Jacket', description: 'Camel jacket with a wide peak lapel and patch pockets.', lapel: 'Peak', monogram: 'R.S.', notes: 'Prefer a wider lapel and slightly longer jacket.' },
    price: 7850000,
    quantity: 1,
    bookingDaysAgo: 20,
    deliveryOffset: 14,
    paidRatio: 0.4,
    priority: 'urgent',
    tailorCode: 'TLR-001',
    trialInDays: 6,
    fittingNotes: 'Trial scheduled. Shoulder pitch to be checked.',
  },
  {
    customerCode: 'ATL-C0009',
    garmentType: 'Trouser',
    status: 'cancelled',
    style: { name: 'The Gift Trouser', description: 'Stone linen trouser ordered as a gift.', monogram: '', notes: 'Cancelled before cutting; no charge raised.' },
    price: 1240000,
    quantity: 1,
    bookingDaysAgo: 42,
    deliveryOffset: -12,
    paidRatio: 0,
    priority: 'standard',
    tailorCode: null,
    cancellationReason: 'Gift size uncertain — cancelled before cutting.',
  },
];

function variation(values, offset = 0) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value], index) => [
      key,
      Math.max(0.5, Math.round((value + offset * 0.17 + ((index % 3) - 1) * 0.1) * 10) / 10),
    ]),
  );
}

async function seedFabrics(ctx) {
  const fabrics = [];
  const rolls = [];
  for (const [index, entry] of fabricCatalogue.entries()) {
    const supplier = ctx.supplierByCode.get(entry.supplierCode);
    const fabric = await Fabric.create({
      code: entry.code,
      name: entry.name,
      composition: entry.composition,
      color: entry.color,
      colorHex: entry.colorHex,
      fabricType: entry.fabricType,
      widthCm: entry.widthCm,
      unit: 'metre',
      hsn: entry.hsn,
      gstRate: entry.gstRate,
      supplier: supplier._id,
      supplierName: supplier.name,
      costPerMetre: entry.costPerMetre,
      sellingPricePerMetre: entry.sellingPricePerMetre,
      reorderLevel: entry.reorderLevel,
      pattern: entry.pattern,
      notes: index === 0 ? 'House cloth — reserve for bespoke jackets.' : '',
      active: true,
    });
    fabrics.push(fabric);
    for (const [rollIndex, roll] of entry.rolls.entries()) {
      const receivedAt = daysAgo(120 - index * 9 - rollIndex * 3, 10, 30);
      const rollDoc = await FabricRoll.create({
        rollNumber: roll.rollNumber,
        fabric: fabric._id,
        fabricSnapshot: {
          code: fabric.code,
          name: fabric.name,
          color: fabric.color,
          composition: fabric.composition,
          unit: fabric.unit,
        },
        lotNumber: roll.lotNumber,
        supplier: supplier._id,
        supplierName: supplier.name,
        purchasedQty: roll.quantity,
        availableQty: roll.available,
        reservedQty: roll.reserved,
        issuedQty: roll.issued,
        consumedQty: roll.consumed,
        wastageQty: roll.wastage,
        returnedQty: 0,
        costPerMetre: entry.costPerMetre,
        receivedAt,
        status: 'open',
        notes: '',
        createdBy: ctx.byRole.inventory._id,
        createdAt: receivedAt,
        updatedAt: receivedAt,
      });
      rolls.push({ doc: rollDoc, fabric });
      await FabricMovement.create({
        fabric: fabric._id,
        roll: rollDoc._id,
        rollNumber: rollDoc.rollNumber,
        fabricName: fabric.name,
        type: 'purchase',
        quantity: roll.quantity,
        balanceAvailable: roll.quantity,
        balanceReserved: 0,
        notes: `Received with lot ${roll.lotNumber}`,
        createdBy: ctx.byRole.inventory._id,
        createdByName: ctx.byRole.inventory.name,
        createdAt: receivedAt,
      });
      if (roll.reserved > 0) {
        await FabricMovement.create({
          fabric: fabric._id,
          roll: rollDoc._id,
          rollNumber: rollDoc.rollNumber,
          fabricName: fabric.name,
          type: 'reservation',
          quantity: roll.reserved,
          balanceAvailable: roll.available,
          balanceReserved: roll.reserved,
          notes: 'Reserved against bespoke commissions',
          createdBy: ctx.byRole.inventory._id,
          createdByName: ctx.byRole.inventory.name,
          createdAt: daysAgo(30 - index, 11, 20),
        });
      }
      if (roll.issued > 0) {
        await FabricMovement.create({
          fabric: fabric._id,
          roll: rollDoc._id,
          rollNumber: rollDoc.rollNumber,
          fabricName: fabric.name,
          type: 'issue',
          quantity: roll.issued,
          balanceAvailable: roll.available,
          balanceReserved: roll.reserved,
          notes: 'Issued to the atelier floor',
          createdBy: ctx.byRole.inventory._id,
          createdByName: ctx.byRole.inventory.name,
          createdAt: daysAgo(22 - index, 12, 10),
        });
      }
      if (roll.consumed > 0) {
        await FabricMovement.create({
          fabric: fabric._id,
          roll: rollDoc._id,
          rollNumber: rollDoc.rollNumber,
          fabricName: fabric.name,
          type: 'consumption',
          quantity: roll.consumed,
          balanceAvailable: roll.available,
          balanceReserved: roll.reserved,
          notes: 'Reconciled to finished garments',
          createdBy: ctx.byRole.inventory._id,
          createdByName: ctx.byRole.inventory.name,
          createdAt: daysAgo(14 - index, 16, 0),
        });
      }
    }
  }
  return { fabrics, rolls };
}

async function seedMeasurements(ctx) {
  const profiles = new Map();
  for (const [clientIndex, customer] of ctx.customers.entries()) {
    const garments = ['Shirt', 'Blazer', 'Trouser'];
    for (const [garmentIndex, garmentType] of garments.entries()) {
      const firstDate = daysAgo(115 - clientIndex * 4 - garmentIndex, 12, 15);
      const values = variation(measurementValues[garmentType], (clientIndex % 5) - 2);
      const versionOne = {
        version: 1,
        unit: 'inch',
        values,
        fitPreference: pick(['Classic', 'Soft tailoring', 'Clean and close', 'Relaxed']),
        notes: clientIndex % 2 === 0 ? 'House block adjusted at the shoulder.' : '',
        recordedAt: firstDate,
        recordedBy: ctx.byRole.sales._id,
        recordedByName: ctx.byRole.sales.name,
      };
      const versions = [versionOne];
      if ((clientIndex + garmentIndex) % 4 === 0) {
        const secondDate = daysAgo(32 - clientIndex, 15, 20);
        versions.push({
          version: 2,
          unit: 'inch',
          values: variation(values, 1),
          fitPreference: 'Classic',
          notes: 'Annual review — no structural change. Sleeve refined by 0.2".',
          recordedAt: secondDate,
          recordedBy: ctx.byRole.manager._id,
          recordedByName: ctx.byRole.manager.name,
        });
      }
      const profile = await MeasurementProfile.create({
        customer: customer._id,
        garmentType,
        currentVersion: versions.length,
        versions,
        createdAt: firstDate,
        updatedAt: firstDate,
      });
      profiles.set(`${customer.code}:${garmentType}`, profile);
    }
  }
  return profiles;
}

async function seedOrders(ctx, profiles, fabrics, rolls) {
  const tailorsByCode = new Map(ctx.tailors.map((tailor) => [tailor.code, tailor]));
  const fabricByCode = new Map(fabrics.map((fabric) => [fabric.code, fabric]));
  const rollByNumber = new Map(rolls.map((entry) => [entry.doc.rollNumber, entry]));
  const customerByCode = new Map(ctx.customers.map((customer) => [customer.code, customer]));
  const orders = [];
  const jobCards = [];
  const payments = [];
  const fabricMovements = [];

  for (const plan of tailorOrderPlan) {
    const customer = customerByCode.get(plan.customerCode);
    const profile = profiles.get(`${plan.customerCode}:${plan.garmentType}`);
    if (!profile) throw new Error(`Missing measurement profile for ${plan.customerCode} ${plan.garmentType}`);
    const version = profile.versions[profile.versions.length - 1];
    const tailor = plan.tailorCode ? tailorsByCode.get(plan.tailorCode) : null;
    const bookingDate = daysAgo(plan.bookingDaysAgo, 12, 10);
    const deliveryDate = plan.deliveryOffset >= 0 ? daysAhead(plan.deliveryOffset, 18, 0) : daysAgo(-plan.deliveryOffset, 18, 0);
    const discountPercent = plan.customerCode === 'ATL-C0011' ? 5 : plan.customerCode === 'ATL-C0010' ? 8 : 0;
    const total = plan.price - Math.round((plan.price * discountPercent) / 100);
    const advanceAmount = Math.round((total * Math.min(plan.paidRatio, 0.5)) / 100) * 100;
    const paid = plan.paidRatio >= 1 ? total : plan.paidRatio > 0.5 ? Math.round((total * plan.paidRatio) / 100) * 100 : advanceAmount;
    const balance = total - paid;
    const sequenceNumber = sequence(ctx.sequences, 'tailoringOrder', 4);
    const orderNumber = `ATL/ORD/${financialYear()}/${sequenceNumber}`;
    const jobNumber = `ATL/JOB/${financialYear()}/${sequenceNumber}`;

    let fabricMeta = {};
    if (plan.fabricCode && plan.rollNumber) {
      const rollEntry = rollByNumber.get(plan.rollNumber);
      const fabricDoc = fabricByCode.get(plan.fabricCode);
      if (rollEntry && fabricDoc) {
        fabricMeta = {
          fabric: fabricDoc._id,
          roll: rollEntry.doc._id,
          name: fabricDoc.name,
          color: fabricDoc.color,
          rollNumber: rollEntry.doc.rollNumber,
          reservedMeters: plan.reserved || 0,
          issuedMeters: plan.issued || 0,
          consumedMeters: plan.consumed || 0,
          wastageMeters: plan.wastage || 0,
        };
      }
    }

    const order = await TailoringOrder.create({
      orderNumber,
      customer: customer._id,
      customerSnapshot: {
        code: customer.code,
        name: customer.name,
        mobile: customer.mobile,
        email: customer.email,
        gstin: customer.gstin,
        address: customer.address,
      },
      garmentType: plan.garmentType,
      style: {
        name: plan.style.name,
        description: plan.style.description,
        collar: plan.style.collar || '',
        lapel: plan.style.lapel || '',
        monogram: plan.style.monogram || '',
        notes: plan.style.notes || '',
      },
      quantity: plan.quantity,
      measurementProfile: profile._id,
      measurementVersion: version.version,
      measurementSnapshot: {
        garmentType: profile.garmentType,
        version: version.version,
        unit: version.unit,
        values: version.values,
        fitPreference: version.fitPreference,
        notes: version.notes,
        recordedAt: version.recordedAt,
        recordedByName: version.recordedByName,
      },
      fabric: fabricMeta,
      price: plan.price,
      discountPercent,
      discountAmount: plan.price - total,
      total,
      advance: advanceAmount,
      paid,
      balance,
      bookingDate,
      deliveryDate,
      instructions: plan.style.notes,
      priority: plan.priority,
      status: plan.status,
      tailorName: tailor?.name || 'Atelier queue',
      deliveredAt: plan.status === 'delivered' ? deliveryDate : null,
      cancelledAt: plan.status === 'cancelled' ? daysAgo(36, 16, 0) : null,
      cancellationReason: plan.cancellationReason || '',
      createdBy: plan.customerCode === 'ATL-C0010' ? ctx.byRole.manager._id : ctx.byRole.sales._id,
      createdByName: plan.customerCode === 'ATL-C0010' ? ctx.byRole.manager.name : ctx.byRole.sales.name,
      createdAt: bookingDate,
      updatedAt: bookingDate,
    });

    const chain = stageChains[plan.status];
    const stageEntries = chain.map((stage, index) => {
      const isLast = index === chain.length - 1;
      const enteredAt =
        stage === 'delivered'
          ? deliveryDate
          : isLast
            ? addDays(bookingDate, Math.min(19, index * 4))
            : addDays(bookingDate, index * 4);
      return {
        key: stage,
        label: getStage(stage)?.label || stage,
        enteredAt: enteredAt > new Date() ? new Date(Date.now() - (chain.length - index) * 3600000) : enteredAt,
        enteredBy: stage === 'booked' ? ctx.byRole.manager._id : stage === 'delivered' ? ctx.byRole.owner._id : ctx.tailorUser._id,
        enteredByName: stage === 'booked' ? ctx.byRole.manager.name : stage === 'delivered' ? ctx.byRole.owner.name : ctx.tailorUser.name,
        notes:
          stage === 'trial'
            ? plan.fittingNotes || 'Trial held at the atelier.'
            : stage === 'alteration'
              ? 'Fitting notes actioned by the atelier.'
              : stage === 'quality_check'
                ? plan.qualityNotes || 'House quality inspection.'
                : '',
        rework: stage === 'alteration',
      };
    });
    if (plan.status === 'ready' && stageEntries.length) {
      stageEntries[stageEntries.length - 1].enteredAt = daysAgo(1, 17, 0);
    }
    const jobCard = await JobCard.create({
      jobNumber,
      tailoringOrder: order._id,
      orderNumber,
      customerName: customer.name,
      garmentType: plan.garmentType,
      tailor: tailor?._id || null,
      tailorName: tailor?.name || 'Unassigned',
      currentStage: plan.status,
      status: plan.status === 'delivered' ? 'completed' : plan.status === 'cancelled' ? 'cancelled' : 'active',
      priority: plan.priority,
      dueDate: deliveryDate,
      trialDate: plan.trialInDays !== undefined ? daysAhead(plan.trialInDays, 16, 30) : null,
      fittingNotes: plan.fittingNotes || '',
      qualityNotes: plan.qualityNotes || '',
      stages: stageEntries,
      createdBy: ctx.byRole.manager._id,
      createdAt: bookingDate,
      updatedAt: stageEntries[stageEntries.length - 1]?.enteredAt || bookingDate,
    });
    order.jobCard = jobCard._id;
    await order.save();
    orders.push(order);
    jobCards.push(jobCard);

    if (paid > 0) {
      const advance = Math.min(paid, advanceAmount);
      if (advance > 0) {
        const receiptNumber = `ATL/RCPT/${financialYear()}/${sequence(ctx.sequences, 'receipt', 5)}`;
        const payment = await Payment.create({
          receiptNumber,
          type: 'tailoring_advance',
          amount: advance,
          method: pick(['upi', 'card', 'bank_transfer']),
          reference: `ADV-${sequenceNumber}-${randInt(10, 99)}`,
          date: bookingDate,
          customer: customer._id,
          customerName: customer.name,
          tailoringOrder: order._id,
          orderNumber,
          notes: 'Advance collected with bespoke commission',
          createdBy: ctx.byRole.sales._id,
          createdByName: ctx.byRole.sales.name,
          createdAt: bookingDate,
        });
        payments.push(payment);
      }
      const remaining = paid - advance;
      if (remaining > 0) {
        const paidDate =
          plan.status === 'delivered'
            ? addDays(deliveryDate, -1)
            : plan.status === 'ready'
              ? daysAgo(1, 15, 10)
              : daysAgo(Math.min(plan.bookingDaysAgo - 3, 8), 15, 45);
        const receiptNumber = `ATL/RCPT/${financialYear()}/${sequence(ctx.sequences, 'receipt', 5)}`;
        const payment = await Payment.create({
          receiptNumber,
          type: 'tailoring_balance',
          amount: remaining,
          method: pick(['upi', 'card', 'cash']),
          reference: `BAL-${randInt(10000, 99999)}`,
          date: paidDate,
          customer: customer._id,
          customerName: customer.name,
          tailoringOrder: order._id,
          orderNumber,
          notes: 'Client collection against bespoke balance',
          createdBy: ctx.byRole.sales._id,
          createdByName: ctx.byRole.sales.name,
          createdAt: paidDate,
        });
        payments.push(payment);
      }
    }

    if (fabricMeta.roll) {
      const rollEntry = rollByNumber.get(plan.rollNumber);
      const movementBase = {
        fabric: fabricMeta.fabric,
        roll: fabricMeta.roll,
        rollNumber: rollEntry.doc.rollNumber,
        fabricName: fabricMeta.name,
        tailoringOrder: order._id,
        orderNumber,
        jobCard: jobCard._id,
        createdBy: ctx.byRole.inventory._id,
        createdByName: ctx.byRole.inventory.name,
      };
      if (fabricMeta.reservedMeters > 0) {
        fabricMovements.push({
          ...movementBase,
          type: 'reservation',
          quantity: fabricMeta.reservedMeters,
          balanceAvailable: rollEntry.doc.availableQty,
          balanceReserved: rollEntry.doc.reservedQty,
          notes: `Reserved for ${orderNumber}`,
          createdAt: addDays(bookingDate, 1),
        });
      }
      if (fabricMeta.issuedMeters > 0) {
        fabricMovements.push({
          ...movementBase,
          type: 'issue',
          quantity: fabricMeta.issuedMeters,
          balanceAvailable: rollEntry.doc.availableQty,
          balanceReserved: Math.max(0, rollEntry.doc.reservedQty - fabricMeta.issuedMeters),
          notes: 'Issued to the atelier',
          createdAt: addDays(bookingDate, 3),
        });
      }
      if (fabricMeta.consumedMeters > 0) {
        fabricMovements.push({
          ...movementBase,
          type: 'consumption',
          quantity: fabricMeta.consumedMeters,
          balanceAvailable: rollEntry.doc.availableQty,
          balanceReserved: Math.max(0, rollEntry.doc.reservedQty - fabricMeta.issuedMeters),
          notes: 'Consumed against the commission',
          createdAt: addDays(bookingDate, 12),
        });
      }
      if (fabricMeta.wastageMeters > 0) {
        fabricMovements.push({
          ...movementBase,
          type: 'wastage',
          quantity: fabricMeta.wastageMeters,
          balanceAvailable: rollEntry.doc.availableQty,
          balanceReserved: Math.max(0, rollEntry.doc.reservedQty - fabricMeta.issuedMeters),
          notes: 'Cutting wastage, reconciled',
          createdAt: addDays(bookingDate, 13),
        });
      }
    }
  }

  if (fabricMovements.length) await FabricMovement.insertMany(fabricMovements);
  return { orders, jobCards, payments };
}

async function seedAppointments(ctx, orders) {
  const orderByCustomer = new Map(orders.map((order) => [order.customerSnapshot.mobile, order]));
  const tailorByCode = new Map(ctx.tailors.map((tailor) => [tailor.code, tailor]));
  const plan = [
    { orderNumber: 'ATL-C0002', type: 'trial', inDays: 2, hour: 16, minute: 30, tailorCode: 'TLR-003', notes: 'Final shirt fitting; bring the brown suede loafers.' },
    { orderNumber: 'ATL-C0005', type: 'fitting', inDays: 6, hour: 12, minute: 0, tailorCode: 'TLR-001', notes: 'Jacket fitting with the wedding party palette.' },
    { orderNumber: 'ATL-C0001', type: 'fitting', inDays: 8, hour: 17, minute: 0, tailorCode: 'TLR-001', notes: 'Sleeve and waist check before finishing.' },
    { orderNumber: 'ATL-C0008', type: 'delivery', inDays: 1, hour: 13, minute: 15, tailorCode: 'TLR-002', notes: 'Final collection and press.' },
    { orderNumber: 'ATL-C0011', type: 'alteration', inDays: 1, hour: 11, minute: 0, tailorCode: 'TLR-002', notes: 'Second fitting after waist alteration.' },
    { orderNumber: 'ATL-C0004', type: 'trial', inDays: -7, hour: 15, minute: 30, tailorCode: 'TLR-002', status: 'completed', notes: 'Trial completed; sleeve pitch approved.' },
    { orderNumber: 'ATL-C0006', type: 'fitting', inDays: -12, hour: 14, minute: 0, tailorCode: 'TLR-001', status: 'completed', notes: 'Trouser hem approved for turn-up.' },
  ];
  const userByMobile = new Map(ctx.customers.map((customer) => [customer.code, customer]));
  const appointments = [];
  for (const item of plan) {
    const customer = userByMobile.get(item.orderNumber);
    if (!customer) continue;
    const order = orderByCustomer.get(customer.mobile);
    if (!order) continue;
    const tailor = tailorByCode.get(item.tailorCode);
    const scheduledAt = item.inDays >= 0 ? daysAhead(item.inDays, item.hour, item.minute) : daysAgo(-item.inDays, item.hour, item.minute);
    const appointment = await Appointment.create({
      appointmentNumber: `ATL/APT/${new Date().getFullYear()}/${sequence(ctx.sequences, 'appointment', 4)}`,
      customer: customer._id,
      customerName: customer.name,
      tailoringOrder: order._id,
      orderNumber: order.orderNumber,
      type: item.type,
      scheduledAt,
      durationMinutes: item.type === 'delivery' ? 30 : 45,
      tailor: tailor?._id || null,
      tailorName: tailor?.name || '',
      status: item.status || 'scheduled',
      notes: item.notes,
      fittingNotes: item.status === 'completed' ? 'Fitting completed. Adjustments recorded on the job card.' : '',
      createdBy: ctx.byRole.sales._id,
      createdByName: ctx.byRole.sales.name,
      createdAt: daysAgo(5, 10, 0),
    });
    appointments.push(appointment);
    if (item.status !== 'completed') {
      await JobCard.updateOne({ tailoringOrder: order._id }, { trialDate: scheduledAt });
    }
  }
  return appointments;
}

export async function seedAtelier(ctx) {
  const { fabrics, rolls } = await seedFabrics(ctx);
  const profiles = await seedMeasurements(ctx);
  const { orders, jobCards, payments } = await seedOrders(ctx, profiles, fabrics, rolls);
  const appointments = await seedAppointments(ctx, orders);
  ctx.fabrics = fabrics;
  ctx.fabricRolls = rolls.map((entry) => entry.doc);
  ctx.measurementProfiles = profiles;
  ctx.tailoringOrders = orders;
  ctx.jobCards = jobCards;
  ctx.atelierPayments = payments;
  ctx.appointments = appointments;
  ctx.atelierStats = {
    fabrics: fabrics.length,
    rolls: rolls.length,
    measurementProfiles: profiles.size,
    tailoringOrders: orders.length,
    jobCards: jobCards.length,
    appointments: appointments.length,
  };
}
