import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Tree } from '../../components/Illustrations.jsx';

export default function AdminLogin({ onLoggedIn }) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/admin/login', { method: 'POST', body: form });
      setForm({ email: '', password: '' });
      onLoggedIn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="night-sky flex min-h-dvh items-center justify-center px-4 py-12">
      <form onSubmit={onSubmit} className="glass-card w-full max-w-sm space-y-5 p-8">
        <Tree className="mx-auto h-20 w-20" />
        <div className="text-center">
          <h1 className="font-display text-3xl text-cream">Espace organisatrice</h1>
          <p className="mt-1 text-sm text-cream/60">Gestion des participants et du tirage</p>
        </div>
        <div>
          <label htmlFor="admin-email" className="field-label">
            E-mail
          </label>
          <input
            id="admin-email"
            type="email"
            className="field-input"
            autoComplete="username"
            required
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
        </div>
        <div>
          <label htmlFor="admin-password" className="field-label">
            Mot de passe
          </label>
          <input
            id="admin-password"
            type="password"
            className="field-input"
            autoComplete="current-password"
            required
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
          />
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-santa/25 px-4 py-3 text-sm text-red-100">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <Link to="/" className="block text-center text-sm text-cream/50 hover:text-gold">
          ← Retour au site
        </Link>
      </form>
    </div>
  );
}
