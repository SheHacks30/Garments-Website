import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Grid2X2, LayoutList, Plus, Shirt } from 'lucide-react';
import { buildQuery, get } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { money } from '../lib/format';
import { productImage, productImagePosition, CATEGORY_IMAGES } from '../lib/imagery';
import { EmptyState, ErrorState, PageHeader, Pagination, SearchInput, Segmented, TableSkeleton, useDebounced } from '../components/ui';
import { NewProductModal } from '../components/ProductModals';

function priceRange(variants = []) {
  const prices = variants.filter((variant) => variant.active !== false).map((variant) => variant.sellingPrice);
  if (!prices.length) return '—';
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? money(low) : `${money(low)} – ${money(high)}`;
}

export default function Products() {
  const { has } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [category, setCategory] = useState('');
  const [view, setView] = useState('grid');
  const [createOpen, setCreateOpen] = useState(false);
  const debounced = useDebounced(search, 280);

  const meta = useQuery({
    queryKey: ['product-meta'],
    queryFn: async () => (await get('/products/meta')).data,
    staleTime: 60_000,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['products', page, debounced, lowOnly, category],
    queryFn: async () => (await get(`/products${buildQuery({ page, limit: 12, q: debounced, lowStock: lowOnly ? 'true' : '', category })}`)).data,
    placeholderData: keepPreviousData,
  });

  const items = data?.items || [];
  const categories = meta.data?.categories || [];

  const handleCreated = (product) => {
    success('Piece entered into the catalogue', product.name);
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['product-meta'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
    navigate(`/products/${product._id}`);
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="The collection · Ready-made"
        title={<>The house <em>catalogue.</em></>}
        description="Ready-made shirts, jackets and trousers, cut in the house and held in the stock ledger."
        actions={
          <>
            {has('pos.sell') ? <button type="button" className="btn btn--ghost" onClick={() => navigate('/pos')}>Open the till</button> : null}
            {has('products.manage') ? (
              <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}><Plus size={14} /> Add a piece</button>
            ) : null}
          </>
        }
      />

      <section className="collection-banner">
        <div className="collection-banner__copy">
          <span className="eyebrow">The season edit</span>
          <h2>Pieces with a point of view.</h2>
          <p>Quiet tailoring, natural cloth and a palette that moves from the office to the evening. Photography is the primary product record.</p>
          <div className="row" style={{ gap: 18 }}>
            <div><strong>{data?.meta?.total ?? 0}</strong><span>Styles on the rail</span></div>
            <div><strong>{items.reduce((sum, item) => sum + (item.variants?.length || 0), 0)}</strong><span>Sizes in view</span></div>
          </div>
        </div>
        <div className="collection-banner__tiles">
          {['Shirts', 'Blazers', 'Trousers', 'Accessories'].map((entry) => (
            <button key={entry} type="button" className="collection-tile" onClick={() => { setCategory(entry === category ? '' : entry); setPage(1); }}>
              <img src={CATEGORY_IMAGES[entry] || '/images/editorial/atelier-fitting.jpg'} alt="" loading="lazy" />
              <span className="collection-tile__shade" />
              <span className="collection-tile__label">{entry}<small>Explore the rail</small></span>
            </button>
          ))}
        </div>
      </section>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search by name, code, SKU or barcode…" className="grow" />
            <div className="toolbar__group">
              <button type="button" className={`chip ${lowOnly ? 'is-active' : ''}`} onClick={() => { setLowOnly((value) => !value); setPage(1); }}>
                <AlertTriangle size={12} /> Low stock
              </button>
              <Segmented
                value={view}
                onChange={setView}
                label="Catalogue layout"
                options={[{ value: 'grid', label: <Grid2X2 size={12} /> }, { value: 'list', label: <LayoutList size={12} /> }]}
              />
            </div>
          </div>
          <div className="toolbar" role="group" aria-label="Filter by category">
            <button type="button" className={`chip ${category === '' ? 'is-active' : ''}`} onClick={() => { setCategory(''); setPage(1); }}>All pieces</button>
            {categories.map((entry) => (
              <button key={entry} type="button" className={`chip ${category === entry ? 'is-active' : ''}`} onClick={() => { setCategory(entry); setPage(1); }}>
                {entry}
              </button>
            ))}
            <span className="toolbar__spacer" />
            <span className="tiny faint">{data?.meta?.total ?? 0} styles · {items.reduce((sum, item) => sum + item.variants.length, 0)} sizes shown</span>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="card card--flush"><TableSkeleton rows={7} columns={4} /></div>
      ) : error ? (
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      ) : !items.length ? (
        <div className="card">
          <EmptyState
            icon={Shirt}
            title="Nothing on this rail"
            description="Adjust the filters, or add the first piece to the catalogue."
            action={has('products.manage') ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCreateOpen(true)}>Add a piece</button> : null}
          />
        </div>
      ) : view === 'grid' ? (
        <div className="product-grid">
          {items.map((product) => {
            const active = product.variants.filter((variant) => variant.active !== false);
            const stock = active.reduce((sum, variant) => sum + (variant.stock || 0), 0);
            const low = active.some((variant) => variant.stock <= variant.reorderLevel);
            return (
              <article className="product-card" key={product._id} onClick={() => navigate(`/products/${product._id}`)} tabIndex={0} role="button" onKeyDown={(event) => { if (event.key === 'Enter') navigate(`/products/${product._id}`); }}>
                <div className="product-card__visual">
                  <div className="product-card__flags">
                    <span className={`badge badge--${product.featured ? 'gold' : 'plain'}`}>{product.featured ? 'House edit' : product.productType === 'custom_service' ? 'Bespoke' : product.category}</span>
                    {low ? <span className="badge badge--clay"><AlertTriangle size={9} /> Low</span> : null}
                  </div>
                  {productImage(product) ? (
                    <img src={productImage(product)} alt={product.name} loading="lazy" style={{ objectPosition: productImagePosition(product) }} />
                  ) : (
                    <div className="photo-pending"><Shirt size={22} /><span>Photography pending</span><small>Add an approved image in the product record</small></div>
                  )}
                  <span className="product-card__cta">View the piece</span>
                </div>
                <div className="product-card__body">
                  <div className="between" style={{ alignItems: 'flex-start' }}>
                    <div>
                      <span className="product-card__kicker">{product.code} · {product.brand}</span>
                      <h3>{product.name}</h3>
                      <div className="product-card__meta"><span>{active.length} sizes</span><span>{[...new Set(active.map((variant) => variant.color))].slice(0, 3).join(' · ')}</span></div>
                    </div>
                    <strong className="product-card__price">{priceRange(product.variants)}</strong>
                  </div>
                  <div className="product-card__footer">
                    <div className="swatch-row" title="Available colours">
                      {[...new Set(active.map((variant) => variant.colorHex))].slice(0, 5).map((hex) => (
                        <span className="swatch" style={{ background: hex, width: 12, height: 12, flex: '0 0 12px' }} key={hex} />
                      ))}
                    </div>
                    <span className={`stock-line ${low ? 'is-low' : ''}`}>
                      <i><b style={{ width: `${Math.min(100, (stock / 40) * 100)}%` }} /></i>
                      {stock} on hand
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card card--flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Piece</th><th>Category</th><th>Colours</th><th>Sizes</th><th className="num">Retail</th><th className="num">On hand</th><th>State</th></tr></thead>
              <tbody>
                {items.map((product) => {
                  const active = product.variants.filter((variant) => variant.active !== false);
                  const stock = active.reduce((sum, variant) => sum + (variant.stock || 0), 0);
                  const low = active.some((variant) => variant.stock <= variant.reorderLevel);
                  return (
                    <tr key={product._id} className="clickable" onClick={() => navigate(`/products/${product._id}`)}>
                      <td><div className="row"><span className="product-thumb">{productImage(product) ? <img src={productImage(product)} alt="" loading="lazy" /> : <Shirt size={16} />}</span><div><strong>{product.name}</strong><div className="tiny muted">{product.code}</div></div></div></td>
                      <td className="small muted">{product.category}</td>
                      <td className="small muted">{[...new Set(active.map((variant) => variant.color))].join(', ')}</td>
                      <td className="small muted">{active.map((variant) => variant.size).join(' · ')}</td>
                      <td className="num">{priceRange(product.variants)}</td>
                      <td className="num" style={{ color: low ? 'var(--gold-deep)' : 'var(--ink)' }}>{stock}</td>
                      <td><span className={`badge badge--${product.active ? 'sage' : 'muted'}`}>{product.active ? 'Active' : 'Archived'}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination meta={data.meta} page={page} onPage={setPage} />
        </div>
      )}

      {view === 'grid' && data?.meta ? (
        <div className="card card--flush"><Pagination meta={data.meta} page={page} onPage={setPage} /></div>
      ) : null}

      {has('products.manage') ? (
        <NewProductModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onSaved={handleCreated}
          categories={categories}
        />
      ) : null}
    </div>
  );
}
