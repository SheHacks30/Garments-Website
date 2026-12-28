import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronDown,
  CreditCard,
  Plus,
  ScanLine,
  Search,
  Shirt,
  ShoppingBag,
  Smartphone,
  Trash2,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { buildQuery, get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { money, titleCase } from '../lib/format';
import { Field, Modal, Spinner, StatusBadge } from '../components/ui';
import { productImage, productImagePosition } from '../lib/imagery';

const MODE_ICON = { cash: Banknote, upi: Smartphone, card: CreditCard, bank_transfer: Wallet };
const MODE_LABEL = { cash: 'Cash', upi: 'UPI', card: 'Card', bank_transfer: 'Bank transfer' };
const DEFAULT_MODES = ['cash', 'upi', 'card', 'bank_transfer'];

export default function POS() {
  const { user, has } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [scan, setScan] = useState('');
  const [category, setCategory] = useState('');
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [discount, setDiscount] = useState(0);
  const [quote, setQuote] = useState(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [payments, setPayments] = useState([{ mode: 'cash', amount: '', reference: '' }]);
  const [amountTouched, setAmountTouched] = useState(false);
  const [variantProduct, setVariantProduct] = useState(null);
  const [selectedVariant, setSelectedVariant] = useState('');
  const [variantQty, setVariantQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const idempotency = useRef(null);
  const preloaded = useRef(false);

  const { data: productsData, isLoading } = useQuery({
    queryKey: ['pos-products', search, category],
    queryFn: async () => (await get(`/products${buildQuery({ limit: 100, q: search, category })}`)).data,
    placeholderData: keepPreviousData,
  });

  const { data: customersData } = useQuery({
    queryKey: ['pos-clients', customerSearch],
    queryFn: async () => (await get(`/customers${buildQuery({ limit: 8, q: customerSearch })}`)).data,
    enabled: customerOpen,
    placeholderData: keepPreviousData,
  });

  const products = productsData?.items || [];
  const clients = customersData?.items || [];
  const categories = useMemo(() => [...new Set((productsData?.items || []).map((product) => product.category))], [productsData]);

  const cartPayload = useMemo(
    () => cart.map((line) => ({ productId: line.productId, variantId: line.variantId, quantity: line.quantity })),
    [cart],
  );

  useEffect(() => {
    if (!cartPayload.length) {
      setQuote(null);
      setQuoteError('');
      return undefined;
    }
    let live = true;
    setQuoteBusy(true);
    setQuoteError('');
    const timer = setTimeout(async () => {
      try {
        const { data } = await post('/invoices/quote', {
          customerId: customer?._id || null,
          items: cartPayload,
          discountPercent: Number(discount) || 0,
        });
        if (live) setQuote(data);
      } catch (error) {
        if (live) {
          setQuote(null);
          setQuoteError(error.message);
        }
      } finally {
        if (live) setQuoteBusy(false);
      }
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [cartPayload, customer, discount]);

  const paymentModes = quote?.paymentModes || DEFAULT_MODES;

  useEffect(() => {
    if (!quote) return;
    if (payments.length === 1 && !amountTouched) {
      setPayments((current) => [{ ...current[0], amount: (quote.total / 100).toFixed(2) }]);
    }
  }, [quote, payments.length, amountTouched]);

  const tendered = payments.reduce((sum, payment) => sum + Math.round(Number(payment.amount || 0) * 100), 0);
  const total = quote?.total || 0;
  const balance = total - tendered;
  const change = balance < 0 ? Math.abs(balance) : 0;

  const addProduct = (product, variant, quantity = 1) => {
    if (!variant || variant.stock <= 0) {
      toastError('This size is not on the floor');
      return;
    }
    setCart((current) => {
      const existing = current.find((line) => line.variantId === variant._id);
      if (existing) {
        return current.map((line) =>
          line.variantId === variant._id
            ? { ...line, quantity: Math.min(variant.stock, line.quantity + quantity) }
            : line,
        );
      }
      return [
        ...current,
        {
          productId: product._id,
          variantId: variant._id,
          name: product.name,
          code: product.code,
          size: variant.size,
          color: variant.color,
          colorHex: variant.colorHex,
          sku: variant.sku,
          unitPrice: variant.sellingPrice,
          availableStock: variant.stock,
          quantity,
          visual: product.visual,
          image: productImage(product),
        },
      ];
    });
    setVariantProduct(null);
    setSelectedVariant('');
    setVariantQty(1);
  };

  const openVariant = (product) => {
    const first = product.variants.find((variant) => variant.active !== false && variant.stock > 0);
    setVariantProduct(product);
    setSelectedVariant(first?._id || '');
    setVariantQty(1);
  };

  const setQuantity = (variantId, quantity) => {
    setCart((current) =>
      current.map((line) =>
        line.variantId === variantId
          ? { ...line, quantity: Math.max(1, Math.min(line.availableStock, quantity)) }
          : line,
      ),
    );
  };

  const removeLine = (variantId) => setCart((current) => current.filter((line) => line.variantId !== variantId));

  const scanCode = async (event) => {
    event.preventDefault();
    if (!scan.trim()) return;
    try {
      const { data } = await get(`/products/scan?code=${encodeURIComponent(scan.trim())}`);
      addProduct(data.product, data.variant);
      setScan('');
      success('Piece scanned', `${data.product.name} · ${data.variant.size}`);
    } catch (error) {
      toastError(error.message);
    }
  };

  const addPayment = () => {
    setPayments((current) => [...current, { mode: 'upi', amount: '', reference: '' }]);
    setAmountTouched(true);
  };

  const updatePayment = (index, key, value) => {
    setAmountTouched(true);
    setPayments((current) => current.map((payment, position) => (position === index ? { ...payment, [key]: value } : payment)));
  };

  const clearSale = () => {
    setCart([]);
    setCustomer(null);
    setDiscount(0);
    setPayments([{ mode: 'cash', amount: '', reference: '' }]);
    setAmountTouched(false);
    setQuote(null);
    setFormError('');
    idempotency.current = null;
  };

  const submit = async () => {
    setFormError('');
    if (!cart.length) {
      setFormError('Add at least one piece to the bill.');
      return;
    }
    if (!quote) {
      setFormError(quoteError || 'The bill is still being priced. Please wait a moment.');
      return;
    }
    if (!customer && tendered < total) {
      setFormError('A walk-in sale must be settled in full. Select a client to leave a balance.');
      return;
    }
    if (tendered > total) {
      setFormError('Tendered payments exceed the invoice total. Adjust the amounts before posting.');
      return;
    }
    setSubmitting(true);
    try {
      if (!idempotency.current) idempotency.current = crypto.randomUUID();
      const { data } = await post(
        '/invoices',
        {
          customerId: customer?._id || null,
          items: cartPayload,
          discountPercent: Number(discount) || 0,
          payments: payments
            .filter((payment) => Number(payment.amount) > 0)
            .map((payment) => ({
              mode: payment.mode,
              amount: Math.round(Number(payment.amount) * 100),
              reference: payment.reference || '',
            })),
          notes: '',
        },
        { headers: { 'Idempotency-Key': idempotency.current } },
      );
      setReceipt(data.invoice);
      clearSale();
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      success('Invoice posted', data.invoice.invoiceNumber);
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreload = (productId, items) => {
    if (preloaded.current) return;
    const product = items?.find((entry) => entry._id === productId);
    if (product) {
      preloaded.current = true;
      openVariant(product);
    }
  };

  useEffect(() => {
    if (!params.get('product') || !productsData?.items) return;
    handlePreload(params.get('product'), productsData.items);
  }, [params, productsData]);

  const variant = variantProduct?.variants.find((entry) => entry._id === selectedVariant);

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header__copy">
          <span className="eyebrow">The counter</span>
          <h1>Point of <em>sale.</em></h1>
          <p>Ready-made pieces, priced with the house GST rules. Every invoice is written to the stock and financial ledgers.</p>
        </div>
        <div className="page-header__actions">
          <span className="badge badge--gold">{user?.roleName} · up to {user?.maxDiscountPercent ?? 0}% off</span>
        </div>
      </div>

      <div className="pos">
        <div className="pos__catalogue">
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <div className="searchbox grow">
                  <Search size={14} />
                  <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a piece by name, code or SKU…" aria-label="Search the floor" />
                </div>
                <form onSubmit={scanCode} className="searchbox" style={{ width: 'min(260px, 100%)' }}>
                  <ScanLine size={14} />
                  <input className="input" value={scan} onChange={(event) => setScan(event.target.value)} placeholder="Scan barcode · ↵" aria-label="Scan barcode" />
                </form>
              </div>
              <div className="toolbar">
                <button type="button" className={`chip ${category === '' ? 'is-active' : ''}`} onClick={() => setCategory('')}>All</button>
                {categories.map((entry) => (
                  <button key={entry} type="button" className={`chip ${category === entry ? 'is-active' : ''}`} onClick={() => setCategory(entry)}>{entry}</button>
                ))}
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="pos-grid">
              {[0, 1, 2, 3, 4, 5].map((key) => <div className="skeleton" key={key} style={{ height: 230 }} />)}
            </div>
          ) : products.length ? (
            <div className="pos-grid">
              {products.filter((product) => product.active).map((product) => {
                const live = product.variants.filter((entry) => entry.active !== false);
                const available = live.reduce((sum, entry) => sum + entry.stock, 0);
                const lowest = live.filter((entry) => entry.stock > 0).sort((a, b) => a.sellingPrice - b.sellingPrice)[0];
                return (
                  <button type="button" className="pos-product" key={product._id} onClick={() => openVariant(product)} disabled={!available}>
                    <div className="pos-product__art">
                      {productImage(product) ? <img src={productImage(product)} alt={product.name} loading="lazy" style={{ objectPosition: productImagePosition(product) }} /> : <span className="photo-pending photo-pending--small"><Shirt size={15} /> Pending</span>}
                    </div>
                    <div className="pos-product__body">
                      <strong>{product.name}</strong>
                      <span>{product.category} · {live.length} sizes</span>
                      <div className="between" style={{ marginTop: 2 }}>
                        <b>{lowest ? money(lowest.sellingPrice) : '—'}</b>
                        <span style={{ color: available <= 2 ? 'var(--clay)' : 'var(--sage)' }}>{available} left</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="card"><div className="empty"><ShoppingBag size={20} /><h3>No pieces match</h3><p>Try a different search or clear the category.</p></div></div>
          )}
        </div>

        <aside className="pos__basket">
          <div className="card card--flush basket">
            <div className="basket__head">
              <h2>The bill</h2>
              {cart.length ? <button type="button" className="btn btn--quiet btn--sm" onClick={clearSale}>Clear</button> : <span className="tiny faint">{cart.length} lines</span>}
            </div>

            <div style={{ padding: '13px 16px', borderBottom: '1px solid var(--line)' }}>
              {customer ? (
                <div className="between">
                  <div className="row">
                    <span className="avatar">{customer.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}</span>
                    <div>
                      <div className="small strong">{customer.name}</div>
                      <div className="tiny faint">{customer.code} · {customer.mobile}</div>
                    </div>
                  </div>
                  <button type="button" className="btn btn--quiet btn--sm" onClick={() => setCustomer(null)}>Change</button>
                </div>
              ) : (
                <>
                  <button type="button" className="btn btn--ghost btn--block" onClick={() => setCustomerOpen((open) => !open)}>
                    <UserRound size={14} /> Walk-in client <ChevronDown size={13} style={{ marginLeft: 'auto' }} />
                  </button>
                  {customerOpen ? (
                    <div className="stack" style={{ marginTop: 10 }}>
                      <div className="searchbox">
                        <Search size={13} />
                        <input className="input input--sm" value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} placeholder="Name, code or mobile…" autoFocus />
                      </div>
                      <div className="stack-sm" style={{ maxHeight: 220, overflowY: 'auto' }}>
                        {clients.map((client) => (
                          <button key={client._id} type="button" className="variant-chip" onClick={() => { setCustomer(client); setCustomerOpen(false); setCustomerSearch(''); }}>
                            <span className="variant-chip__size" style={{ width: 40 }}>{client.code.replace('ATL-C', 'C')}</span>
                            <span className="variant-chip__colour"><strong style={{ color: 'var(--ivory)' }}>{client.name}</strong><br />{client.mobile}</span>
                          </button>
                        ))}
                        {!clients.length ? <p className="tiny faint">No client matches that search.</p> : null}
                      </div>
                      {has('customers.manage') ? (
                        <button type="button" className="btn btn--quiet btn--sm" onClick={() => navigate('/customers', { state: { create: true } })}>
                          <Plus size={12} /> Add a new client
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <div className="basket__scroll">
              {cart.length ? cart.map((line) => {
                const index = cart.findIndex((entry) => entry.variantId === line.variantId);
                const priced = quote?.lines?.[index];
                return (
                  <div className="basket-line" key={line.variantId}>
                    <div className="basket-line__art">{line.image ? <img src={line.image} alt="" loading="lazy" /> : <Shirt size={14} />}</div>
                    <div className="basket-line__main">
                      <strong>{line.name}</strong>
                      <span>{line.size} / {line.color} · {line.sku}</span>
                      <div className="row" style={{ marginTop: 4, gap: 6 }}>
                        <div className="qty">
                          <button type="button" onClick={() => setQuantity(line.variantId, line.quantity - 1)} aria-label="Decrease quantity">−</button>
                          <span>{line.quantity}</span>
                          <button type="button" onClick={() => setQuantity(line.variantId, line.quantity + 1)} aria-label="Increase quantity">+</button>
                        </div>
                        <button type="button" className="icon-button icon-button--bare" style={{ width: 22, height: 22 }} onClick={() => removeLine(line.variantId)} aria-label="Remove line"><Trash2 size={12} /></button>
                      </div>
                    </div>
                    <div className="basket-line__side">
                      <strong className="mono">{money(priced?.lineTotal ?? line.unitPrice * line.quantity)}</strong>
                      <span className="tiny faint">{money(line.unitPrice)} each</span>
                    </div>
                  </div>
                );
              }) : (
                <div className="pos-empty">
                  <ShoppingBag size={20} style={{ color: 'var(--gold)' }} />
                  <span>The bill is empty. Choose a piece from the floor.</span>
                </div>
              )}
            </div>

            <div className="basket__body">
              <div className="row">
                <Field label="Discount %" hint={`Ceiling ${quote?.discountCeiling ?? user?.maxDiscountPercent ?? 0}%`} className="grow">
                  <input
                    className="input input--sm"
                    type="number"
                    min="0"
                    max={quote?.discountCeiling ?? 100}
                    step="0.5"
                    value={discount}
                    onChange={(event) => setDiscount(Math.max(0, Math.min(100, Number(event.target.value) || 0)))}
                  />
                </Field>
                <div className="right" style={{ paddingTop: 18 }}>
                  <div className="tiny faint">Discount</div>
                  <strong className="mono">{money(quote?.discountTotal || 0)}</strong>
                </div>
              </div>

              {quoteError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{quoteError}</div> : null}

              <div className="basket__totals">
                <div className="totals-row"><span>Subtotal</span><strong>{money(quote?.subtotal || 0)}</strong></div>
                <div className="totals-row"><span>Discount</span><strong>{money(quote?.discountTotal || 0)}</strong></div>
                <div className="totals-row"><span>GST {quote?.taxMode === 'inter' ? '(IGST)' : '(CGST + SGST)'}</span><strong>{money(quote?.taxTotal || 0)}</strong></div>
                <div className="totals-row"><span>Round off</span><strong>{money(quote?.roundOff || 0)}</strong></div>
                <div className="totals-row totals-row--grand"><span>Total</span><strong>{money(total)}</strong></div>
              </div>

              {cart.length ? (
                <>
                  <div className="divider" />
                  <div className="between">
                    <span className="field__label">Payment</span>
                    <button type="button" className="link tiny" onClick={addPayment}><Plus size={11} style={{ display: 'inline', verticalAlign: -1 }} /> Split payment</button>
                  </div>
                  <div className="payment-lines">
                    {payments.map((payment, index) => {
                      const Icon = MODE_ICON[payment.mode] || Banknote;
                      return (
                        <div className="payment-line" key={index}>
                          <select className="select select--sm" value={payment.mode} onChange={(event) => updatePayment(index, 'mode', event.target.value)}>
                            {paymentModes.map((mode) => <option key={mode} value={mode}>{MODE_LABEL[mode] || titleCase(mode)}</option>)}
                          </select>
                          <input className="input input--sm" type="number" min="0" step="0.01" placeholder="Amount ₹" value={payment.amount} onChange={(event) => updatePayment(index, 'amount', event.target.value)} />
                          {payments.length > 1 ? (
                            <button type="button" className="icon-button icon-button--bare" style={{ width: 28, height: 28 }} onClick={() => setPayments((current) => current.filter((_, position) => position !== index))} aria-label="Remove payment"><X size={12} /></button>
                          ) : <span style={{ width: 28 }} />}
                        </div>
                      );
                    })}
                  </div>
                  <div className="between small">
                    <span className="muted">Tendered</span>
                    <strong className="mono">{money(tendered)}</strong>
                  </div>
                  {balance > 0 ? (
                    <div className="between small"><span className="muted">Balance</span><strong className="mono" style={{ color: 'var(--gold)' }}>{money(balance)}</strong></div>
                  ) : change > 0 ? (
                    <div className="between small"><span className="muted">Change</span><strong className="mono" style={{ color: 'var(--sage)' }}>{money(change)}</strong></div>
                  ) : (
                    <div className="between small"><span className="muted">Settled</span><strong style={{ color: 'var(--sage)' }}><Check size={12} style={{ display: 'inline', verticalAlign: -1 }} /> In full</strong></div>
                  )}
                  <button type="button" className="btn btn--primary btn--block btn--lg" onClick={submit} disabled={submitting || !quote || Boolean(quoteError)}>
                    {submitting ? <Spinner /> : <ArrowRight size={15} />}
                    {submitting ? 'Posting…' : `Post invoice · ${money(total)}`}
                  </button>
                  {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
                  <p className="tiny faint center" style={{ lineHeight: 1.5 }}>Stock is decremented atomically with the invoice. The GST snapshot is stored against the sale.</p>
                </>
              ) : (
                <p className="tiny faint center">Select a client to bill against an account, or leave the sale as a settled walk-in.</p>
              )}
            </div>
          </div>
        </aside>
      </div>

      <AnimatePresence>
        {variantProduct ? (
          <Modal
            open
            onClose={() => setVariantProduct(null)}
            title="Choose the size"
            description={`${variantProduct.name} · ${variantProduct.code}`}
            footer={
              <>
                <button type="button" className="btn btn--quiet" onClick={() => setVariantProduct(null)}>Cancel</button>
                <button type="button" className="btn btn--primary" onClick={() => addProduct(variantProduct, variant, variantQty)} disabled={!variant}>
                  <Plus size={14} /> Add to bill · {variant ? money(variant.sellingPrice * variantQty) : '—'}
                </button>
              </>
            }
          >
            <div className="split split--even" style={{ alignItems: 'start' }}>
              <div className="garment-frame card" style={{ padding: 0, minHeight: 210, overflow: 'hidden' }}>
                {productImage(variantProduct) ? <img src={productImage(variantProduct)} alt={variantProduct.name} style={{ width: '100%', height: '100%', minHeight: 210, objectFit: 'cover' }} /> : <span className="photo-pending"><Shirt size={20} /> Photography pending</span>}
              </div>
              <div className="stack">
                <div className="variant-grid">
                  {variantProduct.variants.filter((entry) => entry.active !== false).map((entry) => (
                    <button
                      key={entry._id}
                      type="button"
                      className={`variant-chip ${selectedVariant === entry._id ? 'is-selected' : ''}`}
                      disabled={entry.stock <= 0}
                      onClick={() => { setSelectedVariant(entry._id); setVariantQty(1); }}
                    >
                      <span className="variant-chip__size">{entry.size}</span>
                      <span className="variant-chip__colour"><span className="swatch" style={{ background: entry.colorHex, display: 'inline-block', marginRight: 6, verticalAlign: -2 }} />{entry.color}</span>
                      <span className="variant-chip__stock">{entry.stock > 0 ? `${entry.stock} on hand` : 'Out'}</span>
                    </button>
                  ))}
                </div>
                <div className="row">
                  <span className="field__label">Quantity</span>
                  <div className="qty">
                    <button type="button" onClick={() => setVariantQty((value) => Math.max(1, value - 1))}>−</button>
                    <span>{variantQty}</span>
                    <button type="button" onClick={() => setVariantQty((value) => Math.min(variant?.stock || 1, value + 1))}>+</button>
                  </div>
                  <span className="tiny faint">{variant ? `${variant.stock} available` : ''}</span>
                </div>
                {variant ? (
                  <div className="meta-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                    <div><span>Retail</span><strong>{money(variant.sellingPrice)}</strong></div>
                    <div><span>Line total</span><strong>{money(variant.sellingPrice * variantQty)}</strong></div>
                  </div>
                ) : null}
              </div>
            </div>
          </Modal>
        ) : null}
      </AnimatePresence>

      <Modal
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title="The invoice is posted"
        description={receipt ? `${receipt.invoiceNumber} · ${money(receipt.total)}` : ''}
        footer={
          <>
            <button type="button" className="btn btn--quiet" onClick={() => setReceipt(null)}>New sale</button>
            <button type="button" className="btn btn--primary" onClick={() => { const id = receipt._id; setReceipt(null); navigate(`/invoices?invoice=${id}`); }}>
              Open invoice <ArrowRight size={14} />
            </button>
          </>
        }
      >
        {receipt ? (
          <div className="stack">
            <div className="notice-banner"><Check size={16} /> {receipt.customerSnapshot?.name || 'Walk-in'} · {receipt.items.length} line{receipt.items.length === 1 ? '' : 's'} · {receipt.paymentStatus === 'paid' ? 'settled in full' : `balance ${money(receipt.balance)}`}</div>
            <div className="meta-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <div><span>Invoice</span><strong>{receipt.invoiceNumber}</strong></div>
              <div><span>Total</span><strong>{money(receipt.total)}</strong></div>
              <div><span>GST</span><strong>{money(receipt.taxTotal)}</strong></div>
              <div><span>Status</span><StatusBadge status={receipt.paymentStatus} /></div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
