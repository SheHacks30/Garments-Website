import mongoose from 'mongoose';
import Product from '../models/Product.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import GoodsReceipt from '../models/GoodsReceipt.js';
import Invoice from '../models/Invoice.js';
import SalesReturn from '../models/SalesReturn.js';
import Payment from '../models/Payment.js';
import InventoryMovement from '../models/InventoryMovement.js';
import { products as productCatalogue } from './catalogue.js';
import { calculateInvoice } from '../services/pricing.service.js';
import { settleReturn } from '../services/return-ledger.service.js';
import { rupeesInWords } from '../utils/number-words.js';
import {
  addDays,
  atTime,
  chance,
  computeTaxContext,
  daysAgo,
  financialYear,
  pick,
  randInt,
  sequence,
  slugify,
} from './support.js';

const variantLabel = (variant) => `${variant.size} / ${variant.color}`;
const stockKey = (productCode, sku) => `${productCode}::${sku}`;

const productImages = {
  'SH-OXF-001': '/images/products/oxford.jpg',
  'SH-POP-002': '/images/products/midnight-shirt.jpg',
  'SH-SLK-003': '/images/products/champagne-shirt.jpg',
  'BZ-GRA-101': '/images/products/graphite-blazer.jpg',
  'BZ-CML-102': '/images/products/camel-blazer.jpg',
  'BZ-IVR-103': '/images/products/ivory-jacket.jpg',
  'TR-WOL-201': '/images/products/pleated-trouser.jpg',
  'TR-LIN-202': '/images/products/stone-trouser.jpg',
  'AC-SLK-301': '/images/products/pocket-square.jpg',
};

function buildProducts(ctx) {
  let barcode = 8900000000000;
  return productCatalogue.map((entry) => {
    const variants = entry.variants.map((variant) => {
      barcode += 1;
      const sku = `${entry.code}-${slugify(variant.size)}-${slugify(variant.color)}`.toUpperCase();
      return {
        sku,
        barcode: String(barcode),
        size: variant.size,
        color: variant.color,
        colorHex: variant.colorHex,
        purchasePrice: variant.purchasePrice,
        sellingPrice: variant.sellingPrice,
        mrp: variant.mrp,
        stock: variant.stock,
        reorderLevel: Math.max(2, Math.ceil(variant.stock * 0.35)),
        active: true,
      };
    });
    return {
      code: entry.code,
      name: entry.name,
      slug: slugify(`${entry.name}-${entry.code}-${Date.now()}`),
      productType: entry.productType,
      category: entry.category,
      brand: entry.brand,
      description: entry.description,
      story: entry.story,
      hsn: entry.hsn,
      gstRate: entry.gstRate,
      unit: 'piece',
      images: productImages[entry.code] ? [productImages[entry.code]] : [],
      visual: entry.visual,
      variants,
      active: true,
      featured: Boolean(entry.featured),
      tags: entry.tags || [],
      createdBy: ctx.byRole.inventory._id,
      updatedBy: ctx.byRole.owner._id,
    };
  });
}

function buildPurchaseDrafts(products, ctx) {
  const productMap = new Map(products.map((product) => [product.code, product]));
  const specs = [
    {
      supplierCode: 'SUP-001',
      orderDate: daysAgo(88, 10, 0),
      expectedDate: daysAgo(82, 10, 0),
      receivedDate: daysAgo(84, 16, 0),
      notes: 'Replenishment for the winter shirting table.',
      lines: [
        { productCode: 'SH-OXF-001', skuSuffix: 'M-POWDER-BLUE', quantity: 12, receive: 12 },
        { productCode: 'SH-POP-002', skuSuffix: 'L-MIDNIGHT', quantity: 8, receive: 8 },
        { productCode: 'TR-WOL-201', skuSuffix: '32-CHARCOAL', quantity: 5, receive: 5 },
      ],
    },
    {
      supplierCode: 'SUP-002',
      orderDate: daysAgo(56, 12, 0),
      expectedDate: daysAgo(45, 12, 0),
      receivedDate: daysAgo(48, 15, 0),
      notes: 'Jacketing for the December commission book.',
      lines: [
        { productCode: 'BZ-CML-102', skuSuffix: '38-CAMEL', quantity: 4, receive: 3 },
        { productCode: 'BZ-GRA-101', skuSuffix: '42-GRAPHITE', quantity: 4, receive: 0 },
      ],
    },
    {
      supplierCode: 'SUP-003',
      orderDate: daysAgo(16, 9, 30),
      expectedDate: daysAgo(-4, 12, 0),
      receivedDate: null,
      notes: 'Trims and pocket squares for festive gifting.',
      lines: [
        { productCode: 'AC-SLK-301', skuSuffix: 'ONE-SIZE-FOREST', quantity: 10, receive: 0 },
        { productCode: 'SH-SLK-003', skuSuffix: 'M-CHAMPAGNE', quantity: 4, receive: 0 },
      ],
    },
    {
      supplierCode: 'SUP-001',
      orderDate: daysAgo(7, 14, 0),
      expectedDate: daysAgo(-8, 12, 0),
      receivedDate: null,
      notes: 'Spring linen preview — hold for Tuesday delivery.',
      lines: [
        { productCode: 'TR-LIN-202', skuSuffix: '32-STONE', quantity: 8, receive: 0 },
        { productCode: 'SH-OXF-001', skuSuffix: 'L-IVORY', quantity: 6, receive: 0 },
      ],
    },
  ];

  return specs.map((spec, index) => {
    const supplier = ctx.supplierByCode.get(spec.supplierCode);
    const items = spec.lines.map((line) => {
      const product = productMap.get(line.productCode);
      const variant = product.variants.find((entry) => entry.sku.endsWith(line.skuSuffix));
      if (!variant) throw new Error(`Seed variant not found for purchase line ${line.productCode} ${line.skuSuffix}`);
      return {
        _id: new mongoose.Types.ObjectId(),
        product: product._id,
        variantId: variant._id,
        sku: variant.sku,
        name: product.name,
        size: variant.size,
        color: variant.color,
        quantity: line.quantity,
        receivedQty: spec.receivedDate ? line.receive : 0,
        unitCost: variant.purchasePrice,
        lineTotal: line.quantity * variant.purchasePrice,
        receive: spec.receivedDate ? line.receive : 0,
      };
    });
    const receivedItems = items.filter((line) => line.receive > 0);
    const fullyReceived = items.length > 0 && items.every((line) => line.receivedQty >= line.quantity);
    const poNumber = `ATL/PO/${new Date().getFullYear()}/${sequence(ctx.sequences, 'purchaseOrder', 4)}`;
    const receiptId = receivedItems.length ? new mongoose.Types.ObjectId() : null;
    const grnNumber =
      receivedItems.length > 0
        ? `ATL/GRN/${new Date().getFullYear()}/${sequence(ctx.sequences, 'goodsReceipt', 4)}`
        : '';
    return {
      ...spec,
      supplier,
      items,
      receivedItems,
      fullyReceived,
      total: items.reduce((sum, line) => sum + line.lineTotal, 0),
      poNumber,
      receiptId,
      grnNumber,
      index,
    };
  });
}

function buildInvoiceDrafts(products, ctx) {
  const productMap = new Map(products.map((product) => [product.code, product]));
  const salesStaff = ctx.byRole.sales;
  const manager = ctx.byRole.manager;
  const owner = ctx.byRole.owner;
  const dates = [];
  for (let day = 0; day <= 115; day += 1) dates.push(day);

  const invoiceDates = [];
  // One or two bills a day across the most recent two weeks, then an editorial rhythm earlier.
  for (let day = 0; day <= 13; day += 1) {
    invoiceDates.push({ daysAgo: day, hour: 11 + (day % 7), minute: (day * 7) % 60 });
    if ([1, 4, 8, 11].includes(day)) invoiceDates.push({ daysAgo: day, hour: 17, minute: 20 });
  }
  [16, 18, 21, 24, 27, 29, 32, 35, 38, 41, 44, 48, 51, 54, 58, 62, 65, 69, 73, 77, 81, 85, 89, 94, 99, 104, 109].forEach(
    (day, index) => {
      invoiceDates.push({ daysAgo: day, hour: 11 + (index % 8), minute: (index * 11) % 60 });
    },
  );

  return invoiceDates.map((dateSpec, index) => {
    const date = daysAgo(dateSpec.daysAgo, dateSpec.hour, dateSpec.minute);
    const customer = chance(0.7) ? pick(ctx.customers) : null;
    const bulk = customer && ['ATL-C0003', 'ATL-C0010'].includes(customer.code);
    const lineCount = bulk ? 2 : randInt(1, 4);
    const chosen = [];
    const usedSkus = new Set();
    for (let line = 0; line < lineCount; line += 1) {
      let product;
      let variant;
      let attempts = 0;
      do {
        product = pick(products);
        variant = pick(product.variants);
        attempts += 1;
      } while ((usedSkus.has(variant.sku) || !variant.active) && attempts < 20);
      if (usedSkus.has(variant.sku)) continue;
      usedSkus.add(variant.sku);
      const quantity = bulk ? randInt(2, 3) : chance(0.13) ? 2 : 1;
      chosen.push({ product, variant, quantity });
    }
    const discountPercent = index % 17 === 0 ? 10 : index % 9 === 0 ? 5 : 0;
    const creator = discountPercent > 5 ? owner : index % 7 === 0 ? manager : salesStaff;
    const calc = calculateInvoice({
      items: chosen.map(({ product, variant, quantity }) => ({
        unitPrice: variant.sellingPrice,
        quantity,
        taxRate: product.gstRate,
      })),
      discountPercent,
      settings: ctx.settings,
      customer,
    });
    const taxContext = computeTaxContext(ctx.settings, customer);
    const paidRatio = customer ? pick([1, 1, 1, 0.5, 0.3, 0]) : 1;
    const paid = paidRatio === 1 ? calc.total : Math.floor((calc.total * paidRatio) / 100) * 100;
    const paymentModes = [];
    if (paid > 0) {
      if (paidRatio === 1 && chance(0.45) && paid > 200000) {
        const split = Math.round(paid * 0.6);
        paymentModes.push({ mode: 'card', amount: split, reference: `POS-${randInt(20000, 89999)}` });
        paymentModes.push({ mode: 'upi', amount: paid - split, reference: `UPI-${randInt(10000, 99999)}` });
      } else {
        paymentModes.push({
          mode: pick(['upi', 'card', 'cash', 'upi', 'cash']),
          amount: paid,
          reference: chance(0.6) ? `TXN-${randInt(100000, 999999)}` : '',
        });
      }
    }
    const invoiceId = new mongoose.Types.ObjectId();
    const invoiceNumber = `${ctx.settings.invoicePrefix}${sequence(ctx.sequences, 'invoice', 5)}`;
    const lines = chosen.map(({ product, variant, quantity }, lineIndex) => {
      const priced = calc.lines[lineIndex];
      return {
        _id: new mongoose.Types.ObjectId(),
        product: product._id,
        variantId: variant._id,
        sku: variant.sku,
        name: product.name,
        description: variantLabel(variant),
        size: variant.size,
        color: variant.color,
        hsn: product.hsn,
        quantity,
        unitPrice: variant.sellingPrice,
        mrp: variant.mrp,
        grossAmount: priced.grossAmount,
        discountAmount: priced.discountAmount,
        taxableValue: priced.taxableValue,
        taxRate: priced.taxRate,
        cgst: priced.cgst,
        sgst: priced.sgst,
        igst: priced.igst,
        lineTotal: priced.lineTotal,
      };
    });
    const balance = calc.total - paid;
    return {
      _id: invoiceId,
      invoiceNumber,
      invoiceDate: date,
      customer,
      customerSnapshot: customer
        ? {
            code: customer.code,
            name: customer.name,
            mobile: customer.mobile,
            email: customer.email,
            gstin: customer.gstin,
            stateCode: customer.address?.stateCode || '',
            address: customer.address,
          }
        : { code: 'WALK-IN', name: 'Walk-in Client', mobile: '', email: '', gstin: '', stateCode: '', address: {} },
      companySnapshot: {
        companyName: ctx.settings.companyName,
        legalName: ctx.settings.legalName,
        gstin: ctx.settings.gstin,
        phone: ctx.settings.phone,
        email: ctx.settings.email,
        address: ctx.settings.address,
        invoiceTerms: ctx.settings.invoiceTerms,
        invoiceFooter: ctx.settings.invoiceFooter,
      },
      placeOfSupply: taxContext.placeOfSupply,
      taxMode: taxContext.taxMode,
      items: lines,
      subtotal: calc.subtotal,
      discountPercent,
      discountTotal: calc.discountTotal,
      taxableValue: calc.taxableValue,
      taxTotal: calc.taxTotal,
      cgst: calc.cgst,
      sgst: calc.sgst,
      igst: calc.igst,
      roundOff: calc.roundOff,
      total: calc.total,
      paid,
      balance,
      paymentStatus: balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
      payments: paymentModes.map((payment) => ({ ...payment, at: addDays(date, 0) })),
      notes: chance(0.16) ? 'Complimentary hem finish requested.' : '',
      amountInWords: rupeesInWords(calc.total),
      status: 'posted',
      returnReferences: [],
      returnedAmount: 0,
      createdBy: creator._id,
      createdByName: creator.name,
      variantsForStock: chosen,
      refunds: [],
    };
  });
}

function buildReturnDrafts(invoices, ctx) {
  const eligible = invoices
    .filter((invoice) => invoice.customer && invoice.invoiceDate < daysAgo(18) && invoice.status === 'posted')
    .sort((a, b) => b.invoiceDate - a.invoiceDate)
    .slice(0, 3);
  const returns = [];
  eligible.slice(0, 2).forEach((invoice, index) => {
    const line = invoice.items.find((item) => item.quantity > 1) || invoice.items[0];
    if (!line) return;
    const quantity = 1;
    const ratio = quantity / line.quantity;
    const taxableValue = Math.round(line.taxableValue * ratio);
    const taxAmount = Math.round((line.cgst + line.sgst + line.igst) * ratio);
    const total = taxableValue + taxAmount;
    const creditNoteNumber = `${ctx.settings.creditNotePrefix}${sequence(ctx.sequences, 'creditNote', 5)}`;
    const returnedAt = atTime(addDays(invoice.invoiceDate, 6 + index * 3), 13, 15);
    const returnId = new mongoose.Types.ObjectId();
    const refundMethod = index === 0 ? 'upi' : 'cash';
    const settlement = settleReturn(invoice, total, refundMethod);
    const returnDoc = {
      _id: returnId,
      creditNoteNumber,
      invoice: invoice._id,
      invoiceNumber: invoice.invoiceNumber,
      customer: invoice.customer?._id || null,
      customerSnapshot: invoice.customerSnapshot,
      items: [
        {
          _id: new mongoose.Types.ObjectId(),
          invoiceItemId: line._id,
          product: line.product,
          variantId: line.variantId,
          sku: line.sku,
          name: line.name,
          size: line.size,
          color: line.color,
          quantity,
          unitPrice: line.unitPrice,
          taxableValue,
          taxAmount,
          total,
          condition: 'resellable',
          restock: true,
        },
      ],
      reason: index === 0 ? 'Shoulder line needed adjustment — returned unworn.' : 'Client changed selection after collection.',
      taxableValue,
      taxTotal: taxAmount,
      total,
      refundMethod,
      refundReference: `CN-REF-${randInt(1000, 9999)}`,
      refundAmount: settlement.refundAmount,
      status: 'completed',
      approvedBy: ctx.byRole.manager._id,
      approvedByName: ctx.byRole.manager.name,
      createdBy: ctx.byRole.manager._id,
      createdByName: ctx.byRole.manager.name,
      createdAt: returnedAt,
      updatedAt: returnedAt,
      lineForStock: { productId: line.product, variantId: line.variantId, quantity },
    };
    invoice.returnedAmount = settlement.returnedAmount;
    invoice.paid = settlement.paid;
    invoice.balance = settlement.balance;
    invoice.paymentStatus = settlement.paymentStatus;
    invoice.returnReferences.push(returnId);
    const allReturned = invoice.items.every((entry) => {
      if (String(entry._id) === String(line._id)) return quantity >= entry.quantity;
      return false;
    });
    invoice.status = allReturned ? 'returned' : 'partially_returned';
    invoice.returns = invoice.returns || [];
    invoice.returns.push(returnDoc);
    returns.push(returnDoc);
  });
  return returns;
}

export async function seedRetail(ctx) {
  const draftProducts = buildProducts(ctx);
  const products = await Product.create(draftProducts);
  ctx.products = products;

  const purchaseDrafts = buildPurchaseDrafts(products, ctx);
  const invoiceDrafts = buildInvoiceDrafts(products, ctx);
  const returnDrafts = buildReturnDrafts(invoiceDrafts, ctx);

  const variantRecords = new Map();
  products.forEach((product) => {
    product.variants.forEach((variant) => {
      variantRecords.set(stockKey(product.code, variant.sku), {
        product,
        variant,
        target: variant.stock,
        sold: 0,
        returned: 0,
        received: 0,
        balance: variant.stock,
      });
    });
  });

  invoiceDrafts.forEach((invoice) => {
    invoice.variantsForStock.forEach(({ product, variant, quantity }) => {
      const record = variantRecords.get(stockKey(product.code, variant.sku));
      record.sold += quantity;
    });
  });
  returnDrafts.forEach((entry) => {
    const record = variantRecords.get(stockKey(
      products.find((product) => String(product._id) === String(entry.lineForStock.productId))?.code,
      products
        .flatMap((product) => product.variants)
        .find((variant) => String(variant._id) === String(entry.lineForStock.variantId))?.sku,
    ));
    if (record) record.returned += entry.lineForStock.quantity;
  });
  purchaseDrafts.forEach((po) => {
    po.receivedItems.forEach((line) => {
      const product = products.find((entry) => String(entry._id) === String(line.product));
      const variant = product?.variants.find((entry) => String(entry._id) === String(line.variantId));
      if (!product || !variant) return;
      const record = variantRecords.get(stockKey(product.code, variant.sku));
      if (record) record.received += line.receive;
    });
  });

  const events = [];
  purchaseDrafts.forEach((po) => {
    const productById = new Map(products.map((product) => [String(product._id), product]));
    po.receivedItems.forEach((line) => {
      const product = productById.get(String(line.product));
      const variant = product.variants.find((entry) => String(entry._id) === String(line.variantId));
      events.push({
        date: po.receivedDate,
        type: 'receipt',
        product,
        variant,
        quantity: line.receive,
        referenceType: 'GoodsReceipt',
        referenceId: po.receiptId,
        referenceNumber: po.grnNumber,
        note: `Received against ${po.poNumber}`,
        createdBy: ctx.byRole.inventory._id,
        createdByName: ctx.byRole.inventory.name,
        unitCost: line.unitCost,
      });
    });
  });

  invoiceDrafts.forEach((invoice) => {
    invoice.variantsForStock.forEach(({ product, variant, quantity }, index) => {
      events.push({
        date: new Date(invoice.invoiceDate.getTime() + index * 60 * 1000),
        type: 'sale',
        invoice,
        product,
        variant,
        quantity,
        referenceType: 'Invoice',
        referenceId: invoice._id,
        referenceNumber: invoice.invoiceNumber,
        note: 'Ready-made retail sale',
        createdBy: invoice.createdBy,
        createdByName: invoice.createdByName,
        unitCost: variant.purchasePrice,
      });
    });
  });

  returnDrafts.forEach((entry) => {
    const invoice = invoiceDrafts.find((row) => String(row._id) === String(entry.invoice));
    const line = invoice.items.find((item) => String(item._id) === String(entry.items[0].invoiceItemId));
    const product = products.find((row) => String(row._id) === String(line.product));
    const variant = product.variants.find((row) => String(row._id) === String(line.variantId));
    events.push({
      date: entry.createdAt,
      type: 'return',
      invoice,
      product,
      variant,
      quantity: entry.lineForStock.quantity,
      referenceType: 'SalesReturn',
      referenceId: entry._id,
      referenceNumber: entry.creditNoteNumber,
      note: `Sale return · ${entry.reason}`,
      createdBy: ctx.byRole.manager._id,
      createdByName: ctx.byRole.manager.name,
      unitCost: variant.purchasePrice,
    });
  });

  // Opening stock makes the present-day stock land on the catalogue target after all historical movements.
  variantRecords.forEach((record) => {
    record.opening = record.target - record.received + record.sold - record.returned;
    if (record.opening < 0) {
      // A rare fast-moving size can briefly need a deeper opening position.
      record.opening = Math.max(record.target, record.sold + record.received + 4);
    }
    record.balance = record.opening;
  });

  const stockMap = new Map();
  variantRecords.forEach((record, key) => stockMap.set(key, record));
  const openingDate = daysAgo(125, 9, 0);
  const movements = [];
  variantRecords.forEach((record) => {
    movements.push({
      product: record.product._id,
      variantId: record.variant._id,
      sku: record.variant.sku,
      productName: record.product.name,
      variantLabel: variantLabel(record.variant),
      type: 'opening',
      quantity: record.opening,
      balanceAfter: record.opening,
      unitCost: record.variant.purchasePrice,
      referenceType: null,
      referenceId: null,
      referenceNumber: null,
      note: 'Opening stock — House migration',
      createdBy: ctx.byRole.owner._id,
      createdByName: ctx.byRole.owner.name,
      createdAt: openingDate,
    });
  });

  events
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .forEach((event) => {
      const record = stockMap.get(stockKey(event.product.code, event.variant.sku));
      const delta = event.type === 'receipt' || event.type === 'return' ? event.quantity : -event.quantity;
      record.balance += delta;
      movements.push({
        product: event.product._id,
        variantId: event.variant._id,
        sku: event.variant.sku,
        productName: event.product.name,
        variantLabel: variantLabel(event.variant),
        type: event.type === 'receipt' ? 'purchase_receipt' : event.type === 'return' ? 'sale_return' : 'sale',
        quantity: delta,
        balanceAfter: record.balance,
        unitCost: event.unitCost,
        referenceType: event.referenceType,
        referenceId: event.referenceId,
        referenceNumber: event.referenceNumber,
        note: event.note,
        createdBy: event.createdBy,
        createdByName: event.createdByName,
        createdAt: event.date,
      });
    });

  // Persist target stock using the ledger-calculated closing balances.
  for (const product of products) {
    product.variants.forEach((variant) => {
      const record = stockMap.get(stockKey(product.code, variant.sku));
      variant.stock = Math.max(0, record.balance);
    });
    await product.save();
  }

  if (movements.length) await InventoryMovement.insertMany(movements);

  const purchaseOrders = [];
  const receipts = [];
  for (const po of purchaseDrafts) {
    const supplierSnapshot = {
      code: po.supplier.code,
      name: po.supplier.name,
      gstin: po.supplier.gstin,
      mobile: po.supplier.mobile,
      email: po.supplier.email,
      address: po.supplier.address,
      state: po.supplier.state,
    };
    const poDoc = await PurchaseOrder.create({
      poNumber: po.poNumber,
      supplier: po.supplier._id,
      supplierSnapshot,
      orderDate: po.orderDate,
      expectedDate: po.expectedDate,
      items: po.items.map(({ receive, ...line }) => line),
      subtotal: po.total,
      taxTotal: 0,
      total: po.total,
      status: po.receivedItems.length === 0 ? 'ordered' : po.fullyReceived ? 'received' : 'partial',
      notes: po.notes,
      receivedAt: po.receivedItems.length ? po.receivedDate : null,
      receivedBy: po.receivedItems.length ? ctx.byRole.inventory._id : null,
      receivedByName: po.receivedItems.length ? ctx.byRole.inventory.name : '',
      createdBy: ctx.byRole.inventory._id,
      createdByName: ctx.byRole.inventory.name,
      createdAt: po.orderDate,
      updatedAt: po.orderDate,
    });
    purchaseOrders.push(poDoc);
    if (po.receivedItems.length) {
      const receipt = await GoodsReceipt.create({
        _id: po.receiptId,
        grnNumber: po.grnNumber,
        purchaseOrder: poDoc._id,
        poNumber: po.poNumber,
        supplier: po.supplier._id,
        supplierName: po.supplier.name,
        items: po.receivedItems.map((line) => ({
          purchaseOrderLineId: line._id,
          product: line.product,
          variantId: line.variantId,
          sku: line.sku,
          name: line.name,
          quantity: line.receive,
          unitCost: line.unitCost,
        })),
        receivedBy: ctx.byRole.inventory._id,
        receivedByName: ctx.byRole.inventory.name,
        receivedAt: po.receivedDate,
        notes: 'Received in full, checked against nettle quality standards.',
        createdAt: po.receivedDate,
        updatedAt: po.receivedDate,
      });
      receipts.push(receipt);
    }
  }

  const invoices = [];
  const payments = [];
  const salesReturns = [];
  for (const draft of invoiceDrafts) {
    const returns = draft.returns || [];
    const status = draft.status;
    const invoice = await Invoice.create({
      _id: draft._id,
      invoiceNumber: draft.invoiceNumber,
      invoiceDate: draft.invoiceDate,
      customer: draft.customer?._id || null,
      customerSnapshot: draft.customerSnapshot,
      companySnapshot: draft.companySnapshot,
      placeOfSupply: draft.placeOfSupply,
      taxMode: draft.taxMode,
      items: draft.items,
      subtotal: draft.subtotal,
      discountPercent: draft.discountPercent,
      discountTotal: draft.discountTotal,
      taxableValue: draft.taxableValue,
      taxTotal: draft.taxTotal,
      cgst: draft.cgst,
      sgst: draft.sgst,
      igst: draft.igst,
      roundOff: draft.roundOff,
      total: draft.total,
      paid: draft.paid,
      balance: draft.balance,
      paymentStatus: draft.paymentStatus,
      payments: draft.payments,
      notes: draft.notes,
      amountInWords: draft.amountInWords,
      status,
      returnReferences: draft.returnReferences,
      returnedAmount: draft.returnedAmount,
      idempotencyKey: `seed-${draft.invoiceNumber.replaceAll('/', '-')}`,
      createdBy: draft.createdBy,
      createdByName: draft.createdByName,
      createdAt: draft.invoiceDate,
      updatedAt: draft.invoiceDate,
    });
    invoices.push(invoice);

    for (const payment of draft.payments) {
      if (payment.amount <= 0) continue;
      const receiptNumber = `ATL/RCPT/${financialYear()}/${sequence(ctx.sequences, 'receipt', 5)}`;
      const paymentDoc = await Payment.create({
        receiptNumber,
        type: 'customer_receipt',
        amount: payment.amount,
        method: payment.mode,
        reference: payment.reference,
        date: new Date(new Date(draft.invoiceDate).getTime() + 15 * 60 * 1000),
        customer: draft.customer?._id || null,
        customerName: draft.customer?.name || 'Walk-in Client',
        invoice: draft._id,
        invoiceNumber: draft.invoiceNumber,
        notes: `Payment for ${draft.invoiceNumber}`,
        createdBy: draft.createdBy,
        createdByName: draft.createdByName,
        createdAt: new Date(new Date(draft.invoiceDate).getTime() + 15 * 60 * 1000),
      });
      payments.push(paymentDoc);
    }

    for (const ret of returns) {
      const returnDoc = await SalesReturn.create({ ...ret, lineForStock: undefined });
      salesReturns.push(returnDoc);
      if (ret.refundMethod !== 'store_credit' && Number(ret.refundAmount) > 0) {
        const refundNumber = `ATL/REF/${financialYear()}/${sequence(ctx.sequences, 'refund', 5)}`;
        const refund = await Payment.create({
          receiptNumber: refundNumber,
          type: 'refund',
          amount: -ret.refundAmount,
          method: ret.refundMethod,
          reference: ret.refundReference,
          date: ret.createdAt,
          customer: ret.customer,
          customerName: ret.customerSnapshot?.name,
          invoice: draft._id,
          invoiceNumber: draft.invoiceNumber,
          salesReturn: returnDoc._id,
          notes: ret.reason,
          createdBy: ctx.byRole.manager._id,
          createdByName: ctx.byRole.manager.name,
          createdAt: ret.createdAt,
        });
        payments.push(refund);
      }
    }
  }

  ctx.invoices = invoices;
  ctx.purchaseOrders = purchaseOrders;
  ctx.goodsReceipts = receipts;
  ctx.retailPayments = payments;
  ctx.salesReturns = salesReturns;
  ctx.retailStats = {
    products: products.length,
    variants: products.reduce((sum, product) => sum + product.variants.length, 0),
    invoices: invoices.length,
    returns: salesReturns.length,
    purchaseOrders: purchaseOrders.length,
    receipts: receipts.length,
    inventoryMovements: movements.length,
  };
}
