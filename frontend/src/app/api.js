/**
 * One fetch wrapper for every page.
 *  - adds the JWT from localStorage
 *  - parses JSON and throws ApiError on 4xx/5xx
 *  - ApiError.ours = true when the problem is on OUR side (server down, crash, no network to us),
 *    so pages can tell the customer "this isn't your fault" instead of blaming their password
 *  - a 401 on a signed-in call clears the session (expired / revoked token)
 */
import { toast } from './toast';
import { BRAND } from '../config';

export const TOKEN_KEY = 'team3.token';
export const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);

export class ApiError extends Error {
  constructor(status, code, message, details, ours = false, devInfo = '') {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.ours = ours;
    this.devInfo = devInfo;
  }
}

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* private mode */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

const OUR_FAULT = 'Something went wrong on our side, not with your details. Please try again in a minute.';
const DEV_HINT = {
  SERVER_DOWN: 'The API server is not running. Run "npm run dev" (it starts the server and the website together).',
  DB_DOWN: 'MySQL is not reachable. Start MySQL in XAMPP, run "npm run db:reset", then restart the server.',
  FAIL_CLOSED: 'The permission cache is not built (usually MySQL was down when the server started). Restart the server.',
};

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = tokenStore.get();
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, 'NETWORK', "We can't reach the store right now. Check your internet connection and try again.", null, true,
      'fetch() failed: the website itself is not being served, or the browser is offline.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON: proxy error page, crash, etc. */ }
  if (!res.ok) {
    if (res.status === 401 && auth && token) window.dispatchEvent(new Event('team3:unauthorized'));
    const code = (data && data.error) || (res.status >= 500 ? 'SERVER_DOWN' : 'ERROR');
    if (res.status >= 500) {
      throw new ApiError(res.status, code, OUR_FAULT, null, true, DEV_HINT[code] || (data && data.message) || `HTTP ${res.status} with no details. Check the server terminal.`);
    }
    throw new ApiError(res.status, code, (data && data.message) || `Request failed (${res.status})`, data && data.details);
  }
  if (method !== 'GET') { const t = ackFor(method, path); if (t) toast.auto(t); }
  return data || {};
}

/**
 * Acknowledgement shown after a successful change, when the page itself does not say something more specific.
 * null = no pop-up (sign-in, previews, price quotes, the access lab: they are not "actions" the user must see confirmed).
 */
const SILENT = [/^\/auth\/(login|logout|check|refresh)/, /^\/checkout\/quote/, /\/preview$/, /^\/orders(\/\d+\/pay)?$/, /upload-image/];
const ACK = [
  [/^\/auth\/register-seller/, 'Application sent. We will review your shop.'],
  [/^\/auth\/register/, `Account created. Welcome to ${BRAND.name}!`],
  [/^\/auth\/password/, 'Password changed.'],
  [/^\/auth\/profile/, 'Profile updated.'],
  [/^\/ops\/intake\/\d+\/confirm/, 'Restock accepted. Stock has been added.'],
  [/^\/ops\/intake\/\d+\/reject/, 'Shipment rejected. The seller will be told why.'],
  [/^\/ops\/intake\/new/, 'Delivery registered at the warehouse.'],
  [/^\/ops\/stock\//, 'Stock updated.'],
  [/^\/ops\/orders\/\d+\/issue/, 'Issue reported on the order.'],
  [/^\/ops\/orders\/\d+\/status/, 'Order status updated.'],
  [/^\/ops\/refunds\/\d+\/escalate/, 'Refund escalated to Finance.'],
  [/^\/ops\/refunds\//, 'Refund decision saved.'],
  [/^\/ops\/delivery\/runs/, (m) => (m === 'DELETE' ? 'Delivery run cancelled.' : 'Delivery run created.')],
  [/^\/driver\/runs\/\d+\/start/, 'Run started. Drive safe!'],
  [/^\/driver\/runs\/.*\/stops\//, 'Stop updated.'],
  [/^\/customer\/orders\/\d+\/cancel/, 'Order cancelled.'],
  [/^\/customer\/orders\/\d+\/refund/, 'Refund requested. We will update you soon.'],
  [/\/messages$/, 'Message sent.'],
  [/^\/support\/tickets\/\d+\/resolve/, 'Ticket resolved.'],
  [/^\/my\/tickets$/, 'Ticket raised. Support will reply here.'],
  [/^\/my\/addresses\/\d+\/default/, 'Default address changed.'],
  [/^\/my\/addresses/, (m) => (m === 'DELETE' ? 'Address deleted.' : m === 'POST' ? 'Address saved.' : 'Address updated.')],
  [/^\/hr\/candidates/, 'Candidate updated.'],
  [/^\/accounts\/requests\/\d+\//, 'Request decided.'],
  [/^\/accounts\/requests/, 'Request sent to Admin.'],
  [/^\/team\/members/, (m) => (m === 'DELETE' ? 'Removed from the team.' : 'Added to the team.')],
  [/\/approve$/, 'Approved.'],
  [/\/reject$/, 'Rejected.'],
  [/^\/seller\/shop\/reapply/, 'Shop sent for review again.'],
  [/^\/seller\/shop/, 'Shop saved.'],
  [/\/featured$/, 'Featured setting saved.'],
  [/^\/seller\/products$/, 'Product submitted for approval.'],
  [/^\/catalog\/products\//, (m) => (m === 'DELETE' ? 'Product deleted.' : 'Product updated.')],
  [/^\/products\/\d+\/reviews\/\d+\/helpful$/, 'Marked as helpful.'],
  [/^\/products\/\d+\/reviews$/, 'Your review has been saved.'],
];
function ackFor(method, path) {
  const p = path.split('?')[0];
  if (SILENT.some((r) => r.test(p))) return null;
  const hit = ACK.find(([r]) => r.test(p));
  if (hit) return typeof hit[1] === 'function' ? hit[1](method) : hit[1];
  return method === 'DELETE' ? 'Deleted.' : method === 'POST' ? 'Done.' : 'Changes saved.';
}

/**
 * Raw call that never touches the stored session: used by the self-test page,
 * which logs in as several demo users side by side. Returns { status, data } and never throws on 4xx.
 */
export async function rawCall(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    return { status: res.status, data };
  } catch {
    return { status: 0, data: { message: 'server not reachable' } };
  }
}
