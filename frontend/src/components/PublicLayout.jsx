import { Link, NavLink, Outlet } from 'react-router-dom';
import Snowfall from './Snowfall.jsx';
import Garland from './Garland.jsx';

const navClass = ({ isActive }) =>
  `rounded-full px-2.5 py-1.5 text-sm transition sm:px-4 ${isActive ? 'bg-gold/15 text-gold-light' : 'text-cream/75 hover:text-cream'}`;

export default function PublicLayout() {
  return (
    <div className="night-sky relative flex min-h-dvh flex-col overflow-x-hidden">
      <Snowfall />
      <Garland />
      <header className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pt-16 sm:px-6">
        <Link to="/" className="whitespace-nowrap font-display text-lg tracking-wide text-gold-light sm:text-xl">
          ✦ <span className="hidden sm:inline">Secret Santa </span>
          <span className="text-cream">2026</span>
        </Link>
        <nav className="flex items-center gap-1" aria-label="Navigation principale">
          <NavLink to="/" end className={navClass}>
            Accueil
          </NavLink>
          <NavLink to="/participer" className={navClass}>
            Participer
          </NavLink>
          <NavLink to="/revelation" className={navClass}>
            Révélation
          </NavLink>
        </nav>
      </header>
      <main className="relative z-10 flex-1">
        <Outlet />
      </main>
      <footer className="relative z-10 border-t border-gold/10 py-8 text-center text-sm text-cream/50">
        <p>Secret Santa 2026 · Chaque attribution est chiffrée et ne s'ouvre qu'avec le code personnel reçu par e-mail.</p>
        <Link to="/admin" className="mt-2 inline-block text-xs text-cream/30 hover:text-gold">
          Espace organisatrice
        </Link>
      </footer>
    </div>
  );
}
