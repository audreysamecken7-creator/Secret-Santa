import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="font-display text-7xl text-gold">404</p>
      <h1 className="mt-4 font-display text-3xl text-cream">Ce chemin s'est perdu dans la neige</h1>
      <Link to="/" className="btn-primary mt-8">
        Retour à l'accueil
      </Link>
    </section>
  );
}
