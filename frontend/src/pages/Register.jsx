import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Envelope } from '../components/Illustrations.jsx';
import { usePublicStatus } from '../hooks.js';

export default function Register() {
  const { status, error: statusError } = usePublicStatus();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', registrationCode: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrors({});
    setMessage('');
    try {
      const res = await api('/register', { method: 'POST', body: form });
      setDone(res.message);
    } catch (err) {
      setErrors(err.details ?? {});
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  let content;
  if (statusError) {
    content = <p className="text-center text-red-200">{statusError.message}</p>;
  } else if (!status) {
    content = <div className="mx-auto h-64 max-w-md animate-pulse rounded-3xl bg-white/5" />;
  } else if (done) {
    content = (
      <div className="pt-20 text-center">
        <Envelope open>
          <span>
            C'est
            <br />
            noté ✦
          </span>
        </Envelope>
        <h2 className="mt-8 font-display text-3xl text-gold-light">Tu es inscrit(e) ! 🎄</h2>
        <p className="mx-auto mt-3 max-w-md text-cream/80">{done}</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-cream/60">Tu n'as rien d'autre à faire : le jour du tirage, tu recevras par e-mail ton code de révélation.</p>
        <Link to="/" className="btn-ghost mt-8">
          Retour à l'accueil
        </Link>
      </div>
    );
  } else if (!status.registrationOpen) {
    content = (
      <div className="text-center">
        <Envelope open={false} />
        <h2 className="mt-8 font-display text-3xl text-gold-light">Les inscriptions sont closes</h2>
        <p className="mx-auto mt-3 max-w-md text-cream/75">
          {status.drawDone
            ? 'Le tirage a eu lieu : chaque participant a reçu son e-mail personnel.'
            : 'L\'organisatrice a fermé les inscriptions. Contacte-la si tu souhaites participer.'}
        </p>
      </div>
    );
  } else {
    content = (
      <form onSubmit={onSubmit} noValidate className="glass-card mx-auto max-w-lg space-y-5 p-6 sm:p-9">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="firstName" className="field-label">
              Prénom
            </label>
            <input id="firstName" className="field-input" autoComplete="given-name" required maxLength={60} value={form.firstName} onChange={update('firstName')} />
            {errors.firstName && <p className="field-error">{errors.firstName}</p>}
          </div>
          <div>
            <label htmlFor="lastName" className="field-label">
              Nom
            </label>
            <input id="lastName" className="field-input" autoComplete="family-name" required maxLength={60} value={form.lastName} onChange={update('lastName')} />
            {errors.lastName && <p className="field-error">{errors.lastName}</p>}
          </div>
        </div>
        <div>
          <label htmlFor="email" className="field-label">
            Adresse e-mail
          </label>
          <input id="email" type="email" className="field-input" autoComplete="email" required maxLength={254} value={form.email} onChange={update('email')} />
          {errors.email && <p className="field-error">{errors.email}</p>}
        </div>
        {status.requiresRegistrationCode && (
          <div>
            <label htmlFor="code" className="field-label">
              Code d'invitation
            </label>
            <input id="code" className="field-input" autoComplete="off" required maxLength={64} value={form.registrationCode} onChange={update('registrationCode')} />
            <p className="mt-1 text-xs text-cream/50">Communiqué par l'organisatrice.</p>
          </div>
        )}
        {message && (
          <p role="alert" className="rounded-xl border border-red-300/30 bg-santa/20 px-4 py-3 text-sm text-red-100">
            {message}
          </p>
        )}
        <button type="submit" className="btn-primary w-full" disabled={submitting}>
          {submitting ? 'Envoi en cours…' : 'Je participe 🎁'}
        </button>
        <p className="text-center text-xs leading-relaxed text-cream/50">
          Ton adresse sert uniquement à t'envoyer ton code de révélation le jour du tirage.
        </p>
      </form>
    );
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-10 text-center">
        <p className="text-xs uppercase tracking-[0.4em] text-gold">Inscription</p>
        <h1 className="mt-3 font-display text-4xl text-cream sm:text-5xl">Rejoins le Secret Santa</h1>
      </div>
      {content}
    </section>
  );
}
