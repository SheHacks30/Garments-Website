import { money } from '../lib/format';

export default function InvoiceDocument({ invoice }) {
  if (!invoice) return null;
  const company = invoice.companySnapshot || {};
  const customer = invoice.customerSnapshot || {};
  const address = company.address || {};
  const customerAddress = customer.address || {};
  return (
    <article className="invoice-sheet" id="invoice-sheet">
      <div className="invoice-head">
        <div className="invoice-brand">
          <strong>AUTOMORA</strong>
          <span>Atelier · Bombay</span>
          <p>{company.legalName || company.companyName}<br />{address.line1}{address.line2 ? `, ${address.line2}` : ''}<br />{address.city} {address.pincode} · {address.state}<br />GSTIN {company.gstin || '—'} · {company.phone || ''}</p>
        </div>
        <div className="invoice-id">
          <h2>TAX INVOICE</h2>
          <span>{invoice.invoiceNumber}</span>
          <p style={{ marginTop: 8, fontSize: 10, color: '#55524a' }}>
            Date · {new Date(invoice.invoiceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}<br />
            Place of supply · {invoice.placeOfSupply || '—'}<br />
            Tax mode · {invoice.taxMode === 'inter' ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)'}
          </p>
        </div>
      </div>

      <div className="invoice-meta">
        <div style={{ flex: 1 }}>
          <h4>Billed to</h4>
          <strong>{customer.name || 'Walk-in client'}</strong>
          <p>
            {customer.code ? `${customer.code} · ` : ''}{customer.mobile || ''}<br />
            {customerAddress.line1}{customerAddress.city ? `, ${customerAddress.city}` : ''}<br />
            {customer.gstin ? `GSTIN ${customer.gstin}` : customerAddress.state || ''}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <h4>Invoice status</h4>
          <strong>{invoice.paymentStatus?.toUpperCase()}</strong>
          <p>{invoice.status === 'partially_returned' ? 'Partially returned' : invoice.status}<br />{invoice.items.length} line{invoice.items.length === 1 ? '' : 's'}</p>
        </div>
      </div>

      <table className="invoice-table">
        <thead>
          <tr>
            <th>Piece</th>
            <th>HSN</th>
            <th className="num">Qty</th>
            <th className="num">Rate</th>
            <th className="num">Discount</th>
            <th className="num">Taxable</th>
            <th className="num">GST</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item) => (
            <tr key={item._id}>
              <td><strong>{item.name}</strong><br /><span style={{ color: '#6a665c' }}>{item.size} / {item.color} · {item.sku}</span></td>
              <td>{item.hsn || '—'}</td>
              <td className="num">{item.quantity}</td>
              <td className="num">{money(item.unitPrice)}</td>
              <td className="num">{money(item.discountAmount)}</td>
              <td className="num">{money(item.taxableValue)}</td>
              <td className="num">{item.taxRate}%</td>
              <td className="num">{money(item.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="invoice-totals">
        <div><span>Subtotal</span><strong>{money(invoice.subtotal)}</strong></div>
        {invoice.discountTotal > 0 ? <div><span>Discount {invoice.discountPercent ? `(${invoice.discountPercent}%)` : ''}</span><strong>− {money(invoice.discountTotal)}</strong></div> : null}
        <div><span>Taxable value</span><strong>{money(invoice.taxableValue)}</strong></div>
        {invoice.taxMode === 'inter' ? (
          <div><span>IGST</span><strong>{money(invoice.igst)}</strong></div>
        ) : (
          <>
            <div><span>CGST</span><strong>{money(invoice.cgst)}</strong></div>
            <div><span>SGST</span><strong>{money(invoice.sgst)}</strong></div>
          </>
        )}
        {invoice.roundOff ? <div><span>Round off</span><strong>{money(invoice.roundOff)}</strong></div> : null}
        <div className="grand"><span>Total</span><strong>{money(invoice.total)}</strong></div>
        <div><span>Paid</span><strong>{money(invoice.paid)}</strong></div>
        {invoice.balance > 0 ? <div><span>Balance due</span><strong>{money(invoice.balance)}</strong></div> : null}
      </div>

      {invoice.amountInWords ? <p className="invoice-words">In words · {invoice.amountInWords}</p> : null}
      {invoice.payments?.length ? (
        <p style={{ marginTop: 8, fontSize: 9.5, color: '#55524a' }}>
          Payments tendered · {invoice.payments.map((payment) => `${payment.mode.replace('_', ' ')} ${money(payment.amount)}`).join(' · ')}
        </p>
      ) : null}

      <div className="invoice-foot">
        <div><strong>Terms</strong>{company.invoiceTerms || 'Ready-made pieces may be exchanged in original condition with the invoice.'}</div>
        <div style={{ textAlign: 'right' }}><strong>With gratitude</strong>{company.invoiceFooter || 'Automora Atelier, Bombay.'}</div>
      </div>
    </article>
  );
}
