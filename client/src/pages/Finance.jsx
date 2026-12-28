import { useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Banknote, CalendarCheck, Plus, ReceiptText, Wallet } from 'lucide-react';
import { buildQuery, get } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, money, relative, titleCase } from '../lib/format';
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Pagination,
  SearchInput,
  Stat,
  StatusBadge,
  TableSkeleton,
  useDebounced,
} from '../components/ui';
import { ClosingModal, ExpenseModal, SupplierPaymentModal, TailorPayoutModal } from '../components/FinanceModals';

const TABS = [
  ['overview', 'Overview'],
  ['receipts', 'Receipts'],
  ['expenses', 'Expenses'],
  ['payouts', 'Tailor payouts'],
  ['payables', 'Payables'],
  ['closings', 'Daily close'],
];

const PAYMENT_TYPES = ['customer_receipt', 'tailoring_advance', 'tailoring_balance', 'refund', 'supplier_payment', 'tailor_payment'];

export default function Finance() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('overview');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentType, setPaymentType] = useState('');
  const [expensePage, setExpensePage] = useState(1);
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('');
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [supplierPay, setSupplierPay] = useState(null);
  const [closingOpen, setClosingOpen] = useState(false);
  const paymentDebounced = useDebounced(paymentSearch, 260);
  const expenseDebounced = useDebounced(expenseSearch, 260);

  const overviewQuery = useQuery({
    queryKey: ['finance', from, to],
    queryFn: async () => (await get(`/finance${buildQuery({ from, to })}`)).data,
  });

  const paymentsQuery = useQuery({
    queryKey: ['finance', 'payments', paymentPage, paymentDebounced, paymentType, from, to],
    queryFn: async () => (await get(`/finance/payments${buildQuery({ page: paymentPage, limit: 15, q: paymentDebounced, type: paymentType, from, to })}`)).data,
    placeholderData: keepPreviousData,
    enabled: tab === 'receipts',
  });

  const expensesQuery = useQuery({
    queryKey: ['finance', 'expenses', expensePage, expenseDebounced, expenseCategory, from, to],
    queryFn: async () => (await get(`/finance/expenses${buildQuery({ page: expensePage, limit: 15, q: expenseDebounced, category: expenseCategory, from, to })}`)).data,
    placeholderData: keepPreviousData,
    enabled: tab === 'expenses',
  });

  const closingsQuery = useQuery({
    queryKey: ['finance', 'closings'],
    queryFn: async () => (await get('/finance/closings')).data,
  });

  const payoutsQuery = useQuery({
    queryKey: ['finance', 'tailor-payouts', from, to],
    queryFn: async () => (await get(`/finance/tailor-payouts${buildQuery({ limit: 50, from, to })}`)).data,
    enabled: tab === 'payouts',
  });

  const { data: tailorOptions } = useQuery({
    queryKey: ['finance', 'tailor-options'],
    queryFn: async () => (await get('/finance/tailor-options')).data,
    enabled: has('finance.manage'),
    staleTime: 120_000,
  });

  const { data: supplierData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => (await get('/procurement/suppliers')).data,
    enabled: has('suppliers.view'),
    staleTime: 120_000,
  });

  const overview = overviewQuery.data;
  const summary = overview?.summary || {};
  const paymentFlow = overview?.paymentFlow || { byMethod: [] };
  const expenseBreakdown = overview?.expenseBreakdown || [];
  const recentPayments = overview?.recentPayments || [];
  const recentExpenses = overview?.recentExpenses || [];
  const receivables = overview?.receivables || [];
  const supplierOutstanding = overview?.supplierOutstanding || [];
  const latestClosing = overview?.latestClosing;
  const categories = overview?.categories || [];
  const suppliers = supplierData?.items || [];
  const paymentItems = paymentsQuery.data?.items || [];
  const expenseItems = expensesQuery.data?.items || [];
  const closings = closingsQuery.data?.items || [];
  const payoutItems = payoutsQuery.data?.items || [];
  const payoutSummary = payoutsQuery.data?.summary || { total: 0, payouts: 0, tailors: [] };
  const tailors = tailorOptions?.items || [];
  const expenseTotal = expensesQuery.data?.total || 0;
  const methodTotal = paymentFlow.byMethod?.reduce((sum, row) => sum + Math.abs(row.amount || 0), 0) || 0;

  const supplierByName = useMemo(() => new Map(suppliers.map((supplier) => [supplier.name, supplier])), [suppliers]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['finance'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['procurement'] });
    queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
  };

  const latestForClosing = closings[0] || latestClosing;

  return (
    <div className="page">
      <PageHeader
        eyebrow="The Ledger · Finance"
        title={<>Money & <em>method.</em></>}
        description="Collections, expenses, supplier balances and the daily drawer count. All values in integer paise on the server."
        actions={
          <div className="btn-row">
            {has('finance.manage') ? <button type="button" className="btn btn--ghost" onClick={() => setClosingOpen(true)}><CalendarCheck size={14} /> Close day</button> : null}
            {has('finance.manage') ? <button type="button" className="btn btn--primary" onClick={() => setExpenseOpen(true)}><Plus size={14} /> Expense</button> : null}
          </div>
        }
      />

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <span className="field__label">Period from</span>
            <input className="input input--sm" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPaymentPage(1); setExpensePage(1); }} style={{ width: 150 }} aria-label="From date" />
            <span className="field__label">to</span>
            <input className="input input--sm" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPaymentPage(1); setExpensePage(1); }} style={{ width: 150 }} aria-label="To date" />
            {from || to ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => { setFrom(''); setTo(''); }}>Clear period</button> : null}
          </div>
          <span className="tiny faint">Overview and transaction lists follow this period. Receivables and payables are current balances.</span>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Collected" value={money(summary.collected || 0)} foot={`${summary.invoiceCount || 0} invoices · ${summary.orderCount || 0} commissions`} icon={ArrowDownLeft} />
        <Stat label="Revenue" value={money(summary.revenue || 0)} foot={`Returns ${money(summary.returns || 0)}`} icon={ReceiptText} />
        <Stat label="Expenses" value={money(summary.expenses || 0)} foot="Selected period" icon={ArrowUpRight} tone="var(--clay)" />
        <Stat label="Net operating" value={<span style={{ color: summary.netOperating < 0 ? 'var(--danger)' : 'var(--ink)' }}>{money(summary.netOperating || 0)}</span>} foot="Collections less expenses" icon={Banknote} />
      </div>

      <div className="tabs" role="tablist" aria-label="Finance views">
        {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'is-active' : ''}`} onClick={() => setTab(key)}>{label}</button>)}
      </div>

      {tab === 'overview' ? (
        overviewQuery.isLoading ? <div className="card"><LoadingBlock lines={9} /></div> : overviewQuery.error ? <div className="card"><ErrorState error={overviewQuery.error} onRetry={overviewQuery.refetch} /></div> : (
          <div className="detail-grid">
            <div className="detail-main">
              <div className="grid-2">
                <div className="card card--pad">
                  <div className="section-title"><h2>Payment mix</h2><span>{money(methodTotal)}</span></div>
                  {paymentFlow.byMethod?.length ? (
                    <div className="finance-methods">
                      {paymentFlow.byMethod.map((row) => (
                        <div className="method-row" key={row._id}>
                          <span>{titleCase(row._id)}</span>
                          <div className="meter-bar"><i style={{ width: `${Math.round((Math.abs(row.amount) / Math.max(1, methodTotal)) * 100)}%` }} /></div>
                          <strong>{money(Math.abs(row.amount))}</strong>
                        </div>
                      ))}
                    </div>
                  ) : <p className="small muted">No receipts in this period.</p>}
                  <div className="divider" />
                  <div className="totals-row"><span>Refunds</span><strong style={{ color: 'var(--clay)' }}>{money(paymentFlow.refunds || 0)}</strong></div>
                  <div className="totals-row"><span>Supplier payments</span><strong>{money(paymentFlow.supplierPayments || 0)}</strong></div>
                </div>

                <div className="card card--pad">
                  <div className="section-title"><h2>Expense mix</h2><span>{money(summary.expenses || 0)}</span></div>
                  {expenseBreakdown.length ? (
                    <div className="finance-methods">
                      {expenseBreakdown.slice(0, 8).map((row) => (
                        <div className="method-row" key={row._id}>
                          <span>{titleCase(row._id)}</span>
                          <div className="meter-bar"><i style={{ width: `${Math.round((row.amount / Math.max(1, summary.expenses || 1)) * 100)}%` }} /></div>
                          <strong>{money(row.amount)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : <p className="small muted">No expenses in this period.</p>}
                </div>
              </div>

              <div className="card card--flush">
                <div className="card__head"><h3>Recent receipts</h3><button type="button" className="link tiny" onClick={() => setTab('receipts')}>All receipts</button></div>
                {recentPayments.length ? recentPayments.map((payment) => (
                  <div className="ledger-row" key={payment._id} style={{ padding: '10px 16px' }}>
                    <div className="ledger-row__main">
                      <strong>{payment.receiptNumber} · {payment.customerName || payment.supplierName || payment.tailorName || 'House'}</strong>
                      <span>{date(payment.date)} · {titleCase(payment.type)} · {titleCase(payment.method)}</span>
                    </div>
                    <div className="ledger-row__side"><strong style={{ color: payment.amount < 0 ? 'var(--clay)' : 'var(--ivory)' }}>{money(payment.amount)}</strong><span>{payment.invoiceNumber || payment.orderNumber || ''}</span></div>
                  </div>
                )) : <EmptyState title="No receipts" description="Collections will appear here as the counter posts them." icon={Wallet} />}
              </div>

              <div className="card card--flush">
                <div className="card__head"><h3>Recent expenses</h3><button type="button" className="link tiny" onClick={() => setTab('expenses')}>All expenses</button></div>
                {recentExpenses.length ? recentExpenses.map((expense) => (
                  <div className="ledger-row" key={expense._id} style={{ padding: '10px 16px' }}>
                    <div className="ledger-row__main"><strong>{expense.payee}</strong><span>{date(expense.date)} · {titleCase(expense.category)} · {titleCase(expense.paymentMethod)}</span></div>
                    <div className="ledger-row__side"><strong>{money(expense.amount)}</strong><span>{expense.expenseNumber}</span></div>
                  </div>
                )) : <EmptyState title="No expenses" description="Recorded costs will appear here." icon={ArrowUpRight} />}
              </div>
            </div>

            <div className="detail-side">
              <div className="card card--pad">
                <div className="section-title"><h2>Receivables</h2><span>{money(summary.receivables || 0)}</span></div>
                {receivables.length ? receivables.slice(0, 8).map((item) => (
                  <Link key={item._id} to={item.invoiceNumber ? `/invoices?invoice=${item._id}` : `/tailoring/${item._id}`} className="ledger-row" style={{ textDecoration: 'none' }}>
                    <div className="ledger-row__main"><strong>{item.customerSnapshot?.name || 'Walk-in'}</strong><span>{item.invoiceNumber || item.orderNumber} · {date(item.invoiceDate || item.deliveryDate)}</span></div>
                    <div className="ledger-row__side"><strong style={{ color: 'var(--gold)' }}>{money(item.balance)}</strong><span>of {money(item.total)}</span></div>
                  </Link>
                )) : <p className="small muted">No client balances outstanding.</p>}
                {receivables.length > 8 ? <p className="tiny faint" style={{ marginTop: 8 }}>+{receivables.length - 8} more balances</p> : null}
              </div>

              <div className="card card--pad">
                <div className="section-title"><h2>Supplier payables</h2><span>{money(summary.supplierPayables || 0)}</span></div>
                {supplierOutstanding.length ? supplierOutstanding.map((row) => (
                  <div className="ledger-row" key={row.name}>
                    <div className="ledger-row__main"><strong>{row.name}</strong><span>Purchased {money(row.purchased)} · paid {money(row.paid)}</span></div>
                    <div className="ledger-row__side">
                      <strong style={{ color: 'var(--gold)' }}>{money(row.outstanding)}</strong>
                      {has('finance.manage') ? <button type="button" className="btn btn--quiet btn--sm" style={{ marginTop: 4 }} onClick={() => {
                        const supplier = supplierByName.get(row.name);
                        setSupplierPay({ ...row, supplierId: supplier?._id });
                      }}>Pay</button> : null}
                    </div>
                  </div>
                )) : <p className="small muted">No supplier balance outstanding.</p>}
              </div>

              <div className="card card--pad">
                <div className="section-title"><h2>Latest closing</h2><span>{latestClosing ? date(latestClosing.date) : 'None'}</span></div>
                {latestClosing ? (
                  <div className="stack-sm">
                    <div className="totals-row"><span>Expected cash</span><strong>{money(latestClosing.expectedCash)}</strong></div>
                    <div className="totals-row"><span>Counted</span><strong>{money(latestClosing.countedCash)}</strong></div>
                    <div className="totals-row totals-row--grand"><span>Difference</span><strong style={{ color: latestClosing.difference === 0 ? 'var(--sage)' : 'var(--clay)' }}>{money(latestClosing.difference)}</strong></div>
                    <p className="tiny faint">Closed by {latestClosing.closedByName} {relative(latestClosing.createdAt)}</p>
                  </div>
                ) : <p className="small muted">No daily closing has been posted.</p>}
                <button type="button" className="btn btn--ghost btn--block btn--sm" style={{ marginTop: 10 }} onClick={() => setTab('closings')}>Open closing register</button>
              </div>
            </div>
          </div>
        )
      ) : null}

      {tab === 'receipts' ? (
        <>
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <SearchInput value={paymentSearch} onChange={(value) => { setPaymentSearch(value); setPaymentPage(1); }} placeholder="Receipt, client, invoice, supplier or reference…" className="grow" />
                <select className="select input--sm" value={paymentType} onChange={(event) => { setPaymentType(event.target.value); setPaymentPage(1); }} aria-label="Receipt type" style={{ width: 190 }}>
                  <option value="">All receipts</option>
                  {PAYMENT_TYPES.map((type) => <option key={type} value={type}>{titleCase(type)}</option>)}
                </select>
              </div>
              <span className="tiny faint">Customer receipts, bespoke collections, refunds and supplier payments.</span>
            </div>
          </div>
          <div className="card card--flush">
            {paymentsQuery.isLoading ? <TableSkeleton rows={8} columns={6} /> : paymentsQuery.error ? <ErrorState error={paymentsQuery.error} onRetry={paymentsQuery.refetch} /> : !paymentItems.length ? (
              <EmptyState title="No receipts in this view" description="Adjust the period or filters." icon={ReceiptText} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Receipt</th><th>Date</th><th>Party</th><th>Against</th><th>Type</th><th>Method</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                      {paymentItems.map((payment) => (
                        <tr key={payment._id}>
                          <td className="strong">{payment.receiptNumber}</td>
                          <td className="small muted nowrap">{date(payment.date)}</td>
                          <td>{payment.customerName || payment.supplierName || payment.tailorName || 'House'}</td>
                          <td className="small muted">{payment.invoiceNumber || payment.orderNumber || '—'}</td>
                          <td className="small muted">{titleCase(payment.type)}</td>
                          <td><StatusBadge status={payment.method} /></td>
                          <td className="num" style={{ color: payment.amount < 0 ? 'var(--clay)' : 'var(--ivory)' }}>{money(payment.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination meta={paymentsQuery.data?.meta} page={paymentPage} onPage={setPaymentPage} />
              </>
            )}
          </div>
        </>
      ) : null}

      {tab === 'expenses' ? (
        <>
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <SearchInput value={expenseSearch} onChange={(value) => { setExpenseSearch(value); setExpensePage(1); }} placeholder="Payee, expense number, reference or note…" className="grow" />
                <select className="select input--sm" value={expenseCategory} onChange={(event) => { setExpenseCategory(event.target.value); setExpensePage(1); }} aria-label="Expense category" style={{ width: 180 }}>
                  <option value="">All categories</option>
                  {categories.map((category) => <option key={category} value={category}>{titleCase(category)}</option>)}
                </select>
              </div>
              <span className="tiny faint">{money(expenseTotal)} across {expensesQuery.data?.meta?.total || 0} expenses in this view</span>
            </div>
          </div>
          <div className="card card--flush">
            {expensesQuery.isLoading ? <TableSkeleton rows={8} columns={5} /> : expensesQuery.error ? <ErrorState error={expensesQuery.error} onRetry={expensesQuery.refetch} /> : !expenseItems.length ? (
              <EmptyState title="No expenses in this view" description="Record rent, salaries, materials, utilities or any other house cost." icon={ArrowUpRight} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Expense</th><th>Date</th><th>Payee</th><th>Category</th><th>Method</th><th>By</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                      {expenseItems.map((expense) => (
                        <tr key={expense._id}>
                          <td className="strong">{expense.expenseNumber}<div className="tiny faint">{expense.reference || ''}</div></td>
                          <td className="small muted nowrap">{date(expense.date)}</td>
                          <td>{expense.payee}</td>
                          <td className="small muted">{titleCase(expense.category)}</td>
                          <td><StatusBadge status={expense.paymentMethod} /></td>
                          <td className="small muted">{expense.createdByName}</td>
                          <td className="num">{money(expense.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination meta={expensesQuery.data?.meta} page={expensePage} onPage={setExpensePage} />
              </>
            )}
          </div>
        </>
      ) : null}

      {tab === 'payouts' ? (
        <>
          <div className="stat-grid">
            <Stat label="Tailor payouts" value={money(payoutSummary.total || 0)} foot={`${payoutSummary.payouts || 0} payment${payoutSummary.payouts === 1 ? '' : 's'} in view`} icon={Banknote} />
            <Stat label="Benches paid" value={payoutSummary.tailors?.length || 0} foot="Per-tailor ledger" icon={Wallet} />
          </div>
          <div className="row between" style={{ flexWrap: 'wrap' }}>
            <p className="small muted">Every tailor payment is written here and to house expenses. The ledger is the source of truth for payouts.</p>
            {has('finance.manage') ? <button type="button" className="btn btn--primary btn--sm" onClick={() => setPayoutOpen(true)}><Plus size={13} /> Record payout</button> : null}
          </div>
          <div className="card card--flush">
            {payoutsQuery.isLoading ? <TableSkeleton rows={6} columns={7} /> : payoutsQuery.error ? <ErrorState error={payoutsQuery.error} onRetry={payoutsQuery.refetch} /> : !payoutItems.length ? (
              <EmptyState title="No tailor payouts in this view" description="Record piece-work, salary or period settlements against a tailor." icon={Banknote} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Payout</th><th>Date</th><th>Tailor</th><th>Period</th><th>Method</th><th>Reference</th><th className="num">Amount</th></tr></thead>
                  <tbody>
                    {payoutItems.map((payout) => (
                      <tr key={payout._id}>
                        <td className="strong">{payout.payoutNumber}<div className="tiny faint">{payout.jobCards?.length || 0} job card(s)</div></td>
                        <td className="small muted nowrap">{date(payout.date)}</td>
                        <td>{payout.tailorName}</td>
                        <td className="small muted">{payout.periodFrom || payout.periodTo ? `${payout.periodFrom ? date(payout.periodFrom) : '—'} → ${payout.periodTo ? date(payout.periodTo) : '—'}` : '—'}</td>
                        <td><StatusBadge status={payout.method} /></td>
                        <td className="small muted">{payout.reference || '—'}</td>
                        <td className="num">{money(payout.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}

      {tab === 'payables' ? (
        <>
        <div className="card card--flush">
          <div className="card__head"><h3>Supplier balances</h3><span>{money(summary.supplierPayables || 0)}</span></div>
          {supplierOutstanding.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Supplier</th><th className="num">Purchased</th><th className="num">Paid</th><th className="num">Outstanding</th><th /></tr></thead>
                <tbody>
                  {supplierOutstanding.map((row) => (
                    <tr key={row.name}>
                      <td><strong>{row.name}</strong></td>
                      <td className="num">{money(row.purchased)}</td>
                      <td className="num">{money(row.paid)}</td>
                      <td className="num" style={{ color: 'var(--gold)' }}>{money(row.outstanding)}</td>
                      <td className="right">{has('finance.manage') ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => {
                        const supplier = supplierByName.get(row.name);
                        setSupplierPay({ ...row, supplierId: supplier?._id });
                      }}>Pay supplier</button> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No supplier balance" description="All landed purchases are settled." icon={Wallet} />}
        </div>
        </>
      ) : null}

      {tab === 'closings' ? (
        <>
          <div className="row between" style={{ flexWrap: 'wrap' }}>
            <p className="small muted">Cash receipts, refunds and cash expenses are computed by the server for each closing date.</p>
            {has('finance.manage') ? <button type="button" className="btn btn--primary btn--sm" onClick={() => setClosingOpen(true)}>Close a day</button> : null}
          </div>
          <div className="card card--flush">
            {closingsQuery.isLoading ? <TableSkeleton rows={6} columns={6} /> : closingsQuery.error ? <ErrorState error={closingsQuery.error} onRetry={closingsQuery.refetch} /> : !closings.length ? (
              <EmptyState title="No daily closings" description="Post the first drawer count at close of business." icon={CalendarCheck} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th className="num">Opening</th><th className="num">Cash sales</th><th className="num">Receipts</th><th className="num">Cash expenses</th><th className="num">Expected</th><th className="num">Counted</th><th className="num">Difference</th><th>Closed by</th></tr></thead>
                  <tbody>
                    {closings.map((closing) => (
                      <tr key={closing._id}>
                        <td className="strong">{date(closing.date)}</td>
                        <td className="num">{money(closing.openingCash)}</td>
                        <td className="num">{money(closing.cashSales)}</td>
                        <td className="num">{money(closing.customerReceipts)}</td>
                        <td className="num">{money(closing.cashExpenses)}</td>
                        <td className="num">{money(closing.expectedCash)}</td>
                        <td className="num">{money(closing.countedCash)}</td>
                        <td className="num" style={{ color: closing.difference === 0 ? 'var(--sage)' : 'var(--clay)' }}>{money(closing.difference)}</td>
                        <td className="small muted">{closing.closedByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}

      {expenseOpen ? (
        <ExpenseModal
          categories={categories}
          suppliers={suppliers}
          onClose={() => setExpenseOpen(false)}
          onSaved={() => { setExpenseOpen(false); invalidate(); success('Expense recorded', 'The operating result has been updated.'); }}
          onError={toastError}
        />
      ) : null}

      {payoutOpen ? (
        <TailorPayoutModal
          tailors={tailors}
          onClose={() => setPayoutOpen(false)}
          onSaved={() => { setPayoutOpen(false); invalidate(); success('Tailor payout recorded', 'The per-tailor ledger and house expenses are updated.'); }}
          onError={toastError}
        />
      ) : null}

      {supplierPay ? (
        <SupplierPaymentModal
          supplier={supplierPay}
          onClose={() => setSupplierPay(null)}
          onSaved={() => { setSupplierPay(null); invalidate(); success('Supplier payment posted', 'The payable has been reduced.'); }}
          onError={toastError}
        />
      ) : null}

      {closingOpen ? (
        <ClosingModal
          latest={latestForClosing}
          onClose={() => setClosingOpen(false)}
          onSaved={() => { setClosingOpen(false); invalidate(); success('Day closed', 'The drawer count is recorded for the house.'); }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}
