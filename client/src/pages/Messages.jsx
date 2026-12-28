import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { MessageSquareText, Send, UserRound } from 'lucide-react';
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

export default function Messages() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { error: toastError } = useToast();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const endRef = useRef(null);
  const requestedOrder = searchParams.get('order') || '';

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['messages', 'threads'],
    queryFn: async () => (await get('/messages/threads')).data,
  });

  const threads = data?.threads || [];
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

  useEffect(() => {
    if (!activeThread || activeThread.unread <= 0) return;
    let cancelled = false;
    post('/messages/read', { orderId: activeThread.order._id })
      .then(() => {
        if (cancelled) return;
        queryClient.invalidateQueries({ queryKey: ['messages', 'threads'] });
      })
      .catch(() => {
        // Read receipts are best-effort.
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
      setFormError('Write a reply before sending.');
      return;
    }
    setBusy(true);
    try {
      await post('/messages', { orderId: activeOrder._id, body: draft.trim() });
      setDraft('');
      await queryClient.invalidateQueries({ queryKey: ['messages', 'threads'] });
    } catch (sendError) {
      setFormError(sendError.message);
      toastError(sendError.message);
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="page">
        <PageHeader eyebrow="The Atelier · Client care" title="Opening the message book…" />
        <div className="card"><LoadingBlock lines={10} /></div>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="page">
        <PageHeader eyebrow="The Atelier · Client care" title="Messages are unavailable." />
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow={`The Atelier · ${data.tailor?.name || 'Tailor'}`}
        title={<>Client <em>messages.</em></>}
        description="Questions and notes from the clients on your bench, kept with their order. Reply here — the client sees your answer in their private atelier."
        actions={<Link className="btn btn--ghost" to="/production">Production floor</Link>}
      />

      {!threads.length ? (
        <div className="card">
          <EmptyState
            icon={MessageSquareText}
            title="No assigned orders yet"
            description="When a commission is handed to your bench, the client’s conversation will appear here so you can answer questions and share progress."
          />
        </div>
      ) : (
        <div className="portal-messages">
          <aside className="card card--flush portal-thread-list" aria-label="Client conversations">
            <div className="card__head">
              <h3>Assigned clients</h3>
              <span>{threads.length} {threads.length === 1 ? 'order' : 'orders'}{data.unread > 0 ? ` · ${data.unread} unread` : ''}</span>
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
                      <strong>{order.customer.name}</strong>
                      {thread.unread > 0 ? <span className="portal-unread-dot">{thread.unread}</span> : null}
                    </div>
                    <span className="portal-thread__order">{order.orderNumber} · {order.garmentType} · {order.styleName}</span>
                    <span className="portal-thread__preview">
                      {thread.lastMessagePreview
                        ? `${thread.lastMessageSender === 'tailor' ? 'You: ' : ''}${thread.lastMessagePreview}`
                        : 'No messages yet — start the conversation'}
                    </span>
                    <div className="row between" style={{ marginTop: 7 }}>
                      <StatusBadge status={order.status} />
                      <span className="tiny faint">{thread.lastMessageAt ? relative(thread.lastMessageAt) : `Due ${date(order.deliveryDate)}`}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="card card--flush portal-conversation" aria-label="Conversation with client">
            {activeThread && activeOrder ? (
              <>
                <div className="portal-conversation__head">
                  <div style={{ minWidth: 0 }}>
                    <span className="eyebrow">{activeOrder.orderNumber} · {activeOrder.garmentType}</span>
                    <h2>{activeOrder.customer.name}</h2>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                      <span className="tag"><UserRound size={11} /> {activeOrder.customer.mobile || activeOrder.customer.code}</span>
                      <StatusBadge status={activeOrder.status} />
                      <span className="tag">Promised {date(activeOrder.deliveryDate)}</span>
                      <span className="tag">{activeOrder.styleName}</span>
                    </div>
                  </div>
                  <Link className="btn btn--ghost btn--sm" to={`/tailoring/${activeOrder._id}`}>Open commission</Link>
                </div>

                <div className="portal-conversation__body">
                  {activeThread.messages.length ? (
                    activeThread.messages.map((message) => (
                      <div
                        key={message._id}
                        className={`chat-bubble ${message.senderType === 'tailor' ? 'chat-bubble--mine' : 'chat-bubble--theirs'}`}
                      >
                        <div className="chat-bubble__meta">
                          <strong>{message.senderType === 'tailor' ? 'You' : message.senderName || activeOrder.customer.name}</strong>
                          <span>{dateTime(message.createdAt)}</span>
                        </div>
                        <p>{message.body}</p>
                      </div>
                    ))
                  ) : (
                    <div className="portal-conversation__empty">
                      <MessageSquareText size={20} />
                      <strong>No messages yet</strong>
                      <p className="small muted">
                        Start the conversation with {activeOrder.customer.name} — share a progress note, confirm a fitting or answer a question before they ask.
                      </p>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>

                <form className="portal-composer" onSubmit={send}>
                  <label className="sr-only" htmlFor="tailor-message-input">Reply to client</label>
                  <textarea
                    id="tailor-message-input"
                    className="textarea"
                    rows={2}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder={`Reply to ${activeOrder.customer.name.split(' ')[0]}…`}
                    maxLength={2000}
                    disabled={busy}
                  />
                  <div className="row between" style={{ gap: 10 }}>
                    <span className="tiny faint">{draft.trim().length}/2000 · Sent to the client’s private atelier.</span>
                    <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
                      {busy ? <Spinner /> : <Send size={13} />} Send reply
                    </button>
                  </div>
                  {formError ? <div className="field__error" role="alert">{formError}</div> : null}
                </form>
              </>
            ) : (
              <EmptyState
                icon={MessageSquareText}
                title="Choose a client"
                description="Pick an assigned order on the left to read the thread or write a note."
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
