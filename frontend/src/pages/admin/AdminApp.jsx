import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import AdminLogin from './AdminLogin.jsx';
import AdminDashboard from './AdminDashboard.jsx';

export default function AdminApp() {
  const [session, setSession] = useState({ checked: false, email: null });

  const check = useCallback(async () => {
    try {
      const me = await api('/admin/me');
      setSession({ checked: true, email: me.email });
    } catch {
      setSession({ checked: true, email: null });
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  useEffect(() => {
    document.title = 'Espace organisatrice · Secret Santa 2026';
    return () => {
      document.title = 'Secret Santa 2026';
    };
  }, []);

  if (!session.checked) return <div className="min-h-dvh bg-cream" />;
  if (!session.email) return <AdminLogin onLoggedIn={check} />;
  return <AdminDashboard email={session.email} onLoggedOut={() => setSession({ checked: true, email: null })} />;
}
