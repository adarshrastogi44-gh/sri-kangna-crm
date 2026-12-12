import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Hidden } from '../salesLock';
import { Badge, Empty, ErrorBox, Loading, Modal, MonthPicker } from '../components';
import { customerMap, fetchAll, fmtDate, inr, loadProducts, monthKey, monthLabel, monthRange, must, parseItems, today, addDays , isReturnLine, returnName } from '../utils';

// Every sold line from all bills: { name, qty, rate, date, bill, customer }
function soldLines(bills, cmap) {
  const out = [];
  bills.forEach((b) => {
    const { lines, ok } = parseItems(b.items);
    if (!ok) return;
    lines.filter((l) => l.name !== 'Discount').forEach((l) => {
      // a returned item reduces the pcs sold of that item
      const ret = isReturnLine(l);
      const name = ret ? returnName(l) : l.name;
      out.push({ key: name.trim().toLowerCase(), name, qty: ret ? -l.qty : l.qty, rate: ret ? -l.rate : l.rate, date: b.bill_date, bill: b, c: cmap[b.customer_id], ret });
    });
  });
  return out;
}
const PERIODS = [['all', 'All time'], ['month', 'This month'], ['pick', 'By month'], ['30', 'Last 30 days'], ['today', 'Today']];
const periodStart = (p) => (p === 'today' ? today() : p === 'month' ? `${monthKey()}-01` : p === '30' ? addDays(-29) : '');

export default function Items() {
  const [sales, setSales] = useState(null);
  const [period, setPeriod] = useState('all');
  const [pickMonth, setPickMonth] = useState(monthKey());
  const [openItem, setOpenItem] = useState(null);
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => { setErr(null); loadProducts().then(setList).catch((e) => { setErr(e); setList([]); }); }, [tick]);
  useEffect(() => {
    Promise.all([fetchAll(() => supabase.from('bills').select('id,customer_id,bill_date,items')), customerMap()])
      .then(([bills, cmap]) => setSales(soldLines(bills, cmap))).catch(() => setSales([]));
  }, [tick]);
  // 'By month': only bills dated inside the chosen month
  const [from, to] = period === 'pick' ? monthRange(pickMonth) : [periodStart(period), ''];
  const inPeriod = (sales || []).filter((x) => (!from || x.date >= from) && (!to || x.date < to));
  const periodName = period === 'pick' ? monthLabel(pickMonth) : PERIODS.find(([k]) => k === period)[1];
  const sold = inPeriod.reduce((g, x) => { (g[x.key] ||= { pcs: 0, amt: 0, last: '' }); g[x.key].pcs += x.qty; g[x.key].amt += x.qty * x.rate; if (!x.ret && x.date > g[x.key].last) g[x.key].last = x.date; return g; }, {});
  const soldOf = (name) => sold[name.trim().toLowerCase()] || { pcs: 0, amt: 0, last: '' };

  const ql = q.trim().toLowerCase();
  const shown = (list || []).filter((p) => !ql || p.name.toLowerCase().includes(ql) || (p.category || '').toLowerCase().includes(ql));
  const groups = Object.entries(shown.reduce((g, p) => { const k = p.category || 'Other'; (g[k] ||= []).push(p); return g; }, {}))
    .sort(([x], [y]) => (x === 'Other') - (y === 'Other') || x.localeCompare(y));
  const done = () => { setEdit(null); setTick((t) => t + 1); };
  // Totals for the bottom of the table
  const sumOf = (items) => items.reduce((t, p) => { const x = soldOf(p.name); return { pcs: t.pcs + x.pcs, amt: t.amt + x.amt }; }, { pcs: 0, amt: 0 });
  const listTotal = sumOf(shown);
  const listed = new Set((list || []).map((p) => p.name.trim().toLowerCase()));
  // sales of items typed by hand on bills (not in the item list), e.g. "Add an item that's not in the list"
  const other = Object.entries(sold).filter(([k]) => !listed.has(k)).reduce((t, [, x]) => ({ pcs: t.pcs + x.pcs, amt: t.amt + x.amt }), { pcs: 0, amt: 0 });

  return (
    <>
      <div className="page-head">
        <h1>Items <span className="muted light">· {list ? list.length : ''}</span></h1>
        <div className="actions"><button className="btn primary" onClick={() => setEdit({})} disabled={Boolean(err)}>+ New item</button></div>
      </div>
      {err && (
        <div className="error">
          The item list isn't set up yet. Open Supabase → SQL Editor, run the file <b>setup-extra.sql</b> from the download, then refresh this page.
          <div className="small">({err.message})</div>
        </div>
      )}
      <p className="muted small">Items you add here appear in the list (grouped by category) when you create a bill. You enter the quantity and price on each bill.</p>
      <div className="toolbar">
        <input className="search rent-search" placeholder="Search items or category…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="tabs">{PERIODS.map(([k, l]) => <button key={k} className={period === k ? 'active' : ''} onClick={() => setPeriod(k)}>{l}</button>)}</div>
        {period === 'pick' && <MonthPicker value={pickMonth} onChange={setPickMonth} />}
      </div>
      <p className="muted small">Pcs sold are counted from your bills. Click an item to see when it was sold and to whom.</p>
      {!list ? <Loading /> : (
        <section className="card flush">
          {shown.length === 0 ? <Empty>{list.length ? 'No matching items.' : 'No items yet. Add your first item.'}</Empty> : (
            <table>
              <thead><tr><th>Item</th><th className="num">Pcs sold</th><th className="num hide-sm">Sale value</th><th className="hide-sm">Last sold</th><th>Status</th><th></th></tr></thead>
              {groups.map(([cat, items]) => (
                <tbody key={cat}>
                  <tr className="group-row"><td>{cat} <span className="muted">· {items.length} items</span></td><td className="num">{sumOf(items).pcs} <span className="muted small">pcs</span></td><td className="num hide-sm"><Hidden dots="●●●">{inr(sumOf(items).amt)}</Hidden></td><td colSpan="3" className="hide-sm" /></tr>
                  {items.map((p) => (
                    <tr key={p.id} className="click" onClick={() => setOpenItem(p)}>
                      <td><strong>{p.name}</strong></td>
                      <td className="num"><b className="pcs">{soldOf(p.name).pcs}</b> <span className="muted small">pcs</span></td>
                      <td className="num hide-sm"><Hidden dots="●●●">{inr(soldOf(p.name).amt)}</Hidden></td>
                      <td className="hide-sm">{soldOf(p.name).last ? fmtDate(soldOf(p.name).last) : '—'}</td>
                      <td>{p.active === false ? <Badge>Hidden</Badge> : <Badge tone="green">Active</Badge>}</td>
                      <td className="row-actions" onClick={(e) => e.stopPropagation()}><button className="link" onClick={() => setEdit(p)}>Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              ))}
              <tbody>
                <tr className="total-row"><td><b>Total · all {ql ? 'matching ' : ''}items</b> <span className="muted small">· {periodName}</span></td><td className="num"><b>{listTotal.pcs}</b> <span className="muted small">pcs</span></td><td className="num hide-sm"><b><Hidden>{inr(listTotal.amt)}</Hidden></b></td><td colSpan="3" className="hide-sm" /></tr>
                {!ql && (other.pcs !== 0 || other.amt !== 0) && <>
                  <tr className="muted-row"><td>Items typed on bills (not in this list)</td><td className="num">{other.pcs} <span className="muted small">pcs</span></td><td className="num hide-sm"><Hidden dots="●●●">{inr(other.amt)}</Hidden></td><td colSpan="3" className="hide-sm" /></tr>
                  <tr className="total-row grand"><td><b>Grand total · all items sold</b></td><td className="num"><b>{listTotal.pcs + other.pcs}</b> <span className="muted small">pcs</span></td><td className="num hide-sm"><b><Hidden>{inr(listTotal.amt + other.amt)}</Hidden></b></td><td colSpan="3" className="hide-sm" /></tr>
                </>}
              </tbody>
            </table>
          )}
        </section>
      )}
      {openItem && (
        <Modal title={`${openItem.name} — sales`} onClose={() => setOpenItem(null)}>
          <ItemSales item={openItem} lines={inPeriod.filter((x) => x.key === openItem.name.trim().toLowerCase())} period={periodName} />
        </Modal>
      )}
      {edit && <Modal title={edit.id ? 'Edit item' : 'New item'} onClose={() => setEdit(null)}><ItemForm item={edit} cats={[...new Set((list || []).map((p) => p.category).filter(Boolean))].sort()} onSaved={done} onCancel={() => setEdit(null)} /></Modal>}
    </>
  );
}

function ItemSales({ item, lines, period }) {
  const rows = [...lines].sort((a, b) => b.date.localeCompare(a.date));
  const pcs = rows.reduce((t, x) => t + x.qty, 0);
  const amt = rows.reduce((t, x) => t + x.qty * x.rate, 0);
  return (
    <div className="item-sales">
      <div className="stats">
        <div className="stat"><div className="stat-label">Pcs sold · {period}</div><div className="stat-value">{pcs}</div></div>
        <div className="stat"><div className="stat-label">Sale value</div><div className="stat-value"><Hidden>{inr(amt)}</Hidden></div></div>
        <div className="stat"><div className="stat-label">Customers</div><div className="stat-value">{new Set(rows.map((x) => x.bill.customer_id)).size}</div></div>
      </div>
      {rows.length === 0 ? <Empty>Not sold {period === 'All time' ? 'yet' : 'in this period'}.</Empty> : (
        <table>
          <thead><tr><th>Date</th><th>Sold to</th><th className="num">Pcs</th><th className="num">Rate</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={i}>
                <td>{fmtDate(x.date)}</td>
                <td><strong>{x.c?.name || 'Unknown'}</strong>{x.ret && <span className="badge amber" style={{ marginLeft: 6 }}>↩ Returned</span>}{x.c?.phone && <div className="muted small">{x.c.phone}</div>}</td>
                <td className="num"><b>{x.qty}</b></td>
                <td className="num">{inr(x.rate)}</td>
                <td className="num">{inr(x.qty * x.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">{item.category || 'No category'}</p>
    </div>
  );
}

function ItemForm({ item, cats, onSaved, onCancel }) {
  const [f, setF] = useState({ name: item.name || '', category: item.category || '', active: item.active !== false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const row = { name: f.name.trim().replace(/[@\n]/g, ' '), category: f.category.trim() || null, active: f.active };
      if (item.id) must(await supabase.from('products').update(row).eq('id', item.id));
      else must(await supabase.from('products').insert(row));
      onSaved();
    } catch (x) { setError(x); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete "${item.name}"? Old bills keep their item text.`)) return;
    const { error } = await supabase.from('products').delete().eq('id', item.id);
    if (error) setError(error); else onSaved();
  };
  return (
    <form className="form" onSubmit={submit}>
      <label>Item name *<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></label>
      <label>Category
        <input list="item-cats" placeholder="e.g. Suits, Sarees, Dupattas" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
        <datalist id="item-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Show this item when making bills</label>
      <ErrorBox error={error} />
      <div className="form-actions">
        {item.id && <button type="button" className="btn ghost danger-text" onClick={remove}>Delete</button>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}
