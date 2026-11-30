import { useCallback, useEffect, useState } from 'react';
import Icon from './Icons';

/**
 * Site-wide pop-up acknowledgements ("toasts"), bottom-right, auto-dismiss.
 *  - toast.ok / toast.err / toast.info: a page says exactly what happened ("Restock #12 accepted").
 *  - api() calls toast.auto() after every successful POST/PUT/PATCH/DELETE. That generic message waits
 *    briefly; if the page shows its own message meanwhile (or soon after), the generic one is dropped,
 *    so every action is acknowledged once, with the most specific text available.
 *  - useFlash(): drop-in for `const [msg, setMsg] = useState(null)` that also pops the message.
 */
const listeners = new Set();
let items = [];
let seq = 0;
let lastSpecific = 0;
const emit = () => listeners.forEach((l) => l(items));

function remove(id) { items = items.filter((t) => t.id !== id); emit(); }

function push(text, type = 'ok', { generic = false, ms } = {}) {
  if (!text) return;
  const now = Date.now();
  if (!generic) {
    lastSpecific = now;
    items = items.filter((t) => !(t.generic && now - t.at < 2500));      // a specific message replaces a fresh generic one
    if (items.some((t) => t.text === text && now - t.at < 1500)) return; // same message twice in a row
  }
  const id = ++seq;
  items = [...items.slice(-3), { id, text, type, generic, at: now }];
  emit();
  setTimeout(() => remove(id), ms || (type === 'error' ? 6500 : 4000));
}

export const toast = {
  ok: (text, opts) => push(text, 'ok', opts),
  err: (text, opts) => push(text, 'error', opts),
  info: (text, opts) => push(text, 'info', opts),
  /** Generic acknowledgement from api(); skipped if the page says something specific around the same time. */
  auto(text) {
    const asked = Date.now();
    setTimeout(() => { if (lastSpecific < asked - 50) push(text, 'ok', { generic: true }); }, 700);
  },
};

/** Turns the message shapes used across the pages into { text, type }. */
function readMsg(m) {
  if (!m || typeof m !== 'object') return null;
  if (typeof m.ok === 'string' && m.ok) return { text: m.ok, type: 'ok' };
  if (typeof m.err === 'string' && m.err) return { text: m.err, type: 'error' };
  if (m.text) {
    if (m.type === 'ok' || m.ok === true) return { text: m.text, type: 'ok' };
    if (m.type === 'error' || m.ok === false) return { text: m.text, type: 'error' };
    return { text: m.text, type: 'info' };
  }
  return null;
}

export function useFlash(initial = null) {
  const [msg, set] = useState(initial);
  const setMsg = useCallback((v) => {
    set(v);
    const t = readMsg(typeof v === 'function' ? null : v);
    if (t) push(t.text, t.type);
  }, []);
  return [msg, setMsg];
}

export function Toaster() {
  const [list, setList] = useState(items);
  useEffect(() => { listeners.add(setList); return () => listeners.delete(setList); }, []);
  if (!list.length) return null;
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          <span className="toast-ic"><Icon name={t.type === 'ok' ? 'check' : t.type === 'error' ? 'alert' : 'info'} /></span>
          <span className="toast-text">{t.text}</span>
          <button className="toast-x" aria-label="Dismiss" onClick={() => remove(t.id)}><Icon name="x" /></button>
        </div>
      ))}
    </div>
  );
}
