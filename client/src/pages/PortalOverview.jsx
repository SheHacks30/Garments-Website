import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeIndianRupee,
  CalendarClock,
  Check,
  MessageSquareText,
  PackageCheck,
  Scissors,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { get } from '../lib/api';
import { date, money, PRODUCTION_STAGES, relative, titleCase } from '../lib/format';
import { EDITORIAL } from '../lib/imagery';
import ModuleBanner from '../components/ModuleBanner';
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Stat,
  StatusBadge,
} from '../components/ui';

const stageIndexFor = (order) => {
  const key = order.jobCard?.currentStage || order.status;
  const index = PRODUCTION_STAGES.findIndex((stage) => stage.key === key);
  return index >= 0 ? index : 0;
};

function OrderProgress({ order }) {
  if (order.status === 'cancelled') {
    return <div className="notice-banner"><span>This commission was cancelled. Please contact the atelier with any questions.</span></div>;
  }
  const index = stageIndexFor(order);
  const current = PRODUCTION_STAGES[index];
  const delivered = order.status === 'delivered';
  return (
    <div className="portal-progress-wrap">
      <div className="portal-progress" aria-label={`Making stage: ${current?.label || titleCase(order.status)}`}>
        {PRODUCTION_STAGES.map((stage, step) => (
          <span
            key={stage.key}
            className={`portal-progress__step ${step <= index ? 'is-done' : ''} ${step === index ? 'is-current' : ''}`}
            title={stage.label}
          />
        ))}
      </div>
      <div className="row between" style={{ marginTop: 7 }}>
        <span className="tiny" style={{ color: 'var(--ink)', fontWeight: 650 }}>
          {delivered ? 'Delivered with care' : current?.label || titleCase(order.status)}
        </span>
        <span className="tiny faint">{delivered ? 'Complete' : `Stage ${index + 1} of ${PRODUCTION_STAGES.length}`}</span>
      </div>
    </div>
  );
}

function OrderCard({ order }) {
  const unread = order.messageSummary?.unread || 0;
  return (
    <article className="card card--pad portal-order-card">
      <div className="row between" style={{ alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <span className="eyebrow">{order.orderNumber} · {order.garmentType}</span>
          <h3 className="portal-order-card__title">{order.style?.name || `${order.garmentType} commission`}</h3>
          <p className="small muted" style={{ marginTop: 4 }}>
            Booked {date(order.bookingDate)} · Promised {date(order.deliveryDate)}
            {order.quantity > 1 ? ` · ${order.quantity} pieces` : ''}
          </p>
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {order.priority !== 'standard' ? <StatusBadge status={order.priority} /> : null}
          <StatusBadge status={order.status} />
        </div>
      </div>

      <div className="portal-order-card__grid">
        <div>
          <div className="portal-label">Making journey</div>
          <OrderProgress order={order} />
          <div className="portal-order-card__tailor">
            <span className="avatar" style={{ background: 'var(--surface-2)', color: 'var(--gold-deep)' }}>
              <Scissors size={14} strokeWidth={1.6} />
            </span>
            <div>
              <span className="tiny faint" style={{ display: 'block' }}>Tailor assigned</span>
              <strong>{order.tailor?.name || 'Atelier queue'}</strong>
            </div>
            {order.fabric?.name ? <span className="tag" style={{ marginLeft: 'auto' }}>{order.fabric.name}{order.fabric.color ? ` · ${order.fabric.color}` : ''}</span> : null}
          </div>
        </div>
        <div className="portal-money-box">
          <div className="portal-label">Order value</div>
          <div className="row between"><span className="small muted">Total</span><strong>{money(order.total)}</strong></div>
          <div className="row between"><span className="small muted">Paid</span><strong>{money(order.paid)}</strong></div>
          <div className="row between"><span className="small muted">Balance</span><strong style={{ color: order.balance > 0 ? 'var(--gold-deep)' : 'var(--sage)' }}>{money(order.balance)}</strong></div>
        </div>
      </div>

      {unread > 0 ? (
        <div className="portal-unread-line">
          <MessageSquareText size={14} />
          <span>{unread} new {unread === 1 ? 'reply' : 'replies'} from {order.tailor?.name || 'your tailor'}</span>
        </div>
      ) : null}

      <div className="btn-row" style={{ marginTop: 4 }}>
        <Link className="btn btn--ghost btn--sm" to={`/portal/orders#order-${order._id}`}>
          <PackageCheck size={13} /> Follow every detail
        </Link>
        {order.canMessage ? (
          <Link className="btn btn--primary btn--sm" to={`/portal/messages?order=${order._id}`}>
            <MessageSquareText size={13} /> Message {order.tailor?.name?.split(' ')[0] || 'tailor'}
          </Link>
        ) : (
          <span className="tiny faint">A tailor will be assigned before the conversation opens.</span>
        )}
      </div>
    </article>
  );
}

export default function PortalOverview() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['portal', 'overview'],
    queryFn: async () => (await get('/portal/overview')).data,
  });

  if (isLoading) {
    return (
      <div className="page">
        <PageHeader eyebrow="Client Atelier" title="Opening your order book…" />
        <div className="card"><LoadingBlock lines={10} /></div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Client Atelier" title="Your order book is unavailable." />
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      </div>
    );
  }

  const { customer, summary, orders, appointments } = data;
  const activeOrders = orders.filter((order) => !['delivered', 'cancelled'].includes(order.status));
  const pastOrders = orders.filter((order) => ['delivered', 'cancelled'].includes(order.status));
  const upcoming = appointments
    .filter((appointment) => appointment.status === 'scheduled' && new Date(appointment.scheduledAt) >= new Date())
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  const firstName = customer.name.split(/\s+/)[0];
  const latestMessages = activeOrders
    .filter((order) => order.messageSummary?.lastMessageAt)
    .sort((a, b) => new Date(b.messageSummary.lastMessageAt) - new Date(a.messageSummary.lastMessageAt))
    .slice(0, 3);

  return (
    <div className="page">
      <PageHeader
        eyebrow={`Client Atelier · ${customer.code}`}
        title={<>Welcome, <em>{firstName}.</em></>}
        description="Every commission, fitting, payment and note from your tailor — gathered in one private place. Follow the making of each piece as it happens."
        actions={
          <>
            <Link className="btn btn--ghost" to="/portal/orders"><PackageCheck size={14} /> My orders</Link>
            <Link className="btn btn--primary" to="/portal/messages">
              <MessageSquareText size={14} />
              {summary.unreadMessages > 0 ? `Messages · ${summary.unreadMessages} new` : 'Messages'}
            </Link>
          </>
        }
      />

      <ModuleBanner
        image={EDITORIAL.measuring}
        eyebrow="Your private order book"
        title="Every stitch, in view."
        copy="From the first measurement to the final press, see the price, the cloth, the tailor and every hand that carries your commission."
        stat={summary.activeOrders || '—'}
        statLabel="commissions in motion"
        action={<span className="tag">Fit · Make · Finish</span>}
        position="center 35%"
      />

      <div className="stat-grid">
        <Stat
          label="Commissions in motion"
          value={summary.activeOrders}
          foot={`${summary.orders} bespoke ${summary.orders === 1 ? 'order' : 'orders'} on record`}
          icon={Scissors}
        />
        <Stat
          label="Account value"
          value={money(summary.totalValue)}
          foot="Bespoke commissions and ready-to-wear"
          icon={BadgeIndianRupee}
        />
        <Stat
          label="Paid to date"
          value={money(summary.totalPaid)}
          foot={`Across ${summary.orders} bespoke and ${summary.retailPurchases} ready-to-wear`}
          icon={Wallet}
        />
        <Stat
          label="Outstanding balance"
          value={money(summary.outstanding)}
          foot={summary.outstanding > 0 ? 'Settle at collection or anytime at the house' : 'All settled — thank you'}
          icon={Check}
          tone={summary.outstanding > 0 ? 'var(--gold-deep)' : 'var(--sage)'}
        />
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="section-title">
            <h2>Commissions in motion</h2>
            <span>{activeOrders.length} active</span>
          </div>
          {activeOrders.length ? (
            <div className="stack" style={{ gap: 16 }}>
              {activeOrders.map((order) => <OrderCard key={order._id} order={order} />)}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                icon={Sparkles}
                title="No commissions in motion"
                description="When the house begins a new bespoke piece for you, its making journey will appear here."
                action={<Link className="btn btn--ghost btn--sm" to="/portal/orders">View your order book</Link>}
              />
            </div>
          )}

          {summary.unreadMessages > 0 ? (
            <div className="notice-banner">
              <MessageSquareText size={15} />
              <span>
                You have <strong>{summary.unreadMessages}</strong> unread {summary.unreadMessages === 1 ? 'message' : 'messages'} from your tailor.{' '}
                <Link className="link" to="/portal/messages">Open the conversation</Link>
              </span>
            </div>
          ) : null}

          {pastOrders.length ? (
            <>
              <div className="section-title" style={{ marginTop: 8 }}>
                <h2>Past orders</h2>
                <span>{pastOrders.length} in the archive</span>
              </div>
              <div className="card card--flush">
                <div className="portal-past-list">
                  {pastOrders.slice(0, 5).map((order) => (
                    <Link className="portal-past-row" key={order._id} to={`/portal/orders#order-${order._id}`}>
                      <span className="avatar" style={{ background: 'var(--surface-2)', color: 'var(--gold-deep)' }}>
                        <Scissors size={14} strokeWidth={1.6} />
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong>{order.style?.name || `${order.garmentType} commission`}</strong>
                        <span className="tiny faint" style={{ display: 'block' }}>
                          {order.orderNumber} · {date(order.deliveredAt || order.deliveryDate)} · {order.tailor?.name || 'Atelier'}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong>{money(order.total)}</strong>
                        <span style={{ display: 'block', marginTop: 4 }}><StatusBadge status={order.status} /></span>
                      </div>
                      <ArrowRight size={14} style={{ color: 'var(--gold-deep)', flex: '0 0 auto' }} />
                    </Link>
                  ))}
                </div>
                {pastOrders.length > 5 || summary.retailPurchases > 0 ? (
                  <div className="card__foot row between">
                    <span className="tiny faint">{pastOrders.length} past orders · {summary.retailPurchases} ready-to-wear purchases</span>
                    <Link className="link tiny" to="/portal/orders">See the full archive</Link>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </div>

        <aside className="detail-side">
          <div className="card card--pad">
            <div className="section-title"><h2>Upcoming fittings</h2><span>{upcoming.length}</span></div>
            {upcoming.length ? (
              <div className="stack" style={{ gap: 12 }}>
                {upcoming.slice(0, 3).map((appointment) => (
                  <div className="portal-appointment" key={appointment._id}>
                    <div className="portal-appointment__date">
                      <strong>{date(appointment.scheduledAt, 'dd')}</strong>
                      <span>{date(appointment.scheduledAt, 'MMM')}</span>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <strong>{titleCase(appointment.type)} · {date(appointment.scheduledAt, 'h:mm a')}</strong>
                      <span className="tiny faint" style={{ display: 'block' }}>
                        {appointment.orderNumber || 'Atelier visit'}{appointment.tailorName ? ` · ${appointment.tailorName}` : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted">No fittings are scheduled just now. The house will call when it is time to try on your piece.</p>
            )}
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>Your conversations</h2><span>{summary.unreadMessages} unread</span></div>
            {latestMessages.length ? (
              <div className="stack" style={{ gap: 12 }}>
                {latestMessages.map((order) => (
                  <Link className="portal-message-preview" key={order._id} to={`/portal/messages?order=${order._id}`}>
                    <div className="row between" style={{ gap: 8 }}>
                      <strong>{order.tailor?.name || 'Your tailor'}</strong>
                      <span className="tiny faint">{relative(order.messageSummary.lastMessageAt)}</span>
                    </div>
                    <span className="tiny faint" style={{ display: 'block' }}>{order.orderNumber} · {order.garmentType}</span>
                    <p className="small muted" style={{ marginTop: 4 }}>
                      {order.messageSummary.lastMessageSender === 'tailor' ? '' : 'You: '}
                      {order.messageSummary.lastMessagePreview}
                    </p>
                    {order.messageSummary.unread > 0 ? (
                      <span className="portal-unread-dot">{order.messageSummary.unread} new</span>
                    ) : null}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="small muted">Your messages with the atelier will appear here. Open any order in motion to write to your tailor.</p>
            )}
            <Link className="btn btn--ghost btn--sm" to="/portal/messages" style={{ marginTop: 14 }}>
              <MessageSquareText size={13} /> Open messages
            </Link>
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>Your house record</h2></div>
            <div className="meta-grid">
              <div><span>Client</span><strong>{customer.name}</strong></div>
              <div><span>Client code</span><strong>{customer.code}</strong></div>
              <div><span>With the house since</span><strong>{date(customer.memberSince, 'MMMM yyyy')}</strong></div>
              <div><span>Mobile</span><strong>{customer.mobile}</strong></div>
            </div>
            {customer.preferences?.length ? (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
                {customer.preferences.map((preference) => <span className="tag" key={preference}>{preference}</span>)}
              </div>
            ) : null}
          </div>

          <div className="card card--pad card--quiet">
            <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <CalendarClock size={16} style={{ color: 'var(--gold-deep)', marginTop: 2 }} />
              <p className="tiny faint">
                This is your private client atelier. For changes to a commission, message your tailor directly or call the house quoting {customer.code}.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
