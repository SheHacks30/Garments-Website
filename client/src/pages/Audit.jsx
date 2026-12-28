import { useMemo, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Download, ScrollText, ShieldCheck, Users } from 'lucide-react';
import { buildQuery, get } from '../lib/api';
import { csvDownload, date, dateTime, relative, titleCase } from '../lib/format';
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Pagination,
  SearchInput,
  Stat,
  useDebounced,
} from '../components/ui';

const ENTITY_TYPES = ['User', 'Role', 'Customer', 'Invoice', 'SalesReturn', 'TailoringOrder', 'JobCard', 'MeasurementProfile', 'Appointment', 'Fabric', 'FabricRoll', 'InventoryAdjustment', 'Product', 'PurchaseOrder', 'GoodsReceipt', 'Payment', 'Expense', 'DailyClosing', 'Settings'];

export default function Audit() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expanded, setExpanded] = useState(null);
  const debounced = useDebounced(search, 260);
  const actorDebounced = useDebounced(actor, 260);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['audit', page, debounced, action, entityType, actorDebounced, from, to],
    queryFn: async () => (await get(`/admin/audit${buildQuery({ page, limit: 20, q: debounced, action, entityType, actor: actorDebounced, from, to })}`)).data,
    placeholderData: keepPreviousData,
  });

  const items = data?.items || [];
  const actors = useMemo(() => new Set(items.map((item) => item.actorName).filter(Boolean)), [items]);
  const entities = useMemo(() => new Set(items.map((item) => item.entityType).filter(Boolean)), [items]);

  const exportPage = () => {
    csvDownload(`automora-audit-${new Date().toISOString().slice(0, 10)}.csv`, items.map((entry) => ({
      time: dateTime(entry.createdAt),
      action: entry.action,
      entityType: entry.entityType,
      entityLabel: entry.entityLabel,
      actor: entry.actorName,
      role: entry.actorRole,
      metadata: entry.metadata ? JSON.stringify(entry.metadata) : '',
    })), [
      { key: 'time', label: 'Time' }, { key: 'action', label: 'Action' }, { key: 'entityType', label: 'Entity' },
      { key: 'entityLabel', label: 'Record' }, { key: 'actor', label: 'Actor' }, { key: 'role', label: 'Role' },
      { key: 'metadata', label: 'Metadata' },
    ]);
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="The House · Record"
        title={<>The audit <em>trail.</em></>}
        description="Append-only evidence of every consequential action: who, when, before and after. Only the owner may read it."
        actions={<button type="button" className="btn btn--ghost" onClick={exportPage} disabled={!items.length}><Download size={14} /> Export page</button>}
      />

      <div className="stat-grid">
        <Stat label="Events on record" value={(data?.meta?.total || 0).toLocaleString('en-IN')} foot="Matching the filters" icon={ScrollText} />
        <Stat label="Actors in view" value={actors.size} foot="Distinct staff on this page" icon={Users} />
        <Stat label="Entity types" value={entities.size} foot="Records touched" icon={ShieldCheck} />
        <Stat label="Latest event" value={items[0] ? relative(items[0].createdAt) : '—'} foot={items[0] ? date(items[0].createdAt) : 'No events'} icon={ScrollText} />
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Action, record label, actor or entity…" className="grow" />
            <select className="select input--sm" value={entityType} onChange={(event) => { setEntityType(event.target.value); setPage(1); }} aria-label="Entity type" style={{ width: 170 }}>
              <option value="">All entities</option>
              {ENTITY_TYPES.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
            </select>
            <input className="input input--sm" value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} placeholder="Action prefix" style={{ width: 160 }} aria-label="Action filter" />
          </div>
          <div className="toolbar">
            <input className="input input--sm" value={actor} onChange={(event) => { setActor(event.target.value); setPage(1); }} placeholder="Actor name" style={{ width: 160 }} aria-label="Actor" />
            <span className="field__label">From</span>
            <input className="input input--sm" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} style={{ width: 145 }} aria-label="From date" />
            <span className="field__label">To</span>
            <input className="input input--sm" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} style={{ width: 145 }} aria-label="To date" />
            {(search || action || entityType || actor || from || to) ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => { setSearch(''); setAction(''); setEntityType(''); setActor(''); setFrom(''); setTo(''); setPage(1); }}>Clear</button> : null}
          </div>
        </div>
      </div>

      <div className="card card--flush">
        {isLoading ? <LoadingBlock lines={10} /> : error ? <ErrorState error={error} onRetry={refetch} /> : !items.length ? (
          <EmptyState title="No events in this view" description="Adjust the filters. The trail is append-only and cannot be erased." icon={ScrollText} />
        ) : (
          <>
            {items.map((entry) => (
              <div className="audit-row" key={entry._id}>
                <div className="audit-row__time">{date(entry.createdAt, 'dd MMM yyyy')}<div className="tiny faint">{date(entry.createdAt, 'h:mm:ss a')}</div></div>
                <span className="audit-row__dot" />
                <div className="audit-row__body">
                  <strong>{entry.action.replaceAll('_', ' ').replaceAll('.', ' · ')}</strong>
                  <span>{entry.entityLabel || entry.entityType}</span>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <span className="tag">{entry.actorName}{entry.actorRole ? ` · ${titleCase(entry.actorRole)}` : ''}</span>
                    <span className="tiny faint">{entry.entityType}</span>
                    {entry.ipAddress ? <span className="tiny faint">{entry.ipAddress}</span> : null}
                    <button type="button" className="link tiny" onClick={() => setExpanded(expanded === entry._id ? null : entry._id)}>{expanded === entry._id ? 'Hide payload' : 'Inspect payload'}</button>
                  </div>
                  {expanded === entry._id ? (
                    <pre className="audit-detail">{JSON.stringify({ before: entry.before, after: entry.after, metadata: entry.metadata, userAgent: entry.userAgent }, null, 2)}</pre>
                  ) : null}
                </div>
              </div>
            ))}
            <Pagination meta={data?.meta} page={page} onPage={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
