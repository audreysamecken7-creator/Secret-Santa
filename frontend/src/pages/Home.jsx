import { Link } from 'react-router-dom';
import Countdown from '../components/Countdown.jsx';
import { GiftScene, Tree } from '../components/Illustrations.jsx';
import { usePublicStatus } from '../hooks.js';

const STEPS = [
  { n: '01', title: 'Inscris-toi', text: 'Ton prénom, ton nom et ton adresse e-mail. Rien de plus.' },
  { n: '02', title: 'Confirme ton adresse', text: 'Un lien t\'est envoyé pour vérifier que le Père Noël pourra bien t\'écrire.' },
  { n: '03', title: 'Le tirage secret', text: 'Le serveur tire au sort : personne ne tombe sur soi-même, chacun offre et reçoit un seul cadeau.' },
  { n: '04', title: 'Ton e-mail personnel', text: 'Tu reçois le prénom de la personne à gâter, et un code personnel qui ne sert qu\'à toi.' },
  { n: '05', title: 'Le 25 décembre', text: 'La page de révélation s\'ouvre : ton cadeau s\'ouvre et la magie se poursuit.' },
];

export default function Home() {
  const { status, offset } = usePublicStatus();

  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
        <div className="animate-fade-up text-center lg:text-left">
          <p className="text-xs uppercase tracking-[0.45em] text-gold">✦ Noël 2026 ✦</p>
          <h1 className="gold-text mt-4 font-display text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
            SECRET SANTA 2026
          </h1>
          <p className="mt-5 font-display text-xl italic text-cream/90 sm:text-2xl">La magie de Noël commence par une surprise...</p>

          <div className="mt-9">
            <p className="mb-3 text-sm uppercase tracking-[0.3em] text-cream/60">Jusqu'au 25 décembre 2026</p>
            <Countdown target={status?.eventStartAt} offset={offset} doneLabel="Joyeux Noël ! 🎄" alignStartOnDesktop />
          </div>

          <div className="mt-9 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <Link to="/participer" className="btn-primary text-lg">
              Participer au Secret Santa
            </Link>
            <Link to="/revelation" className="btn-ghost">
              Page de révélation
            </Link>
          </div>
          {status && status.participantCount > 0 && (
            <p className="mt-5 text-sm text-cream/60">
              {status.participantCount} participant{status.participantCount > 1 ? 's' : ''} inscrit{status.participantCount > 1 ? 's' : ''}
              {status.drawDone ? ' · le tirage a eu lieu' : ''}
            </p>
          )}
        </div>

        <div className="animate-fade-up [animation-delay:200ms]">
          <GiftScene className="mx-auto w-full max-w-lg drop-shadow-[0_30px_60px_rgba(0,0,0,0.45)]" />
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="glass-card relative overflow-hidden px-6 py-8 text-center sm:px-10">
          <div className="absolute -left-6 -top-4 h-24 w-24 rotate-12 opacity-20">
            <Tree star={false} />
          </div>
          <p className="font-display text-2xl text-gold-light sm:text-3xl">Ton cadeau est secret. Ton destinataire aussi... jusqu'au jour J !</p>
        </div>
      </section>

      <section id="fonctionnement" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="text-center">
          <p className="text-xs uppercase tracking-[0.4em] text-gold">Comment ça marche</p>
          <h2 className="mt-3 font-display text-4xl text-cream sm:text-5xl">Cinq étapes vers la surprise</h2>
        </div>
        <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((s, i) => (
            <li
              key={s.n}
              className="glass-card animate-fade-up p-6 transition duration-300 hover:-translate-y-1 hover:border-gold/50"
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <span className="font-display text-3xl text-santa">{s.n}</span>
              <h3 className="mt-3 font-display text-xl text-gold-light">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-cream/75">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-24 sm:px-6">
        <div className="grid gap-8 rounded-3xl border border-gold/20 bg-gradient-to-br from-santa/25 via-pine/30 to-pine-night p-8 sm:p-12 md:grid-cols-[auto_1fr] md:items-center">
          <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border border-gold/40 bg-pine-night/60 text-5xl shadow-lg" aria-hidden="true">
            🔒
          </div>
          <div>
            <h2 className="font-display text-3xl text-cream">Un secret bien gardé, même par l'organisatrice</h2>
            <p className="mt-3 leading-relaxed text-cream/75">
              Le tirage a lieu sur le serveur, en une seule fois, sans retour en arrière possible. Chaque attribution est
              chiffrée avec une clé qui n'existe que dans ton e-mail : l'espace d'administration permet de gérer les
              participants et le suivi des envois, mais n'offre aucun moyen de consulter qui offre à qui.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
