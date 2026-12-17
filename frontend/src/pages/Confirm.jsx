import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Envelope } from '../components/Illustrations.jsx';
import { useHashParam } from '../hooks.js';

export default function Confirm() {
  const token = useHashParam('token');
  const [state, setState] = useState({ phase: token ? 'loading' : 'error', message: token ? '' : 'Lien de confirmation incomplet.' });
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api('/confirm-email', { method: 'POST', body: { token } })
      .then((res) => setState({ phase: 'ok', firstName: res.firstName }))
      .catch((err) => setState({ phase: 'error', message: err.message }));
  }, [token]);

  return (
    <section className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
      {state.phase === 'loading' && <p className="text-cream/70">Confirmation en cours…</p>}
      {state.phase === 'ok' && (
        <>
          <Envelope open>
            <span>Merci {state.firstName} !</span>
          </Envelope>
          <h1 className="mt-8 font-display text-4xl text-gold-light">Participation confirmée 🎄</h1>
          <p className="mt-4 text-cream/80">
            Tu recevras un e-mail personnel le jour du tirage, avec le prénom de la personne à gâter et ton code de révélation.
            Garde-le précieusement !
          </p>
          <Link to="/" className="btn-ghost mt-8">
            Retour à l'accueil
          </Link>
        </>
      )}
      {state.phase === 'error' && (
        <>
          <h1 className="font-display text-4xl text-gold-light">Oups…</h1>
          <p className="mt-4 text-cream/80">{state.message}</p>
          <p className="mt-2 text-sm text-cream/60">Si le lien a expiré, réinscris-toi avec la même adresse : un nouveau lien te sera envoyé.</p>
          <Link to="/participer" className="btn-primary mt-8">
            Recevoir un nouveau lien
          </Link>
        </>
      )}
    </section>
  );
}
