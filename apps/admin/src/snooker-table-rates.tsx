import { useEffect, useState } from 'react';
import { api, ApiError, minor } from './api';

type Table = { id: string; name: string; trackingCode?: string };
type Rate = { version: number; weekdayMinor: number | null; weekendMinor: number | null };

export function SnookerTableRates({ propertyId, tables }: { propertyId: string; tables: Table[] }) {
  const [selected, setSelected] = useState('');
  const table = tables.find(item => item.id === selected);

  return <section aria-labelledby="snooker-rates-heading">
    <h3 id="snooker-rates-heading">Snooker table prices</h3>
    <p className="muted">Set an hourly price for an individual table. Other tables use the Snooker sport price.</p>
    {tables.length ? <label>Snooker pricing table
      <select value={table?.id ?? ''} onChange={event => setSelected(event.target.value)}>
        <option value="">Choose a table</option>
        {tables.map(item => <option key={item.id} value={item.id}>
          {item.trackingCode && item.trackingCode !== item.name ? item.trackingCode + ' · ' : ''}{item.name}
        </option>)}
      </select>
    </label> : <p className="muted">Set an active Snooker table to 60-minute slots in Courts to add a table price.</p>}
    {table && <TableRateForm key={table.id}
      path={`/properties/${propertyId}/resources/${encodeURIComponent(table.id)}/snooker-rate`} />}
  </section>;
}

function TableRateForm({ path }: { path: string }) {
  const [rate, setRate] = useState<Rate | null>(null);
  const [weekday, setWeekday] = useState('');
  const [weekend, setWeekend] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  function showRate(next: Rate) {
    setRate(next);
    setWeekday(next.weekdayMinor === null ? '' : String(next.weekdayMinor / 100));
    setWeekend(next.weekendMinor === null ? '' : String(next.weekendMinor / 100));
  }

  useEffect(() => {
    let live = true;
    api<Rate>(path).then(next => {
      if (live) showRate(next);
    }).catch(() => {
      if (live) setError('Could not load this table’s price.');
    });
    return () => { live = false; };
  }, [path, refresh]);

  async function save(useDefault: boolean) {
    if (!rate || busy || stale) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const next = await api<Rate>(path, 'PUT', {
        expectedVersion: rate.version,
        weekdayMinor: useDefault ? null : minor(weekday),
        weekendMinor: useDefault ? null : minor(weekend)
      });
      showRate(next);
      setMessage(useDefault ? 'Table now uses the default Snooker price.' : 'Table prices saved.');
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        setStale(true);
        setError('This price changed. Reload it before saving again.');
      } else setError(failure instanceof Error ? failure.message : 'Could not save this table’s price.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    {!rate && !error && <p role="status">Loading table price…</p>}
    {rate && <form onSubmit={event => { event.preventDefault(); void save(false); }}>
      <p className="muted">{rate.weekdayMinor === null ? 'Using default Snooker prices.' : 'Using prices for this table.'}</p>
      <div className="form-grid">
        <label>Table weekday price (₹ per hour)
          <input required inputMode="decimal" value={weekday} disabled={busy || stale}
            onChange={event => { setWeekday(event.target.value); setMessage(''); }} />
        </label>
        <label>Table weekend price (₹ per hour)
          <input required inputMode="decimal" value={weekend} disabled={busy || stale}
            onChange={event => { setWeekend(event.target.value); setMessage(''); }} />
        </label>
      </div>
      <div className="button-row">
        <button disabled={busy || stale}>Save table prices</button>
        {rate.weekdayMinor !== null && <button className="secondary" type="button" disabled={busy || stale}
          onClick={() => void save(true)}>Use default Snooker prices</button>}
      </div>
    </form>}
    {error && <p role="alert" className="notice error">{error}</p>}
    {(!rate && error || stale) && <button type="button" className="secondary" onClick={() => {
      setRate(null);
      setStale(false);
      setError('');
      setRefresh(value => value + 1);
    }}>Reload table price</button>}
    {message && <p role="status" className="notice">{message}</p>}
  </>;
}
