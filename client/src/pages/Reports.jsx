import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, IndianRupee, Layers, Percent, Printer, ReceiptText, Scissors, TrendingUp } from 'lucide-react';
import { buildQuery, get } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { compact, csvDownload, date, money, titleCase } from '../lib/format';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Segmented, Stat } from '../components/ui';

const COLORS = ['#d8be91', '#a9bda4', '#a1b9c3', '#cf9c87', '#8f927f'];

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      {payload.map((entry) => (
        <div key={entry.dataKey}>
          <i style={{ background: entry.color }} />
          <span style={{ color: 'var(--ivory-dim)' }}>{entry.name}</span>
          <span style={{ marginLeft: 'auto', paddingLeft: 16 }}>{money(entry.value)}</span>
        </div>
      ))}
    </div>
  );
}

function isoDaysAgo(days) {
  const value = new Date();
  value.setDate(value.getDate() - days);
  return value.toISOString().slice(0, 10);
}

export default function Reports() {
  const { has } = useAuth();
  const [from, setFrom] = useState(() => isoDaysAgo(29));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [range, setRange] = useState('30');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['reports', from, to],
    queryFn: async () => (await get(`/reports${buildQuery({ from, to })}`)).data,
  });

  const summary = data?.salesSummary || {};
  const series = data?.salesSeries || [];
  const categories = data?.categoryPerformance || [];
  const variants = data?.variantPerformance || [];
  const paymentMix = data?.paymentMix || [];
  const expenses = data?.expenseBreakdown || [];
  const stock = data?.stock || { totals: {}, byCategory: [], lowStock: [] };
  const fabrics = data?.fabrics || { balances: [] };
  const production = data?.production || [];
  const tailors = data?.tailorProductivity || [];
  const receivables = data?.receivables || { invoices: [], tailoring: [], total: 0 };
  const mix = data?.readyMadeVsCustom || [];
  const financeVisible = has('finance.view');

  const maxCategory = Math.max(1, ...categories.map((row) => row.value));
  const maxExpense = Math.max(1, ...expenses.map((row) => row.amount));
  const maxMethod = Math.max(1, ...paymentMix.map((row) => Math.abs(row.amount)));
  const totalMix = mix.reduce((sum, row) => sum + row.value, 0);
  const monthly = useMemo(() => {
    const map = new Map();
    series.forEach((row) => {
      const key = String(row.date).slice(0, 7);
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: new Date(`${key}-01T12:00:00`).toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
          retail: 0,
          bespoke: 0,
          invoices: 0,
          pieces: 0,
        });
      }
      const bucket = map.get(key);
      bucket.retail += row.retail || 0;
      bucket.bespoke += row.bespoke || 0;
      bucket.invoices += row.invoices || 0;
      bucket.pieces += row.pieces || 0;
    });
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  }, [series]);

  const setPreset = (value) => {
    setRange(value);
    const days = value === '7' ? 6 : value === '90' ? 89 : 29;
    setFrom(isoDaysAgo(days));
    setTo(new Date().toISOString().slice(0, 10));
  };

  const exportVariants = () => {
    csvDownload(`automora-variant-performance-${from}-to-${to}.csv`, variants.map((row) => ({
      name: row.name,
      sku: row.sku,
      size: row.size,
      colour: row.color,
      pieces: row.pieces,
      value: (row.value / 100).toFixed(2),
    })), [
      { key: 'name', label: 'Product' }, { key: 'sku', label: 'SKU' }, { key: 'size', label: 'Size' },
      { key: 'colour', label: 'Colour' }, { key: 'pieces', label: 'Pieces' }, { key: 'value', label: 'Value INR' },
    ]);
  };

  if (isLoading) {
    return <div className="page"><PageHeader eyebrow="The House · Insight" title="Reading the reports…" /><div className="card"><LoadingBlock lines={12} /></div></div>;
  }
  if (error) {
    return <div className="page"><PageHeader eyebrow="The House · Insight" title="Reports" /><div className="card"><ErrorState error={error} onRetry={refetch} /></div></div>;
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="The House · Insight"
        title={<>The season in <em>numbers.</em></>}
        description="Sales, stock, cloth, production and client balances — read from the live ledger, never a static sheet."
        actions={
          <div className="btn-row">
            <button type="button" className="btn btn--ghost" onClick={() => window.print()}><Printer size={14} /> Print</button>
            <button type="button" className="btn btn--ghost" onClick={exportVariants} disabled={!variants.length}><Download size={14} /> Variant CSV</button>
          </div>
        }
      />

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <span className="field__label">From</span>
            <input className="input input--sm" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setRange('custom'); }} style={{ width: 150 }} aria-label="From date" />
            <span className="field__label">To</span>
            <input className="input input--sm" type="date" value={to} onChange={(event) => { setTo(event.target.value); setRange('custom'); }} style={{ width: 150 }} aria-label="To date" />
            <Segmented
              label="Report period"
              value={range}
              onChange={setPreset}
              options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]}
            />
          </div>
          <span className="tiny faint">{date(data?.range?.from)} — {date(data?.range?.to)} · {data?.mode} view</span>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Net sales" value={money(summary.netSales || 0)} foot={`${summary.invoices || 0} invoices · ${summary.pieces || 0} pieces`} icon={ReceiptText} />
        <Stat label="Average ticket" value={money(summary.averageTicket || 0)} foot="Per invoice" icon={IndianRupee} />
        <Stat label="Tax written" value={money(summary.tax || 0)} foot={`On ${money(summary.taxable || 0)} taxable`} icon={Percent} />
        <Stat label={financeVisible ? 'Expenses' : 'Bespoke contracted'} value={financeVisible ? money(summary.totalExpenses || 0) : money(summary.tailoringContracted || 0)} foot={financeVisible ? 'Selected period' : `${summary.tailoringActive || 0} active commissions`} icon={financeVisible ? Layers : Scissors} />
      </div>

      <div className="grid-3">
        <div className="card card--pad">
          <div className="section-title"><h2>Sales flow</h2><span>Retail + bespoke</span></div>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 10, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="reportRetail" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#d8be91" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#d8be91" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="reportBespoke" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a9bda4" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#a9bda4" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(241,234,221,0.06)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#92968a' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 9, fill: '#92968a' }} axisLine={false} tickLine={false} tickFormatter={(value) => compact(value).replace('₹', '')} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="retail" name="Retail" stroke="#d8be91" strokeWidth={1.6} fill="url(#reportRetail)" />
                <Area type="monotone" dataKey="bespoke" name="Bespoke" stroke="#a9bda4" strokeWidth={1.6} fill="url(#reportBespoke)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card card--pad">
          <div className="section-title"><h2>Category performance</h2><span>Net value</span></div>
          <div className="finance-methods">
            {categories.length ? categories.map((row) => (
              <div className="method-row" key={row.name}>
                <span>{row.name}</span>
                <div className="meter-bar"><i style={{ width: `${Math.round((row.value / maxCategory) * 100)}%` }} /></div>
                <strong>{money(row.value)}</strong>
              </div>
            )) : <p className="small muted">No category sales in this period.</p>}
          </div>
          <div className="divider" />
          <div className="totals-row"><span>Ready-made</span><strong>{money(mix.find((row) => row.name === 'Ready-made')?.value || 0)}</strong></div>
          <div className="totals-row"><span>Bespoke delivered</span><strong>{money(mix.find((row) => row.name === 'Bespoke delivered')?.value || 0)}</strong></div>
        </div>

        <div className="card card--pad">
          <div className="section-title"><h2>Payment mix</h2><span>{paymentMix.reduce((sum, row) => sum + row.count, 0)} receipts</span></div>
          <div className="finance-methods">
            {paymentMix.length ? paymentMix.map((row) => (
              <div className="method-row" key={row._id}>
                <span>{titleCase(row._id)}</span>
                <div className="meter-bar"><i style={{ width: `${Math.round((Math.abs(row.amount) / maxMethod) * 100)}%` }} /></div>
                <strong>{money(Math.abs(row.amount))}</strong>
              </div>
            )) : <p className="small muted">No receipts in this period.</p>}
          </div>
          <div className="divider" />
          <div className="totals-row"><span>Ready-made vs bespoke</span><strong>{totalMix ? `${Math.round(((mix[0]?.value || 0) / totalMix) * 100)}% / ${Math.round(((mix[1]?.value || 0) / totalMix) * 100)}%` : '—'}</strong></div>
        </div>
      </div>

      <div className="card card--flush">
        <div className="card__head"><h3>Monthly rhythm</h3><span>{monthly.length} month{monthly.length === 1 ? '' : 's'} · bespoke is contracted value</span></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Month</th><th className="num">Retail</th><th className="num">Bespoke contracted</th><th className="num">Total trade</th><th className="num">Invoices</th><th className="num">Pieces</th></tr></thead>
            <tbody>
              {monthly.map((row) => (
                <tr key={row.key}>
                  <td className="strong">{row.label}</td>
                  <td className="num">{money(row.retail)}</td>
                  <td className="num">{money(row.bespoke)}</td>
                  <td className="num">{money(row.retail + row.bespoke)}</td>
                  <td className="num">{row.invoices}</td>
                  <td className="num">{row.pieces}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="tiny faint" style={{ padding: '0 16px 14px' }}>Net sales above is ready-made gross less returns. Bespoke is the value of orders booked in the month, not recognised delivered revenue.</p>
      </div>

      <div className="grid-2">
        <div className="card card--flush">
          <div className="card__head"><h3>Variant performance</h3><span>Top {Math.min(10, variants.length)}</span></div>
          {variants.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Piece</th><th>Size / colour</th><th className="num">Pieces</th><th className="num">Value</th></tr></thead>
                <tbody>
                  {variants.slice(0, 10).map((row) => (
                    <tr key={row.sku}><td><strong>{row.name}</strong><div className="tiny faint">{row.sku}</div></td><td className="small muted">{row.size} / {row.color}</td><td className="num">{row.pieces}</td><td className="num">{money(row.value)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No variant sales" description="Billed pieces will rank here." icon={TrendingUp} />}
        </div>

        <div className="card card--flush">
          <div className="card__head"><h3>Stock by category</h3><span>{stock.totals?.units || 0} units</span></div>
          {stock.byCategory?.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Category</th><th className="num">SKUs</th><th className="num">Units</th><th className="num">Cost value</th><th className="num">Retail value</th></tr></thead>
                <tbody>
                  {stock.byCategory.map((row) => (
                    <tr key={row._id}><td><strong>{row._id}</strong></td><td className="num">{row.skus}</td><td className="num">{row.units}</td><td className="num">{money(row.value)}</td><td className="num">{money(row.retailValue)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No stock" description="The rail is empty." icon={Layers} />}
        </div>
      </div>

      <div className="grid-2">
        <div className="card card--flush">
          <div className="card__head"><h3>Production pipeline</h3><span>{summary.tailoringActive || 0} active</span></div>
          <div style={{ padding: 16 }} className="finance-methods">
            {production.map((row) => (
              <div className="method-row" key={row.key}>
                <span>{row.label}</span>
                <div className="meter-bar"><i style={{ width: `${Math.min(100, row.count * 12)}%` }} /></div>
                <strong>{row.count}</strong>
              </div>
            ))}
          </div>
          <div className="table-wrap">
            <table className="table table--mini">
              <thead><tr><th>Tailor</th><th className="num">Active</th><th className="num">Completed</th><th className="num">Due soon</th><th className="num">Overdue</th></tr></thead>
              <tbody>
                {tailors.map((row) => (
                  <tr key={row.tailor}><td><strong>{row.tailor}</strong></td><td className="num">{row.active}</td><td className="num">{row.completed}</td><td className="num">{row.dueSoon}</td><td className="num" style={{ color: row.overdue ? 'var(--clay)' : undefined }}>{row.overdue}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card card--flush">
          <div className="card__head"><h3>Cloth ledger</h3><span>{Number(fabrics.totalAvailable || 0).toFixed(1)}m available</span></div>
          {fabrics.balances?.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Fabric</th><th className="num">Available</th><th className="num">Reserved</th><th className="num">Wastage</th><th className="num">Value</th></tr></thead>
                <tbody>
                  {fabrics.balances.map((row) => (
                    <tr key={row._id}><td><strong>{row.name}</strong><div className="tiny faint">{row.code} · {row.fabricType}</div></td><td className="num">{Number(row.availableQty || 0).toFixed(1)}m</td><td className="num">{Number(row.reservedQty || 0).toFixed(1)}m</td><td className="num">{row.wastagePercent || 0}%</td><td className="num">{money(row.value)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No cloth" description="Roll balances will appear here." icon={Layers} />}
        </div>
      </div>

      <div className="grid-2">
        <div className="card card--flush">
          <div className="card__head"><h3>Low stock</h3><span>{stock.lowStock?.length || 0} lines</span></div>
          {stock.lowStock?.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Piece</th><th>Size / colour</th><th className="num">On hand</th><th className="num">Reorder</th></tr></thead>
                <tbody>
                  {stock.lowStock.map((row) => (
                    <tr key={row.sku}><td><strong>{row.name}</strong><div className="tiny faint">{row.sku}</div></td><td className="small muted">{row.size} / {row.color}</td><td className="num" style={{ color: 'var(--gold)' }}>{row.stock}</td><td className="num">{row.reorderLevel}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Stock is healthy" description="Nothing sits below the reorder line." icon={Layers} />}
        </div>

        <div className="card card--flush">
          <div className="card__head"><h3>{financeVisible ? 'Expense ledger' : 'Client balances'}</h3><span>{financeVisible ? money(summary.totalExpenses || 0) : money(receivables.total || 0)}</span></div>
          {financeVisible ? (
            <div style={{ padding: 16 }} className="finance-methods">
              {expenses.length ? expenses.map((row) => (
                <div className="method-row" key={row._id}>
                  <span>{titleCase(row._id)}</span>
                  <div className="meter-bar"><i style={{ width: `${Math.round((row.amount / maxExpense) * 100)}%` }} /></div>
                  <strong>{money(row.amount)}</strong>
                </div>
              )) : <p className="small muted">No expenses in this period.</p>}
            </div>
          ) : (
            <div style={{ padding: 16 }} className="stack-sm">
              {receivables.invoices?.slice(0, 5).map((row) => (
                <div className="ledger-row" key={row._id}><div className="ledger-row__main"><strong>{row.customerSnapshot?.name || 'Client'}</strong><span>{row.invoiceNumber} · {date(row.invoiceDate)}</span></div><div className="ledger-row__side"><strong>{money(row.balance)}</strong><span>of {money(row.total)}</span></div></div>
              ))}
              {!receivables.invoices?.length ? <p className="small muted">No client balances outstanding.</p> : null}
            </div>
          )}
        </div>
      </div>

      <div className="card card--pad">
        <div className="section-title"><h2>Commission health</h2><span>{summary.overdueOrders || 0} overdue</span></div>
        <div className="report-hero">
          <div><span className="tiny faint">Contracted</span><strong style={{ fontFamily: 'var(--serif)', fontSize: 26, display: 'block' }}>{money(summary.tailoringContracted || 0)}</strong></div>
          <div><span className="tiny faint">Delivered</span><strong style={{ fontFamily: 'var(--serif)', fontSize: 26, display: 'block' }}>{money(summary.tailoringDelivered || 0)}</strong></div>
          <div><span className="tiny faint">Outstanding</span><strong style={{ fontFamily: 'var(--serif)', fontSize: 26, display: 'block', color: 'var(--gold)' }}>{money(summary.tailoringOutstanding || 0)}</strong></div>
        </div>
      </div>

      {!financeVisible ? <div className="notice-banner">Expense and profit figures are hidden for your role. Ask the owner for finance visibility.</div> : null}
      {data?.mode === 'operations' ? <div className="notice-banner">This is the operations view of reports; financial fields are withheld by permission.</div> : null}
    </div>
  );
}
