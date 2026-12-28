import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarClock, MessageSquareText, Scissors, Send } from 'lucide-react';
import { get, post } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { date, dateTime, relative } from '../lib/format';
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Spinner,
  StatusBadge,
} from '../components/ui';

export default function PortalMessages() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { error: toastError } = useToast();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const endRef = useRef(null);
  const requestedOrder = searchParams.get('order') || '';

  const overviewQuery = useQuery({
    queryKey: ['portal', 'overview'],
    queryFn: async () => (await get('/portal/overview')).data,
  });
  const messagesQuery = useQuery({
    queryKey: ['portal', 'messages'],
    queryFn: async () => (await get('/portal/messages')).data,
  });

  const overview = overviewQuery.data;
  const messages = messagesQuery.data?.items || [];

  const threads = useMemo(() => {
    if (!overview) return [];
    const grouped = new Map();
    for (const message of messages) {
      const key = message.order?._id ? String(message.order._id) : '';
      if (!key) continue;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(message);
    }
    return (overview.orders || [])
      .map((order) => {
        const list = grouped.get(String(order._id)) || [];
        const last = list[list.length - 1];
        return {
          order,
          messages: list,
          unread: list.filter((message) => message.senderType === 'tailor' && !message.readByClient).length,
          lastMessageAt: last?.createdAt || null,
          lastMessagePreview: last?.body || '',
          lastMessageSender: last?.senderType || null,
        };
      })
      .filter((thread) => thread.order.canMessage || thread.messages.length > 0)
      .sort((a, b) => {
        const aTime = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
        const bTime = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
        if (aTime !== bTime) return bTime - aTime;
        return new Date(a.order.deliveryDate) - new Date(b.order.deliveryDate);
      });
  }, [overview, messages]);

  const activeId = useMemo(() => {
    if (requestedOrder && threads.some((thread) => String(thread.order._id) === requestedOrder)) {
      return requestedOrder;
    }
    const unreadThread = threads.find((thread) => thread.unread > 0);
    return String((unreadThread || threads[0])?.order?._id || '');
  }, [requestedOrder, threads]);

  const activeThread = threads.find((thread) => String(thread.order._id) === activeId) || null;
  const activeOrder = activeThread?.order || null;

  const selectThread = (orderId) => {
    setFormError('');
    setDraft('');
    const next = new URLSearchParams(searchParams);
    next.set('order', orderId);
    setSearchParams(next, { replace: true });
  };

  // Mark the tailor's replies as read once the conversation is opened.
  useEffect(() => {
    if (!activeThread || activeThread.unread <= 0) return;
    let cancelled = false;
    post('/portal/messages/read', { orderId: activeThread.order._id })
      .then(() => {
        if (cancelled) return;
        queryClient.invalidateQueries({ queryKey: ['portal', 'messages'] });
        queryClient.invalidateQueries({ queryKey: ['portal', 'overview'] });
      })
      .catch(() => {
        // Read receipts are best-effort; leave the unread badge intact.
      });
    return () => {
      cancelled = true;
    };
  }, [activeThread, queryClient]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [activeId, activeThread?.messages.length]);

  const send = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!activeOrder) return;
    if (!draft.trim()) {
      setFormError('Write a message before sending.');
      return;
    }
    setBusy(true);
    try {
      await post('/portal/messages', { orderId: activeOrder._id, body: draft.trim() });
      setDraft('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal', 'messages'] }),
        queryClient.invalidateQueries({ queryKey: ['portal', 'overview'] }),
      ]);
    } catch (error) {
      setFormError(error.message);
      toastError(error.message);
    } finally {
      setBusy(false);
    }
  };

  if (overviewQuery.isLoading || messagesQuery.isLoading) {
    return (
      <div className="page">
        <PageHeader eyebrow="Client Atelier · Messages" title="Opening the conversation…" />
        <div className="card"><LoadingBlock lines={10} /></div>
      </div>
    );
  }
  if (overviewQuery.error || messagesQuery.error || !overview) {
    return (
      <div className="page">
        <PageHeader eyebrow="Client Atelier · Messages" title="Messages are unavailable." />
        <div className="card">
          <ErrorState
            error={overviewQuery.error || messagesQuery.error}
            onRetry={() => { overviewQuery.refetch(); messagesQuery.refetch(); }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Client Atelier · Messages"
        title={<>Words with your <em>tailor.</em></>}
        description="Ask about a fitting, a measurement or how your commission is coming along. Every conversation stays attached to the order, so nothing gets lost."
        actions={<Link className="btn btn--ghost" to="/portal/orders"><Scissors size={14} /> My orders</Link>}
      />

      {!threads.length ? (
        <div className="card">
          <EmptyState
            icon={MessageSquareText}
            title="No conversations yet"
            description="Once a tailor is assigned to one of your commissions, you can write to them here and follow their replies."
            action={<Link className="btn btn--ghost btn--sm" to="/portal/orders">View your order book</Link>}
          />
        </div>
      ) : (
        <div className="portal-messages">
          <aside className="card card--flush portal-thread-list" aria-label="Conversations">
            <div className="card__head">
              <h3>Conversations</h3>
              <span>{threads.length} {threads.length === 1 ? 'order' : 'orders'}</span>
            </div>
            <div className="portal-thread-list__items">
              {threads.map((thread) => {
                const { order } = thread;
                const selected = String(order._id) === activeId;
                return (
                  <button
                    type="button"
                    key={order._id}
                    className={`portal-thread ${selected ? 'is-active' : ''}`}
                    onClick={() => selectThread(order._id)}
                    aria-pressed={selected}
                  >
                    <div className="row between" style={{ gap: 8 }}>
                      <strong>{order.tailor?.name || 'Atelier'}</strong>
                      {thread.unread > 0 ? <span className="portal-unread-dot">{thread.unread}</span> : null}
                    </div>
                    <span className="portal-thread__order">
                      {order.orderNumber} · {order.garmentType}
                    </span>
                    <span className="portal-thread__preview">
                      {thread.lastMessagePreview
                        ? `${thread.lastMessageSender === 'client' ? 'You: ' : ''}${thread.lastMessagePreview}`
                        : order.canMessage
                          ? `Write to ${order.tailor?.name || 'your tailor'} about this order`
                          : 'No messages yet'}
                    </span>
                    <div className="row between" style={{ marginTop: 7 }}>
                      <StatusBadge status={order.status} />
                      <span className="tiny faint">{thread.lastMessageAt ? relative(thread.lastMessageAt) : order.canMessage ? 'Open' : ''}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="card card--flush portal-conversation" aria-label="Conversation">
            {activeThread && activeOrder ? (
              <>
                <div className="portal-conversation__head">
                  <div style={{ minWidth: 0 }}>
                    <span className="eyebrow">{activeOrder.orderNumber} · {activeOrder.garmentType}</span>
                    <h2>{activeOrder.style?.name || `${activeOrder.garmentType} commission`}</h2>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                      {activeOrder.tailor ? <span className="tag">Tailor · {activeOrder.tailor.name}</span> : <span className="tag">Tailor to be assigned</span>}
                      <StatusBadge status={activeOrder.status} />
                      <span className="tag"><CalendarClock size={11} /> Promised {date(activeOrder.deliveryDate)}</span>
                    </div>
                  </div>
                  <Link className="btn btn--ghost btn--sm" to={`/portal/orders#order-${activeOrder._id}`}>Order details</Link>
                </div>

                <div className="portal-conversation__body">
                  {activeThread.messages.length ? (
                    activeThread.messages.map((message) => (
                      <div
                        key={message._id}
                        className={`chat-bubble ${message.senderType === 'client' ? 'chat-bubble--mine' : 'chat-bubble--theirs'}`}
                      >
                        <div className="chat-bubble__meta">
                          <strong>{message.senderType === 'client' ? 'You' : message.senderName || activeOrder.tailor?.name || 'Tailor'}</strong>
                          <span>{dateTime(message.createdAt)}</span>
                        </div>
                        <p>{message.body}</p>
                      </div>
                    ))
                  ) : (
                    <div className="portal-conversation__empty">
                      <MessageSquareText size={20} />
                      <strong>Start the conversation</strong>
                      <p className="small muted">
                        {activeOrder.canMessage
                          ? `Say hello to ${activeOrder.tailor?.name || 'your tailor'}. Ask about a fitting, the cloth or how your piece is coming along.`
                          : 'A tailor will be assigned to this order before the conversation opens.'}
                      </p>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>

                <form className="portal-composer" onSubmit={send}>
                  {activeOrder.canMessage ? (
                    <>
                      <label className="sr-only" htmlFor="portal-message-input">Message your tailor</label>
                      <textarea
                        id="portal-message-input"
                        className="textarea"
                        rows={2}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder={`Write to ${activeOrder.tailor?.name || 'your tailor'}…`}
                        maxLength={2000}
                        disabled={busy}
                      />
                      <div className="row between" style={{ gap: 10 }}>
                        <span className="tiny faint">{draft.trim().length}/2000 · Replies arrive here and in your messages.</span>
                        <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
                          {busy ? <Spinner /> : <Send size={13} />} Send message
                        </button>
                      </div>
                      {formError ? <div className="field__error" role="alert">{formError}</div> : null}
                    </>
                  ) : (
                    <div className="notice-banner">
                      <span>
                        {activeOrder.status === 'cancelled'
                          ? 'This commission was cancelled, so the conversation is closed.'
                          : 'A tailor has not been assigned to this order yet. You will be able to write to them once work is allocated.'}
                      </span>
                    </div>
                  )}
                </form>
              </>
            ) : (
              <EmptyState
                icon={MessageSquareText}
                title="Choose a conversation"
                description="Pick an order on the left to read the thread or write to your tailor."
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
