import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  IndianRupee,
  Layers,
  Package,
  Scissors,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  WalletCards,
} from 'lucide-react';
import { get } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { compact, date, dayLabel, money, relative, timeOnly } from '../lib/format';
import { EDITORIAL } from '../lib/imagery';
import { EmptyState, ErrorState, LoadingBlock, Stat, StatusBadge } from '../components/ui';

const CHART_COLORS = ['#d8be91', '#a9bda4', '#a1b9c3', '#cf9c87', '#8f927f'];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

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

export default function Dashboard() {
  const { user, has, hasAny } = useAuth();
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await get('/dashboard')).data,
  });

  const featured = data?.lowStockItems?.[0];
  const greetingText = useMemo(() => greeting(), []);

  if (isLoading) {
    return (
      <div className="page">
        <div className="skeleton" style={{ height: 66, maxWidth: 420 }} />
        <div className="skeleton" style={{ height: 330 }} />
        <div className="stat-grid">
          {[0, 1, 2, 3].map((key) => <div className="skeleton" key={key} style={{ height: 108 }} />)}
        </div>
        <LoadingBlock lines={5} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }

  const { mode, kpis, salesSeries = [], categoryMix = [], production = [], lowStockItems = [], topProducts = [], upcomingDeliveries = [], appointments = [], recentInvoices = [], recentOrders = [], recentPayments = [], recentMovements = [] } = data;

  const isManagement = mode === 'management';
  const isInventory = mode === 'inventory';
  const isSales = mode === 'sales';
  const firstName = user?.name?.split(' ')[0] || '';

  const headline = isInventory
    ? 'Every piece, accounted for.'
    : isManagement
      ? 'The house, in good order.'
      : 'Your counter, in good order.';

  const subline = isInventory
    ? `${kpis.units || kpis.stockUnits} pieces on the floor across ${kpis.skus} stock lines. ${kpis.lowStock || 0} piece${kpis.lowStock === 1 ? '' : 's'} approaching the reorder line.`
    : isManagement
      ? `The month has written ${money(kpis.revenue)} across ready-made and bespoke. ${kpis.activeOrders} commissions are in the atelier, ${kpis.retailPieces} pieces have left the floor.`
      : `${money(kpis.revenue)} billed this month across ${kpis.retailInvoices || 0} invoice${kpis.retailInvoices === 1 ? '' : 's'}. ${kpis.activeOrders || 0} bespoke commission${kpis.activeOrders === 1 ? '' : 's'} in the atelier.`;

  const pageNote = isInventory
    ? 'Every piece on the floor, counted and held.'
    : isManagement
      ? 'A considered view of the house — the counter, the atelier and the ledger.'
      : 'Your day at the counter — sales, fittings and the client book.';

  const thirdFigure = isManagement
    ? { value: compact(kpis.collected), label: 'Collected' }
    : isInventory
      ? { value: kpis.skus || 0, label: 'Stock lines' }
      : { value: compact(kpis.revenue), label: 'Billed' };

  const cards = isInventory
    ? [
        { label: 'Pieces on hand', value: (kpis.stockUnits || 0).toLocaleString('en-IN'), foot: `${kpis.skus || 0} stock lines`, icon: Package },
        { label: 'Stock at cost', value: compact(kpis.stockValue), foot: 'Weighted purchase value', icon: IndianRupee },
        { label: 'Low stock', value: kpis.lowStock || 0, foot: `${kpis.outOfStock || 0} out of stock`, icon: AlertTriangle, tone: 'var(--clay)' },
        { label: 'Awaiting approval', value: kpis.pendingAdjustments || 0, foot: 'Stock adjustments', icon: Layers },
      ]
    : [
        { label: 'Month revenue', value: compact(kpis.revenue), foot: <><span className={kpis.revenueGrowth >= 0 ? 'up' : 'down'}>{kpis.revenueGrowth >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />} {Math.abs(kpis.revenueGrowth || 0)}%</span> against the previous month</>, icon: IndianRupee },
        { label: isManagement ? 'Receivables' : 'Pieces sold', value: isManagement ? compact(kpis.receivables) : (kpis.retailPieces || 0), foot: isManagement ? 'Across retail and bespoke' : 'Ready-made this month', icon: isManagement ? WalletCards : Package },
        { label: 'In the atelier', value: kpis.activeOrders || 0, foot: 'Active commissions', icon: Scissors },
        { label: 'Client book', value: kpis.clients || 0, foot: 'House clients', icon: Users },
      ];

  const salesData = salesSeries.map((day) => ({
    ...day,
    retail: day.retail / 100,
    bespoke: day.bespoke / 100,
  }));

  return (
    <div className="page dashboard-page">
      <header className="dashboard-head">
        <div>
          <span className="eyebrow">{date(new Date(), 'EEEE, dd MMMM')}</span>
          <h1>{greetingText}, <em>{firstName}.</em></h1>
          <p>{pageNote}</p>
        </div>
        <div className="dashboard-head__actions">
          {has('pos.sell') ? <button type="button" className="btn btn--primary" onClick={() => navigate('/pos')}>New sale <ArrowRight size={14} /></button> : null}
          {has('tailoring.manage') ? <button type="button" className="btn btn--ghost" onClick={() => navigate('/tailoring?new=1')}>New commission</button> : null}
          {has('appointments.manage') ? <button type="button" className="btn btn--quiet" onClick={() => navigate('/appointments')}>Today’s fittings</button> : null}
        </div>
      </header>

      <section className="editorial-hero">
        <div className="editorial-hero__copy">
          <span className="eyebrow">The month so far · {date(data?.range?.to || new Date(), 'MMMM yyyy')}</span>
          <h2>{headline.split(',')[0]},<br /><em>{headline.split(', ')[1] || 'in order.'}</em></h2>
          <p>{subline}</p>
          <div className="editorial-hero__figures">
            <div><strong>{kpis.retailPieces || 0}</strong><span>Pieces out</span></div>
            <div><strong>{kpis.activeOrders || 0}</strong><span>Atelier orders</span></div>
            <div><strong>{thirdFigure.value}</strong><span>{thirdFigure.label}</span></div>
          </div>
          <div className="editorial-hero__actions">
            {has('reports.view') ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/reports')}>Read the full report <ArrowRight size={13} /></button> : null}
            {featured ? <button type="button" className="link tiny" onClick={() => navigate(`/products/${featured._id}`)}>{featured.name} · reorder attention</button> : null}
          </div>
        </div>
        <div className="editorial-hero__photo">
          <img
            src={isInventory ? EDITORIAL.fabricRolls : isManagement ? EDITORIAL.fitting : EDITORIAL.measuring}
            alt={isInventory ? 'Fabric rolls in the cloth library' : isManagement ? 'A fitting in the Automora atelier' : 'A client being measured in the Automora fitting room'}
          />
          <div className="editorial-hero__caption">
            <span>{isInventory ? 'The cloth library' : isManagement ? 'The atelier floor' : 'The fitting room'}</span>
            <strong>{isInventory ? 'Cloth, counted and held.' : isManagement ? 'Cut, fitted, delivered.' : 'Measured, then made.'}</strong>
          </div>
        </div>
      </section>

      <div className="stat-grid">
        {cards.map((card) => (
          <Stat key={card.label} label={card.label} value={card.value} foot={card.foot} icon={card.icon} tone={card.tone} />
        ))}
      </div>

      {isInventory ? (
        <>
          <div className="split">
            <div className="card card--flush">
              <div className="card__head">
                <h3>Stock by category</h3>
                <span>At purchase value</span>
              </div>
              <div className="card__body">
                <div className="split--even" style={{ display: 'grid', gap: 6 }}>
                  <div>
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie data={categoryMix} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={2} stroke="none">
                          {categoryMix.map((entry, index) => (
                            <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={({ active, payload }) => active && payload?.length ? (
                          <div className="chart-tooltip">
                            <strong>{payload[0].name}</strong>
                            <div>{money(payload[0].value)} · {payload[0].payload.units} pieces</div>
                          </div>
                        ) : null} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="stack-sm" style={{ alignSelf: 'center' }}>
                    <div className="legend" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 9 }}>
                      {categoryMix.map((entry, index) => (
                        <span key={entry.name}>
                          <i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
                          <span style={{ minWidth: 92 }}>{entry.name}</span>
                          <b className="mono" style={{ color: 'var(--ivory)', marginLeft: 8 }}>{entry.units} pcs</b>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="card card--flush">
              <div className="card__head">
                <h3>Reorder attention</h3>
                <span>{lowStockItems.length} flagged</span>
              </div>
              {lowStockItems.length ? (
                <div className="list">
                  {lowStockItems.map((item) => (
                    <Link className="list-row" key={item.variant?._id || item._id} to={`/products/${item._id}`}>
                      <span className="list-row__icon"><Package size={15} /></span>
                      <span className="list-row__main">
                        <strong>{item.name}</strong>
                        <span>{item.variant?.size} / {item.variant?.color} · {item.code}</span>
                      </span>
                      <span className="list-row__side">
                        <strong style={{ color: item.variant?.stock === 0 ? 'var(--clay)' : 'var(--gold)' }}>{item.variant?.stock ?? item.stock}</strong>
                        <span className="tiny faint">Reorder at {item.variant?.reorderLevel ?? item.reorderLevel}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState title="Nothing below the line" description="Every stock line sits comfortably above its reorder level." icon={Package} />
              )}
            </div>
          </div>

          <div className="card card--flush">
            <div className="card__head">
              <h3>Recent stock movements</h3>
              <Link className="link tiny" to="/inventory">Full ledger <ArrowUpRight size={11} /></Link>
            </div>
            {recentMovements.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Piece</th><th>Movement</th><th>Reference</th><th className="num">Change</th><th className="num">Balance</th><th>When</th></tr></thead>
                  <tbody>
                    {recentMovements.map((movement) => (
                      <tr key={movement._id}>
                        <td><strong>{movement.productName}</strong><div className="tiny muted">{movement.sku}</div></td>
                        <td><StatusBadge status={movement.type} /></td>
                        <td className="small muted">{movement.referenceNumber || '—'}</td>
                        <td className="num" style={{ color: movement.quantity > 0 ? 'var(--sage)' : 'var(--clay)' }}>{movement.quantity > 0 ? '+' : ''}{movement.quantity}</td>
                        <td className="num">{movement.balanceAfter}</td>
                        <td className="small muted nowrap">{relative(movement.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState title="No movements yet" description="Receipts, sales and adjustments will appear here." icon={Layers} />}
          </div>
        </>
      ) : (
        <>
          <div className="split split--stretch">
            <div className="card card--flush">
              <div className="card__head">
                <h3>Trade, last fourteen days</h3>
                <span>Ready-made & bespoke</span>
              </div>
              <div className="card__body">
                <div className="chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={salesData} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="retailFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#d8be91" stopOpacity={0.34} />
                          <stop offset="100%" stopColor="#d8be91" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="bespokeFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#a9bda4" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="#a9bda4" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                      <YAxis tickLine={false} axisLine={false} tickFormatter={(value) => compact(value * 100)} width={58} />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="retail" name="Ready-made" stroke="#d8be91" strokeWidth={1.8} fill="url(#retailFill)" />
                      <Area type="monotone" dataKey="bespoke" name="Bespoke" stroke="#a9bda4" strokeWidth={1.5} fill="url(#bespokeFill)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="legend" style={{ marginTop: 8 }}>
                  <span><i style={{ background: '#d8be91' }} /> Ready-made</span>
                  <span><i style={{ background: '#a9bda4' }} /> Bespoke</span>
                </div>
              </div>
            </div>

            <div className="card card--flush">
              <div className="card__head">
                <h3>{isManagement ? 'Atelier pipeline' : 'Pieces in demand'}</h3>
                {isManagement
                  ? <Link className="link tiny" to="/production">Open board <ArrowUpRight size={11} /></Link>
                  : <Link className="link tiny" to="/products">Open catalogue <ArrowUpRight size={11} /></Link>}
              </div>
              {isManagement ? (
                <div className="card__body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {production.length ? (
                    <>
                      <div className="pipeline">
                        {production.map((stage) => {
                          const max = Math.max(...production.map((row) => row.count), 1);
                          return (
                            <div className="pipeline__row" key={stage.key}>
                              <span>{stage.label}</span>
                              <span className="pipeline__bar"><i style={{ width: `${(stage.count / max) * 100}%` }} /></span>
                              <strong>{stage.count}</strong>
                            </div>
                          );
                        })}
                      </div>
                      <div className="divider" />
                      <div className="between">
                        <div>
                          <div className="tiny faint">Active commissions</div>
                          <div className="serif" style={{ fontSize: 27, lineHeight: 1.2 }}>{kpis.activeOrders}</div>
                        </div>
                        <div className="right">
                          <div className="tiny faint">Bespoke contracted</div>
                          <div className="serif" style={{ fontSize: 21, lineHeight: 1.3 }}>{compact(kpis.bespokeContracted)}</div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <EmptyState title="The atelier is quiet" description="New commissions will appear on the production board." icon={Scissors} />
                  )}
                </div>
              ) : topProducts.length ? (
                <div className="list">
                  {topProducts.map((item) => (
                    <Link className="list-row" to="/products" key={item._id}>
                      <span className="list-row__icon"><Package size={15} /></span>
                      <span className="list-row__main">
                        <strong>{item.name}</strong>
                        <span>{item.size} / {item.color} · {item._id}</span>
                      </span>
                      <span className="list-row__side">
                        <strong>{item.pieces} pcs</strong>
                        <span className="tiny faint">{money(item.value)}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState title="No pieces sold yet" description="The first fortnight of trade will rank here." icon={Package} />
              )}
            </div>
          </div>

          <div className="split split--wide-left">
            <div className="card card--flush">
              <div className="card__head">
                <h3>Latest invoices</h3>
                <Link className="link tiny" to="/invoices">All invoices <ArrowUpRight size={11} /></Link>
              </div>
              {recentInvoices.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Invoice</th><th>Client</th><th>Date</th><th className="num">Total</th><th className="num">Balance</th><th>Status</th></tr></thead>
                    <tbody>
                      {recentInvoices.map((invoice) => (
                        <tr key={invoice._id} className="clickable" onClick={() => navigate(`/invoices?invoice=${invoice._id}`)}>
                          <td><span className="link">{invoice.invoiceNumber}</span></td>
                          <td>{invoice.customerSnapshot?.name || 'Walk-in'}</td>
                          <td className="small muted nowrap">{date(invoice.invoiceDate, 'dd MMM')}</td>
                          <td className="num">{money(invoice.total)}</td>
                          <td className="num" style={{ color: invoice.balance > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(invoice.balance)}</td>
                          <td><StatusBadge status={invoice.paymentStatus} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <EmptyState title="No invoices yet" description="The first sale of the day will appear here." icon={Package} />}
            </div>

            <div className="card card--flush">
              <div className="card__head">
                <h3>For the fitting room</h3>
                <span>{upcomingDeliveries.length ? `Next ${upcomingDeliveries.length}` : 'Agenda'}</span>
              </div>
              <div className="list">
                {upcomingDeliveries.slice(0, 3).map((order) => (
                  <Link to={`/tailoring?order=${order._id}`} className="list-row" key={order._id}>
                    <span className="list-row__icon"><Scissors size={15} /></span>
                    <span className="list-row__main">
                      <strong>{order.customerSnapshot?.name}</strong>
                      <span>{order.garmentType} · {order.orderNumber}</span>
                    </span>
                    <span className="list-row__side">
                      <strong>{dayLabel(order.deliveryDate)}</strong>
                      <StatusBadge status={order.priority} />
                    </span>
                  </Link>
                ))}
                {appointments.slice(0, 3).map((appointment) => (
                  <Link to="/appointments" className="list-row" key={appointment._id}>
                    <span className="list-row__icon"><CalendarDays size={15} /></span>
                    <span className="list-row__main">
                      <strong>{appointment.customerName}</strong>
                      <span>{appointment.type} · {appointment.tailorName || 'House atelier'}</span>
                    </span>
                    <span className="list-row__side">
                      <strong>{timeOnly(appointment.scheduledAt)}</strong>
                      <span className="tiny faint">{dayLabel(appointment.scheduledAt)}</span>
                    </span>
                  </Link>
                ))}
                {!upcomingDeliveries.length && !appointments.length ? (
                  <EmptyState title="Nothing on the rail" description="Fittings and deliveries will be collected here." icon={CalendarDays} />
                ) : null}
              </div>
            </div>
          </div>

          {isManagement ? (
            <div className="split split--even">
              <div className="card card--flush">
                <div className="card__head">
                  <h3>Recent receipts</h3>
                  <span>Counter & transfers</span>
                </div>
                {recentPayments.length ? (
                  <div className="ledger-list" style={{ padding: '6px 18px' }}>
                    {recentPayments.slice(0, 5).map((payment) => (
                      <div className="ledger-row" key={payment._id}>
                        <div className="ledger-row__main">
                          <strong>{payment.customerName || payment.supplierName || 'House entry'}</strong>
                          <span>{payment.receiptNumber} · {payment.method?.replace('_', ' ')}</span>
                        </div>
                        <div className="ledger-row__side">
                          <strong>{money(payment.amount)}</strong>
                          <span>{relative(payment.date || payment.createdAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState title="No receipts" description="Collections will appear here as they are posted." icon={WalletCards} />}
              </div>
              <div className="card card--flush">
                <div className="card__head">
                  <h3>Cloth & colour</h3>
                  <span>Pieces sold this month</span>
                </div>
                <div className="card__body">
                  <div className="chart chart--sm" style={{ height: 198 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={categoryMix} dataKey="pieces" nameKey="name" innerRadius={48} outerRadius={76} paddingAngle={3} stroke="none">
                          {categoryMix.map((entry, index) => <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}
                        </Pie>
                        <Tooltip content={({ active, payload }) => active && payload?.length ? (
                          <div className="chart-tooltip"><strong>{payload[0].name}</strong><div>{payload[0].value} pieces · {money(payload[0].payload.value)}</div></div>
                        ) : null} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="legend" style={{ justifyContent: 'center' }}>
                    {categoryMix.map((entry, index) => (
                      <span key={entry.name}><i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} /> {entry.name}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}

      <p className="tiny faint center" style={{ letterSpacing: '0.12em', textTransform: 'uppercase', marginTop: 6 }}>
        <Sparkles size={11} style={{ display: 'inline', marginRight: 6, verticalAlign: -1 }} />
        Live figures drawn from the house records · updated {relative(data?.range?.to || new Date())}
      </p>
    </div>
  );
}
