import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore, TOKEN_KEY } from './api';
import { cart } from '../storefront/cart';
import { toast } from './toast';

/**
 * Session state shared by every page.
 *   me          = GET /api/auth/me  ({ user, roleChain, permissions, grantedBy })
 *   can(perm)   = UI convenience only: hides links/buttons. The SERVER (E1 guard) is the real check.
 */
const AuthContext = createContext(null);

/** Where each role lands after signing in. */
/** Every role that signs in on the staff page and works in the staff portal (/ops). */
export const STAFF_ROLES = ['FINANCE', 'FINANCE_ASSOCIATE', 'WAREHOUSE_STAFF', 'WAREHOUSE_ASSOCIATE', 'DELIVERY_DRIVER', 'HR', 'CUSTOMER_SUPPORT', 'CEO'];
export const homeFor = (role) => ({ ADMIN: '/admin', SELLER: '/seller' }[role] || (STAFF_ROLES.includes(role) ? '/ops' : '/'));

/** Which sign-in page each role uses (shown when someone uses the wrong one). */
export const PORTALS = {
  CUSTOMER: { to: '/login', label: 'customer sign-in' },
  SELLER: { to: '/seller/login', label: 'Seller Central' },
  FINANCE: { to: '/staff/login', label: 'staff sign-in' },
  WAREHOUSE_STAFF: { to: '/staff/login', label: 'staff sign-in' },
  HR: { to: '/staff/login', label: 'staff sign-in' },
  CEO: { to: '/staff/login', label: 'staff sign-in' },
  FINANCE_ASSOCIATE: { to: '/staff/login', label: 'staff sign-in' },
  WAREHOUSE_ASSOCIATE: { to: '/staff/login', label: 'staff sign-in' },
  CUSTOMER_SUPPORT: { to: '/staff/login', label: 'staff sign-in' },
  DELIVERY_DRIVER: { to: '/staff/login', label: 'staff sign-in' },
  ADMIN: { to: '/admin/login', label: 'admin console' },
};

export function AuthProvider({ children }) {
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(!!tokenStore.get());
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) { setMe(null); setLoading(false); return null; }
    try {
      const data = await api('/auth/me');
      setMe(data);
      return data;
    } catch {
      tokenStore.clear();
      setMe(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const onUnauthorized = () => {
      tokenStore.clear();
      setMe(null);
      cart.clear();
      setNotice('Your session ended. Please sign in again.');
      toast.info('Your session ended. Please sign in again.');
    };
    window.addEventListener('team3:unauthorized', onUnauthorized);
    return () => window.removeEventListener('team3:unauthorized', onUnauthorized);
  }, []);

  /*
   * One account per browser. The token lives in localStorage, which every tab shares, so when another tab
   * signs in or out we re-read who we are. Without this, an old tab keeps showing (say) the staff screens
   * while its requests already carry the admin's token: it looks like two accounts are signed in at once.
   */
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== TOKEN_KEY && e.key !== null) return;
      if (!e.newValue) {
        setMe(null);
        cart.clear();
        setNotice('You signed out in another tab.');
        return;
      }
      setNotice('You signed in with a different account in another tab, so this tab switched to it.');
      refresh();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refresh]);

  /** portal: 'admin' | 'staff'. Staff pages also send the role the page is for; the server compares it with the account. */
  const login = useCallback(async (email, password, portal, role) => {
    const body = { email, password, portal, ...(role ? { role } : {}) };
    // Starting a new sign-in ends any old session in this browser: revoke that token on the server
    // BEFORE asking for a new one (revoking after would also kill the new token if it is the same account).
    if (tokenStore.get()) {
      try { await api('/auth/logout', { method: 'POST' }); } catch { /* already invalid */ }
      tokenStore.clear(); setMe(null); cart.clear();
    }
    const { token } = await api('/auth/login', { method: 'POST', body, auth: false });
    tokenStore.set(token);
    setNotice('');
    const data = await refresh();
    if (data && data.user) toast.ok(`Signed in as ${data.user.name}.`);
    return data;
  }, [refresh]);

  const register = useCallback(async (name, email, password) => {
    await api('/auth/register', { method: 'POST', body: { name, email, password }, auth: false });
    return login(email, password, 'staff', 'CUSTOMER');
  }, [login]);

  const registerSeller = useCallback(async (name, email, password, shopName, shopSlug) => {
    await api('/auth/register-seller', { method: 'POST', body: { name, email, password, shopName, shopSlug }, auth: false });
    return login(email, password, 'staff', 'SELLER');
  }, [login]);

  /** Server-side logout: bumps token_version, so this token (and any copy of it) stops working. */
  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* already invalid */ }
    tokenStore.clear();
    setMe(null);
    cart.clear();
    toast.ok('You have been signed out. See you soon!');
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const { token } = await api('/auth/password', { method: 'PUT', body: { currentPassword, newPassword } });
    tokenStore.set(token);
    return refresh();
  }, [refresh]);

  const updateName = useCallback(async (name) => {
    const data = await api('/auth/profile', { method: 'PUT', body: { name } });
    setMe(data);
    return data;
  }, []);

  const value = useMemo(() => ({
    me, loading, notice, setNotice, login, register, registerSeller, logout, refresh, changePassword, updateName,
    can: (permission) => !!me && me.permissions.includes(permission),
  }), [me, loading, notice, login, register, registerSeller, logout, refresh, changePassword, updateName]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
