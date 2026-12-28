import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Archive, Layers, Pencil, Plus, ShieldCheck, ShoppingBag, Ruler } from 'lucide-react';
import { get, patch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, money, relative } from '../lib/format';
import { CATEGORY_DETAILS, productImage, productImagePosition } from '../lib/imagery';
import { ErrorState, LoadingBlock, StatusBadge } from '../components/ui';
import { AddVariantModal, EditProductModal } from '../components/ProductModals';

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [variantOpen, setVariantOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['product', id],
    queryFn: async () => (await get(`/products/${id}`)).data,
  });

  const product = data?.product;
  const movements = data?.movements || [];
  const active = useMemo(() => (product?.variants || []).filter((variant) => variant.active !== false), [product]);

  if (isLoading) {
    return <div className="page"><div className="skeleton" style={{ height: 60, maxWidth: 320 }} /><LoadingBlock lines={8} /></div>;
  }
  if (error || !product) {
    return <div className="page"><ErrorState error={error} onRetry={refetch} /></div>;
  }

  const stock = active.reduce((sum, variant) => sum + (variant.stock || 0), 0);
  const retail = active.length ? Math.min(...active.map((variant) => variant.sellingPrice)) : 0;
  const cost = active.length ? Math.min(...active.map((variant) => variant.purchasePrice)) : 0;
  const colors = [...new Map(active.map((variant) => [variant.color, variant.colorHex])).entries()];
  const activeColor = selectedColor || colors[0]?.[0] || '';
  const colorVariants = active.filter((variant) => variant.color === activeColor);
  const selectedVariant = colorVariants.find((variant) => variant._id === selectedVariantId) || colorVariants[0] || active[0];
  const primary = productImage(product);
  const gallery = [...new Set([primary, CATEGORY_DETAILS[product.category]].filter(Boolean))];
  const image = gallery[galleryIndex] || primary;

  const toggleState = async () => {
    try {
      await patch(`/products/${id}/state`, { active: !product.active });
      success(product.active ? 'Piece archived' : 'Piece returned to the floor', product.name);
      queryClient.invalidateQueries({ queryKey: ['product', id] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    } catch (err) {
      toastError(err.message);
    }
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['product', id] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    success('Catalogue updated', product.name);
  };


  return (
    <div className="page product-detail-page">
      <div className="product-breadcrumb">
        <button type="button" className="icon-button" onClick={() => navigate('/products')} aria-label="Back to catalogue"><ArrowLeft size={15} /></button>
        <button type="button" className="link tiny" onClick={() => navigate('/products')}>The catalogue</button>
        <span>/</span>
        <span>{product.code}</span>
      </div>

      <section className="product-detail">
        <div className="product-gallery">
          <div className="product-gallery__main">
            {image ? (
              <img src={image} alt={`${product.name}${galleryIndex ? ' — cloth detail' : ''}`} style={{ objectPosition: galleryIndex ? 'center' : productImagePosition(product) }} />
            ) : (
              <div className="photo-pending photo-pending--large"><ShieldCheck size={26} /><span>Photography pending</span><small>An approved image has not yet been added to this piece.</small></div>
            )}
            <div className="product-gallery__flags">
              <span className={`badge badge--${product.featured ? 'gold' : 'plain'}`}>{product.featured ? 'House edit' : product.category}</span>
              {!product.active ? <span className="badge badge--muted">Archived</span> : null}
            </div>
            <span className="product-gallery__caption">{galleryIndex ? 'Cloth & construction detail' : 'House photography'}</span>
          </div>
          {gallery.length > 1 ? (
            <div className="product-gallery__thumbs">
              {gallery.map((src, index) => (
                <button key={src} type="button" className={`product-gallery__thumb ${index === galleryIndex ? 'is-active' : ''}`} onClick={() => setGalleryIndex(index)}>
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="product-summary">
          <div className="product-summary__head">
            <span className="eyebrow">{product.brand} · {product.category}</span>
            <h1>{product.name}</h1>
            <p>{product.description}</p>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <span className="tag">{product.code}</span>
              <span className="tag">HSN {product.hsn || '—'}</span>
              <span className="tag">GST {product.gstRate}%</span>
              {product.tags?.slice(0, 3).map((tag) => <span className="tag" key={tag}>{tag}</span>)}
            </div>
          </div>

          <div className="product-summary__price">
            <div>
              <span>Retail</span>
              <strong>{money(selectedVariant?.sellingPrice || retail)}</strong>
              {selectedVariant?.mrp > selectedVariant?.sellingPrice ? <small>MRP {money(selectedVariant.mrp)}</small> : null}
            </div>
            <span className={`badge badge--${stock > 0 ? 'sage' : 'clay'}`}>{stock > 0 ? `${stock} pieces on hand` : 'Out of stock'}</span>
          </div>

          <div className="product-summary__variants">
            <div className="product-summary__variants-head"><span>Colour</span><strong>{activeColor}</strong></div>
            <div className="colour-picker">
              {colors.map(([color, hex]) => (
                <button
                  key={color}
                  type="button"
                  className={`colour-swatch ${activeColor === color ? 'is-active' : ''}`}
                  onClick={() => { setSelectedColor(color); setSelectedVariantId(''); }}
                  title={color}
                >
                  <i style={{ background: hex }} />
                  {color}
                </button>
              ))}
            </div>
            <div className="product-summary__variants-head" style={{ marginTop: 16 }}><span>Size</span><strong>{selectedVariant?.size || '—'}</strong></div>
            <div className="size-picker">
              {colorVariants.map((variant) => (
                <button
                  key={variant._id}
                  type="button"
                  className={`size-chip ${selectedVariant?._id === variant._id ? 'is-active' : ''}`}
                  onClick={() => setSelectedVariantId(variant._id)}
                  disabled={variant.stock <= 0}
                >
                  <strong>{variant.size}</strong>
                  <span>{variant.stock > 0 ? `${variant.stock} left` : 'Out'}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="product-summary__actions">
            {has('pos.sell') ? <button type="button" className="btn btn--primary btn--lg" onClick={() => navigate(`/pos?product=${product._id}`)}><ShoppingBag size={15} /> Sell this piece</button> : null}
            {has('products.manage') ? (
              <div className="btn-row">
                <button type="button" className="btn btn--ghost" onClick={() => setEditOpen(true)}><Pencil size={14} /> Edit</button>
                <button type="button" className="btn btn--ghost" onClick={() => setVariantOpen(true)}><Plus size={14} /> Add size</button>
                <button type="button" className={`btn ${product.active ? 'btn--quiet' : 'btn--primary'}`} onClick={toggleState}><Archive size={14} /> {product.active ? 'Archive' : 'Restore'}</button>
              </div>
            ) : null}
          </div>

          <div className="product-summary__facts">
            <div><span>On hand</span><strong>{stock}</strong></div>
            <div><span>Colours</span><strong>{colors.length}</strong></div>
            <div><span>Sizes</span><strong>{active.length}</strong></div>
            <div><span>Stock value</span><strong>{money(active.reduce((sum, variant) => sum + variant.stock * variant.purchasePrice, 0))}</strong></div>
          </div>

          {product.story ? <blockquote className="product-story">{product.story}</blockquote> : null}
        </div>
      </section>

      <div className="product-info-grid">
        <div className="detail-main">
          <section className="card card--flush">
            <div className="card__head"><h3>Sizes, stock & price</h3><span>{active.length} live sizes · {stock} pieces</span></div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Size</th><th>Colour</th><th>SKU</th>{has('products.manage') ? <th className="num">Cost</th> : null}<th className="num">Retail</th><th className="num">On hand</th><th>Reorder</th></tr></thead>
                <tbody>
                  {product.variants.map((variant) => (
                    <tr key={variant._id} style={{ opacity: variant.active ? 1 : 0.45 }}>
                      <td className="strong">{variant.size}</td>
                      <td><span className="row" style={{ gap: 7 }}><span className="swatch" style={{ background: variant.colorHex }} />{variant.color}</span></td>
                      <td className="small muted mono">{variant.sku}</td>
                      {has('products.manage') ? <td className="num muted">{money(variant.purchasePrice)}</td> : null}
                      <td className="num">{money(variant.sellingPrice)}</td>
                      <td className="num"><span style={{ color: variant.stock <= variant.reorderLevel ? 'var(--clay)' : 'var(--ink)' }}>{variant.stock}</span></td>
                      <td className="small muted">{variant.reorderLevel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card card--flush">
            <div className="card__head"><h3>Stock ledger</h3><span>Latest twelve movements</span></div>
            {movements.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>When</th><th>Movement</th><th>Reference</th><th className="num">Change</th><th className="num">Balance</th><th>By</th></tr></thead>
                  <tbody>
                    {movements.map((movement) => (
                      <tr key={movement._id}>
                        <td className="small muted nowrap">{relative(movement.createdAt)}</td>
                        <td><StatusBadge status={movement.type} /></td>
                        <td className="small muted">{movement.referenceNumber || '—'}<div className="tiny faint">{movement.note}</div></td>
                        <td className="num" style={{ color: movement.quantity > 0 ? 'var(--sage)' : 'var(--clay)' }}>{movement.quantity > 0 ? '+' : ''}{movement.quantity}</td>
                        <td className="num">{movement.balanceAfter}</td>
                        <td className="small muted">{movement.createdByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="small muted" style={{ padding: 20 }}>No movements recorded yet.</p>}
          </section>
        </div>

        <aside className="detail-side">
          <section className="card card--pad stack">
            <div className="section-title"><h2 style={{ fontSize: 24 }}>At a glance</h2></div>
            <div className="meta-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <div><span>Retail from</span><strong>{money(retail)}</strong></div>
              {has('products.manage') ? <div><span>Cost from</span><strong>{money(cost)}</strong></div> : null}
              {has('products.manage') ? <div><span>Margin</span><strong>{retail ? `${Math.round(((retail - cost) / retail) * 100)}%` : '—'}</strong></div> : null}
              <div><span>On hand</span><strong>{stock}</strong></div>
              <div><span>Added</span><strong>{date(product.createdAt)}</strong></div>
              <div><span>Updated</span><strong>{date(product.updatedAt)}</strong></div>
            </div>
            <div className="divider" />
            <div className="row" style={{ gap: 9 }}><Ruler size={15} style={{ color: 'var(--gold-deep)' }} /><span className="small muted">Variant stock is held at the exact size and colour.</span></div>
            <div className="row" style={{ gap: 9 }}><Layers size={15} style={{ color: 'var(--gold-deep)' }} /><span className="small muted">Every sale and return writes a stock movement.</span></div>
          </section>
        </aside>
      </div>

      {editOpen ? <EditProductModal open={editOpen} onClose={() => setEditOpen(false)} product={product} categories={[]} onSaved={refresh} /> : null}
      {variantOpen ? <AddVariantModal open={variantOpen} onClose={() => setVariantOpen(false)} product={product} onSaved={refresh} /> : null}
    </div>
  );
}
