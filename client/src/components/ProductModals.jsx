import { useEffect, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { patch, post } from '../lib/api';
import { Field, Modal, Spinner } from './ui';

const GARMENTS = [
  { value: 'shirt', label: 'Shirt' },
  { value: 'blazer', label: 'Blazer' },
  { value: 'trouser', label: 'Trouser' },
  { value: 'accessory', label: 'Accessory' },
];

const PALETTE = [
  { hex: '#F2EEE4', name: 'Ivory' },
  { hex: '#151A18', name: 'Midnight' },
  { hex: '#D8BE91', name: 'Champagne' },
  { hex: '#363B38', name: 'Forest ink' },
  { hex: '#A48058', name: 'Camel' },
  { hex: '#2D302B', name: 'Charcoal' },
  { hex: '#B4A897', name: 'Stone' },
  { hex: '#5A6B78', name: 'Slate blue' },
  { hex: '#7C3F3A', name: 'Oxblood' },
];

const EMPTY = {
  name: '',
  code: '',
  category: 'Shirts',
  productType: 'ready_made',
  gstRate: '5',
  hsn: '6205',
  description: '',
  story: '',
  imageUrl: '',
  garmentType: 'shirt',
  primaryColor: '#F2EEE4',
  secondaryColor: '#D8BE91',
  featured: false,
  sku: '',
  size: 'M',
  colour: 'Ivory',
  colorHex: '#F2EEE4',
  purchasePrice: '',
  sellingPrice: '',
  mrp: '',
  reorderLevel: '4',
  stock: '0',
};

function toPaise(value) {
  return Math.round(Number(value || 0) * 100);
}

export function NewProductModal({ open, onClose, onSaved, categories = [] }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) {
      setForm(EMPTY);
      setFormError('');
    }
  }, [open]);

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const check = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.checked }));

  const chooseColour = (entry) => {
    setForm((current) => ({
      ...current,
      primaryColor: entry.hex,
      colorHex: entry.hex,
      colour: entry.name,
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const payload = {
        name: form.name,
        code: form.code,
        category: form.category,
        productType: form.productType,
        brand: 'Automora Atelier',
        description: form.description,
        story: form.story,
        images: form.imageUrl.trim() ? [form.imageUrl.trim()] : [],
        hsn: form.hsn,
        gstRate: Number(form.gstRate),
        unit: 'piece',
        visual: {
          garmentType: form.garmentType,
          primaryColor: form.primaryColor,
          secondaryColor: form.secondaryColor,
          metallic: ['#D8BE91', '#A48058'].includes(form.primaryColor),
        },
        featured: form.featured,
        variants: [
          {
            sku: form.sku || `${form.code || 'AUT'}-${form.size}-${form.colour}`.toUpperCase().replace(/\s+/g, '-'),
            size: form.size,
            color: form.colour,
            colorHex: form.colorHex,
            purchasePrice: toPaise(form.purchasePrice),
            sellingPrice: toPaise(form.sellingPrice),
            mrp: toPaise(form.mrp || form.sellingPrice),
            reorderLevel: Number(form.reorderLevel || 0),
            stock: Number(form.stock || 0),
            active: true,
          },
        ],
        active: true,
      };
      const { data } = await post('/products', payload);
      onSaved?.(data.product);
      onClose();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="modal--xl"
      title="Add a piece to the catalogue"
      description="Create the style, its first size and the opening stock. The stock ledger records the opening quantity."
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="new-product-form" className="btn btn--primary" disabled={busy}>
            {busy ? <Spinner /> : null} Create piece
          </button>
        </>
      }
    >
      <form id="new-product-form" onSubmit={submit} className="stack">
        <div className="split split--even" style={{ alignItems: 'start' }}>
          <div className="stack" style={{ gap: 14 }}>
            <div className="form-grid">
              <Field label="Piece name" required className="span-2">
                <input className="input" value={form.name} onChange={set('name')} placeholder="The Bombay evening shirt" required minLength={2} />
              </Field>
              <Field label="House code" required>
                <input className="input" value={form.code} onChange={set('code')} placeholder="SH-EVE-004" required minLength={2} />
              </Field>
              <Field label="Category" required>
                <input className="input" value={form.category} onChange={set('category')} list="product-categories" required />
                <datalist id="product-categories">
                  {categories.map((category) => <option key={category} value={category} />)}
                </datalist>
              </Field>
              <Field label="Type">
                <select className="select" value={form.productType} onChange={set('productType')}>
                  <option value="ready_made">Ready-made</option>
                  <option value="custom_service">Bespoke service</option>
                  <option value="accessory">Accessory</option>
                </select>
              </Field>
              <Field label="GST rate">
                <select className="select" value={form.gstRate} onChange={set('gstRate')}>
                  {[0, 5, 12, 18, 28].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
                </select>
              </Field>
              <Field label="HSN code">
                <input className="input" value={form.hsn} onChange={set('hsn')} placeholder="6205" />
              </Field>
              <Field label="Garment form">
                <select className="select" value={form.garmentType} onChange={set('garmentType')}>
                  {GARMENTS.map((garment) => <option key={garment.value} value={garment.value}>{garment.label}</option>)}
                </select>
              </Field>
              <Field label="Description" className="span-2">
                <textarea className="textarea" value={form.description} onChange={set('description')} placeholder="Cut, cloth and character in a sentence or two." />
              </Field>
              <Field label="Product photograph" className="span-2" hint="Local path or approved image URL. Portrait 3:4 recommended; leave blank to show the explicit photography-pending state.">
                <input className="input" value={form.imageUrl} onChange={set('imageUrl')} placeholder="/images/products/the-piece.jpg" />
              </Field>
            </div>

            <div className="divider" />
            <div className="section-title"><h2 style={{ fontSize: 20 }}>First size</h2><span>Stock is immutable after creation</span></div>
            <div className="form-grid form-grid--3">
              <Field label="SKU">
                <input className="input" value={form.sku} onChange={set('sku')} placeholder="SH-EVE-004-M-IVORY" />
              </Field>
              <Field label="Size" required>
                <input className="input" value={form.size} onChange={set('size')} required />
              </Field>
              <Field label="Colour" required>
                <input className="input" value={form.colour} onChange={set('colour')} required />
              </Field>
              <Field label="Cost ₹">
                <input className="input" type="number" min="0" step="0.01" value={form.purchasePrice} onChange={set('purchasePrice')} placeholder="0.00" />
              </Field>
              <Field label="Retail ₹" required>
                <input className="input" type="number" min="0" step="0.01" value={form.sellingPrice} onChange={set('sellingPrice')} placeholder="0.00" required />
              </Field>
              <Field label="MRP ₹">
                <input className="input" type="number" min="0" step="0.01" value={form.mrp} onChange={set('mrp')} placeholder="Optional" />
              </Field>
              <Field label="Opening stock">
                <input className="input" type="number" min="0" value={form.stock} onChange={set('stock')} />
              </Field>
              <Field label="Reorder at">
                <input className="input" type="number" min="0" value={form.reorderLevel} onChange={set('reorderLevel')} />
              </Field>
            </div>
          </div>

          <div className="stack" style={{ gap: 10 }}>
            <div className="garment-frame card product-modal-photo" style={{ padding: 0, minHeight: 250, overflow: 'hidden' }}>
              {form.imageUrl ? (
                <img src={form.imageUrl} alt="Product preview" style={{ width: '100%', height: 300, objectFit: 'cover' }} />
              ) : (
                <div className="photo-pending"><Palette size={22} /><span>Photography pending</span><small>Add an approved product photograph above</small></div>
              )}
            </div>
            <Field label="Cloth colour" hint="Select a house tone or use the picker.">
              <div className="row wrap" style={{ gap: 7 }}>
                {PALETTE.map((entry) => (
                  <button
                    key={entry.hex}
                    type="button"
                    className="swatch"
                    title={entry.name}
                    aria-label={entry.name}
                    onClick={() => chooseColour(entry)}
                    style={{ width: 24, height: 24, flex: '0 0 24px', background: entry.hex, outline: form.primaryColor === entry.hex ? '2px solid var(--gold)' : 'none', outlineOffset: 2 }}
                  >
                    {form.primaryColor === entry.hex ? <Check size={12} color={entry.hex === '#F2EEE4' ? '#111' : '#fff'} /> : null}
                  </button>
                ))}
                <label className="swatch" style={{ width: 24, height: 24, flex: '0 0 24px', display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,0.04)', cursor: 'pointer' }} title="Custom colour">
                  <Palette size={12} />
                  <input type="color" value={form.primaryColor} onChange={(event) => chooseColour({ hex: event.target.value, name: 'Custom' })} style={{ width: 0, height: 0, opacity: 0, position: 'absolute' }} aria-label="Custom colour" />
                </label>
              </div>
            </Field>
            <label className="check">
              <input type="checkbox" checked={form.featured} onChange={check('featured')} />
              Feature on the house floor
            </label>
            {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function EditProductModal({ open, onClose, product, categories = [], onSaved }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (open && product) {
      setForm({
        name: product.name,
        category: product.category,
        gstRate: String(product.gstRate),
        hsn: product.hsn || '',
        description: product.description || '',
        story: product.story || '',
        imageUrl: product.images?.[0] || '',
        featured: Boolean(product.featured),
        garmentType: product.visual?.garmentType || 'shirt',
        primaryColor: product.visual?.primaryColor || '#F2EEE4',
        secondaryColor: product.visual?.secondaryColor || '#D8BE91',
      });
      setFormError('');
    }
  }, [open, product]);

  if (!form) return null;

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const { data } = await patch(`/products/${product._id}`, {
        name: form.name,
        category: form.category,
        gstRate: Number(form.gstRate),
        hsn: form.hsn,
        description: form.description,
        story: form.story,
        images: form.imageUrl.trim() ? [form.imageUrl.trim()] : [],
        featured: form.featured,
        visual: {
          garmentType: form.garmentType,
          primaryColor: form.primaryColor,
          secondaryColor: form.secondaryColor,
          metallic: Boolean(product.visual?.metallic),
        },
      });
      onSaved?.(data.product);
      onClose();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit the piece"
      description="The stock ledger stays untouched; only the style and house copy change."
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="edit-product-form" className="btn btn--primary" disabled={busy}>
            {busy ? <Spinner /> : null} Save changes
          </button>
        </>
      }
    >
      <form id="edit-product-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Name" required className="span-2">
            <input className="input" value={form.name} onChange={set('name')} required />
          </Field>
          <Field label="Category" required>
            <input className="input" value={form.category} onChange={set('category')} list="edit-categories" required />
            <datalist id="edit-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
          </Field>
          <Field label="GST rate">
            <select className="select" value={form.gstRate} onChange={set('gstRate')}>
              {[0, 5, 12, 18, 28].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
            </select>
          </Field>
          <Field label="HSN">
            <input className="input" value={form.hsn} onChange={set('hsn')} />
          </Field>
          <Field label="Form">
            <select className="select" value={form.garmentType} onChange={set('garmentType')}>
              {GARMENTS.map((garment) => <option key={garment.value} value={garment.value}>{garment.label}</option>)}
            </select>
          </Field>
          <Field label="Description" className="span-2">
            <textarea className="textarea" value={form.description} onChange={set('description')} />
          </Field>
          <Field label="Product photograph" className="span-2" hint="Local path or approved image URL. Leave blank to show photography pending.">
            <input className="input" value={form.imageUrl} onChange={set('imageUrl')} placeholder="/images/products/the-piece.jpg" />
          </Field>
          <Field label="House story" className="span-2">
            <textarea className="textarea" value={form.story} onChange={set('story')} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={form.featured} onChange={(event) => setForm((current) => ({ ...current, featured: event.target.checked }))} />
          Feature on the house floor
        </label>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

export function AddVariantModal({ open, onClose, product, onSaved }) {
  const [form, setForm] = useState({ sku: '', size: '', colour: '', colorHex: '#2D302B', purchasePrice: '', sellingPrice: '', mrp: '', reorderLevel: '3', stock: '0' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) {
      setForm({ sku: '', size: '', colour: '', colorHex: '#2D302B', purchasePrice: '', sellingPrice: '', mrp: '', reorderLevel: '3', stock: '0' });
      setFormError('');
    }
  }, [open]);

  if (!product) return null;
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const variants = product.variants.map((variant) => ({
        _id: variant._id,
        sku: variant.sku,
        barcode: variant.barcode || '',
        size: variant.size,
        color: variant.color,
        colorHex: variant.colorHex,
        purchasePrice: variant.purchasePrice,
        sellingPrice: variant.sellingPrice,
        mrp: variant.mrp,
        reorderLevel: variant.reorderLevel,
        stock: variant.stock,
        active: variant.active,
      }));
      variants.push({
        sku: form.sku || `${product.code}-${form.size}-${form.colour}`.toUpperCase().replace(/\s+/g, '-'),
        size: form.size,
        color: form.colour,
        colorHex: form.colorHex,
        purchasePrice: toPaise(form.purchasePrice),
        sellingPrice: toPaise(form.sellingPrice),
        mrp: toPaise(form.mrp || form.sellingPrice),
        reorderLevel: Number(form.reorderLevel || 0),
        stock: Number(form.stock || 0),
        active: true,
      });
      const { data } = await patch(`/products/${product._id}`, { variants });
      onSaved?.(data.product);
      onClose();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a size"
      description={`${product.name} · ${product.code}`}
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="add-variant-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Add size</button>
        </>
      }
    >
      <form id="add-variant-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Size" required><input className="input" value={form.size} onChange={set('size')} required /></Field>
          <Field label="Colour" required><input className="input" value={form.colour} onChange={set('colour')} required /></Field>
          <Field label="SKU"><input className="input" value={form.sku} onChange={set('sku')} placeholder="Optional — generated if blank" /></Field>
          <Field label="Colour hex"><input className="input" type="color" value={form.colorHex} onChange={set('colorHex')} style={{ padding: 4, minHeight: 42 }} /></Field>
          <Field label="Cost ₹"><input className="input" type="number" min="0" step="0.01" value={form.purchasePrice} onChange={set('purchasePrice')} /></Field>
          <Field label="Retail ₹" required><input className="input" type="number" min="0" step="0.01" value={form.sellingPrice} onChange={set('sellingPrice')} required /></Field>
          <Field label="MRP ₹"><input className="input" type="number" min="0" step="0.01" value={form.mrp} onChange={set('mrp')} /></Field>
          <Field label="Opening stock"><input className="input" type="number" min="0" value={form.stock} onChange={set('stock')} /></Field>
          <Field label="Reorder at"><input className="input" type="number" min="0" value={form.reorderLevel} onChange={set('reorderLevel')} /></Field>
        </div>
        <div className="notice-banner">Stock can only change through the ledger, but a brand-new size may carry an opening quantity.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
