import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Boxes, FileText, Layers, Scissors, Search, Shirt, UserRound, X } from 'lucide-react';
import { get } from '../lib/api';

const KIND_ICON = {
  product: Shirt,
  customer: UserRound,
  invoice: FileText,
  tailoring: Scissors,
  fabric: Layers,
  purchase: Boxes,
};

export default function SearchOverlay({ open, onClose }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  const flat = useMemo(() => groups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.group }))), [groups]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setGroups([]);
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handler = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const term = query.trim();
    if (term.length < 2) {
      setGroups([]);
      setLoading(false);
      return undefined;
    }
    let live = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await get(`/admin/search?q=${encodeURIComponent(term)}`);
        if (!live) return;
        setGroups(data.groups || []);
        setActive(0);
      } catch {
        if (live) setGroups([]);
      } finally {
        if (live) setLoading(false);
      }
    }, 240);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, open]);

  const go = (item) => {
    if (!item) return;
    const target = String(item.to || '').replace(/^\/sales/, '/invoices');
    navigate(target);
    onClose();
  };

  const handleKey = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) => Math.min(flat.length - 1, current + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => Math.max(0, current - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(flat[active]);
    }
  };

  if (!open) return null;

  let runningIndex = -1;
  return (
    <div
      className="search-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="search-panel" role="dialog" aria-modal="true" aria-label="Search the house">
        <div className="search-panel__input">
          <Search size={17} strokeWidth={1.7} style={{ color: 'var(--gold)' }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKey}
            placeholder="Search pieces, clients, invoices, commissions…"
            aria-label="Search"
            autoComplete="off"
          />
          <button type="button" className="icon-button icon-button--bare" onClick={onClose} aria-label="Close search">
            <X size={15} />
          </button>
        </div>
        <div className="search-panel__results">
          {query.trim().length < 2 ? (
            <div className="search-empty">
              Begin typing to search the catalogue, client book, invoices and atelier orders.
            </div>
          ) : loading && !flat.length ? (
            <div className="search-empty">Searching the house…</div>
          ) : !flat.length ? (
            <div className="search-empty">Nothing in the house matches “{query.trim()}”.</div>
          ) : (
            groups.map((group) => (
              <div className="search-group" key={group.group}>
                <div className="search-group__label">{group.group}</div>
                {group.items.map((item) => {
                  runningIndex += 1;
                  const index = runningIndex;
                  const Icon = KIND_ICON[item.kind] || FileText;
                  return (
                    <button
                      key={`${group.group}-${item.id}`}
                      type="button"
                      className={`search-result ${index === active ? 'is-active' : ''}`}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => go(item)}
                    >
                      <span className="search-result__icon">
                        <Icon size={14} strokeWidth={1.6} />
                      </span>
                      <span className="grow">
                        <strong>{item.title}</strong>
                        <span>{item.subtitle}</span>
                      </span>
                      <ArrowUpRight size={13} style={{ opacity: 0.4 }} />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
        <div className="search-panel__foot">
          <span>↑↓ to move · ↵ to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
