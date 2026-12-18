import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import Modal from '../../components/Modal.jsx';
import { formatDateTime } from '../../hooks.js';

const BTN = {
  primary: 'adm-btn adm-btn-primary',
  danger: 'adm-btn adm-btn-danger',
  ghost: 'adm-btn adm-btn-ghost',
};

const MAIL_STATUS = {
  pending: { label: 'En file', cls: 'bg-amber-100 text-amber-800' },
  sending: { label: 'Envoi…', cls: 'bg-sky-100 text-sky-800' },
  sent: { label: 'Envoyé', cls: 'bg-emerald-100 text-emerald-800' },
  failed: { label: 'Échec', cls: 'bg-red-100 text-red-800' },
};

function fmt(date) {
  return date ? new Date(date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';
}

function Stat({ label, value, tone = 'text-pine' }) {
  return (
    <div className="adm-card">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink/50">{label}</p>
      <p className={`mt-1 font-display text-4xl ${tone}`}>{value}</p>
    </div>
  );
}

function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(onClose, 6000);
    return () => clearTimeout(id);
  }, [toast, onClose]);
  if (!toast) return null;
  return (
    <div
      role="status"
      className={`fixed bottom-4 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-2xl px-5 py-3 text-sm shadow-xl ${
        toast.type === 'error' ? 'bg-santa text-cream' : 'bg-pine text-cream'
      }`}
    >
      {toast.text}
    </div>
  );
}

function ParticipantForm({ initial, onCancel, onSaved, notify }) {
  const editing = Boolean(initial?.id);
  const [form, setForm] = useState({
    firstName: initial?.firstName ?? '',
    lastName: initial?.lastName ?? '',
    email: initial?.email ?? '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const res = editing
        ? await api(`/admin/participants/${initial.id}`, { method: 'PATCH', body: form })
        : await api('/admin/participants', { method: 'POST', body: form });
      const v = res.verification;
      notify(
        v === 'sent'
          ? 'Participant enregistré. Un lien de confirmation lui a été envoyé.'
          : v === 'failed'
            ? `Participant enregistré, mais l'e-mail de confirmation n'a pas pu partir${res.verificationError ? ` : ${res.verificationError}` : '.'}`
            : 'Participant enregistré.',
        v === 'failed' ? 'error' : 'ok',
      );
      onSaved();
    } catch (err) {
      setErrors(err.details ?? {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const field = (key, label, type = 'text', autoComplete = 'off') => (
    <div>
      <label htmlFor={`p-${key}`} className="adm-label">
        {label}
      </label>
      <input
        id={`p-${key}`}
        type={type}
        className="adm-input"
        autoComplete={autoComplete}
        required
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      />
      {errors[key] && <p className="mt-1 text-sm text-santa">{errors[key]}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {field('firstName', 'Prénom')}
        {field('lastName', 'Nom')}
      </div>
      {field('email', 'E-mail', 'email')}
      {editing && form.email.trim().toLowerCase() !== initial.email.toLowerCase() && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Changer l'adresse annule sa confirmation : un nouveau lien sera envoyé, et l'ancienne adresse sera prévenue du changement.
        </p>
      )}
      {!editing && <p className="text-sm text-ink/60">Un lien de confirmation sera envoyé à cette adresse. Le tirage n'est possible qu'une fois toutes les adresses confirmées.</p>}
      {message && <p className="text-sm text-santa">{message}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className={BTN.ghost} onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className={BTN.primary} disabled={busy}>
          {busy ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Ajouter'}
        </button>
      </div>
    </form>
  );
}

function ImportForm({ onDone }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200_000) {
      setError('Fichier trop volumineux (200 Ko max).');
      return;
    }
    setText(await file.text());
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api('/admin/participants/import', { method: 'POST', body: { text } });
      setResults(res.results);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (results) {
    const added = results.filter((r) => r.status === 'added').length;
    return (
      <div className="space-y-4">
        <p className="font-medium text-pine">
          {added} participant(s) ajouté(s), {results.length - added} ligne(s) en erreur.
        </p>
        <ul className="max-h-72 divide-y divide-pine/10 overflow-y-auto rounded-lg border border-pine/10 text-sm">
          {results.map((r) => (
            <li key={r.line} className="flex items-start justify-between gap-3 px-3 py-2">
              <span>
                <span className="text-ink/40">L{r.line}</span> {r.name || '—'}
              </span>
              {r.status === 'added' ? (
                <span className="badge bg-emerald-100 text-emerald-800">Ajouté</span>
              ) : (
                <span className="text-right text-santa">{r.message}</span>
              )}
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <button type="button" className={BTN.ghost} onClick={() => setResults(null)}>
            Importer d'autres lignes
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-ink/70">
        Une ligne par participant : <code className="rounded bg-pine/5 px-1">prénom ; nom ; e-mail</code> (séparateur « ; », « , » ou tabulation). Une ligne
        d'en-tête est ignorée automatiquement. Chaque personne reçoit un lien de confirmation.
      </p>
      <div>
        <label htmlFor="import-file" className="adm-label">
          Fichier CSV
        </label>
        <input id="import-file" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={onFile} className="block w-full text-sm" />
      </div>
      <div>
        <label htmlFor="import-text" className="adm-label">
          …ou colle la liste
        </label>
        <textarea
          id="import-text"
          rows={8}
          className="adm-input font-mono text-sm"
          placeholder={'Prénom;Nom;Email\nCamille;Durand;camille@exemple.fr'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {error && <p className="text-sm text-santa">{error}</p>}
      <div className="flex justify-end">
        <button type="submit" className={BTN.primary} disabled={busy || !text.trim()}>
          {busy ? 'Import en cours…' : 'Importer'}
        </button>
      </div>
    </form>
  );
}

function DrawConfirm({ count, onCancel, onDone }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setError('');
    try {
      const res = await api('/admin/draw', { method: 'POST', body: { confirm: typed } });
      onDone(res);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-ink/80">
        Le tirage va associer les <strong>{count} participants</strong> et envoyer immédiatement un e-mail individuel à chacun.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink/70">
        <li>Il est définitif : impossible de le refaire ou de le modifier.</li>
        <li>La liste des participants sera figée.</li>
        <li>Les résultats sont chiffrés : ni toi ni personne ne pourra les consulter ici.</li>
      </ul>
      <div>
        <label htmlFor="confirm-draw" className="adm-label">
          Saisis <strong>TIRAGE</strong> pour confirmer
        </label>
        <input id="confirm-draw" className="adm-input font-mono" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
      {error && <p className="text-sm text-santa">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={BTN.ghost} onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="button" className={BTN.danger} onClick={run} disabled={busy || typed !== 'TIRAGE'}>
          {busy ? 'Tirage en cours…' : '🎲 Lancer le tirage'}
        </button>
      </div>
    </div>
  );
}

function SettingsCard({ settings, drawDone, onSaved, notify }) {
  const [form, setForm] = useState({
    revealTime: settings.revealTime,
    registrationOpen: settings.registrationOpen,
    registrationCode: settings.registrationCode,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm({ revealTime: settings.revealTime, registrationOpen: settings.registrationOpen, registrationCode: settings.registrationCode });
  }, [settings.revealTime, settings.registrationOpen, settings.registrationCode]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/admin/settings', { method: 'PUT', body: drawDone ? { revealTime: form.revealTime } : form });
      notify('Paramètres enregistrés.');
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="adm-card space-y-4">
      <h2 className="font-display text-xl text-pine">Paramètres</h2>
      <div>
        <label htmlFor="reveal-time" className="adm-label">
          Heure d'ouverture de la révélation, le 25 décembre 2026
        </label>
        <input
          id="reveal-time"
          type="time"
          className="adm-input max-w-[10rem]"
          required
          value={form.revealTime}
          onChange={(e) => setForm((f) => ({ ...f, revealTime: e.target.value }))}
        />
        <p className="mt-1 text-xs text-ink/55">
          Fuseau : {settings.timezone}. Ouverture actuelle : {formatDateTime(settings.revealAt, settings.timezone)}.
        </p>
      </div>
      {!drawDone && (
        <>
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="h-5 w-5 accent-pine"
              checked={form.registrationOpen}
              onChange={(e) => setForm((f) => ({ ...f, registrationOpen: e.target.checked }))}
            />
            <span className="text-sm text-ink">Inscriptions publiques ouvertes</span>
          </label>
          <div>
            <label htmlFor="reg-code" className="adm-label">
              Code d'invitation (optionnel)
            </label>
            <input
              id="reg-code"
              className="adm-input"
              maxLength={64}
              autoComplete="off"
              placeholder="Vide = pas de code requis"
              value={form.registrationCode}
              onChange={(e) => setForm((f) => ({ ...f, registrationCode: e.target.value }))}
            />
            <p className="mt-1 text-xs text-ink/55">Si renseigné, il est demandé sur le formulaire d'inscription publique.</p>
          </div>
        </>
      )}
      <button type="submit" className={BTN.primary} disabled={busy}>
        {busy ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </form>
  );
}

export default function AdminDashboard({ email, onLoggedOut }) {
  const [overview, setOverview] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [modal, setModal] = useState(null); // { type, participant? }
  const [toast, setToast] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [filter, setFilter] = useState('');

  const notify = useCallback((text, type = 'ok') => setToast({ text, type }), []);
  const closeToast = useCallback(() => setToast(null), []);
  const closeModal = useCallback(() => setModal(null), []);

  const load = useCallback(async () => {
    try {
      const [o, p] = await Promise.all([api('/admin/overview'), api('/admin/participants')]);
      setOverview(o);
      setParticipants(p.participants);
      setLoadError('');
    } catch (err) {
      if (err.status === 401) onLoggedOut();
      else setLoadError(err.message);
    }
  }, [onLoggedOut]);

  useEffect(() => {
    load();
  }, [load]);

  // Rafraîchissement automatique pendant l'envoi des e-mails du tirage.
  const sending = overview && (overview.emails.pending > 0 || overview.emails.sending > 0);
  useEffect(() => {
    if (!sending) return undefined;
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [sending, load]);

  async function action(id, fn, okText) {
    setBusyId(id);
    try {
      const res = await fn();
      if (okText) notify(typeof okText === 'function' ? okText(res) : okText);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId(null);
      load();
    }
  }

  async function logout() {
    await api('/admin/logout', { method: 'POST' }).catch(() => {});
    onLoggedOut();
  }

  if (!overview) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-cream text-pine">
        {loadError ? <p className="text-santa">{loadError}</p> : <p>Chargement…</p>}
      </div>
    );
  }

  const drawDone = overview.draw.done;
  const shown = participants.filter((p) =>
    `${p.firstName} ${p.lastName} ${p.email}`.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  return (
    <div className="min-h-dvh bg-cream text-ink">
      <header className="sticky top-0 z-40 border-b-2 border-gold bg-pine text-cream">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="font-display text-lg text-gold-light">
            ✦ Secret Santa 2026 <span className="text-cream/70">· Organisation</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-cream/70 sm:inline">{email}</span>
            <button type="button" onClick={logout} className="rounded-full border border-gold/50 px-3 py-1 hover:bg-gold/15">
              Déconnexion
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {loadError && <p className="rounded-lg bg-red-50 p-3 text-santa">{loadError}</p>}

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Stat label="Participants" value={overview.participants.total} />
          <Stat label="Adresses confirmées" value={overview.participants.verified} tone="text-emerald-700" />
          <Stat label="En attente de confirmation" value={overview.participants.unverified} tone={overview.participants.unverified ? 'text-amber-600' : 'text-pine'} />
          {drawDone ? (
            <Stat label="E-mails du tirage" value={`${overview.emails.sent}/${overview.draw.participantCount}`} tone={overview.emails.failed ? 'text-santa' : 'text-emerald-700'} />
          ) : (
            <Stat label="Domaines invalides" value={overview.participants.mxInvalid} tone={overview.participants.mxInvalid ? 'text-santa' : 'text-pine'} />
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <section className="adm-card">
            <h2 className="font-display text-xl text-pine">Tirage au sort</h2>
            {drawDone ? (
              <div className="mt-3 space-y-3">
                <p className="text-ink/80">
                  ✅ Tirage effectué le <strong>{fmt(overview.draw.drawnAt)}</strong> pour <strong>{overview.draw.participantCount} participants</strong>.
                </p>
                <p className="rounded-xl bg-pine/5 p-4 text-sm text-ink/70">
                  🔒 Les attributions sont chiffrées avec le code personnel de chaque participant. Elles ne sont consultables nulle part dans cet
                  espace, et ne peuvent être ni modifiées ni refaites.
                </p>
                <div className="flex flex-wrap gap-2 text-sm">
                  {Object.entries(MAIL_STATUS).map(([k, v]) => (
                    <span key={k} className={`badge ${v.cls}`}>
                      {v.label} : {overview.emails[k]}
                    </span>
                  ))}
                </div>
                {overview.emails.failed > 0 && (
                  <button
                    type="button"
                    className={BTN.danger}
                    disabled={busyId === 'all'}
                    onClick={() => action('all', () => api('/admin/emails/retry-failed', { method: 'POST' }), (r) => `${r.queued} e-mail(s) remis en file d'envoi.`)}
                  >
                    Relancer tous les envois en échec
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                <p className="text-sm text-ink/70">
                  Le tirage s'exécute sur le serveur, en une seule fois. Chacun offre à une seule personne, reçoit d'une seule personne, et personne ne
                  tombe sur soi-même.
                </p>
                {overview.drawBlockers.length > 0 && (
                  <ul className="space-y-1 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                    {overview.drawBlockers.map((b) => (
                      <li key={b}>• {b}</li>
                    ))}
                  </ul>
                )}
                <button type="button" className={`${BTN.danger} px-6 py-3 text-base`} disabled={!overview.canDraw} onClick={() => setModal({ type: 'draw' })}>
                  🎲 Lancer le tirage
                </button>
              </div>
            )}
          </section>

          <SettingsCard settings={overview.settings} drawDone={drawDone} onSaved={load} notify={notify} />
        </div>

        <section className="adm-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl text-pine">Participants ({participants.length})</h2>
            <div className="flex flex-wrap gap-2">
              {!drawDone && (
                <>
                  <button type="button" className={BTN.primary} onClick={() => setModal({ type: 'add' })}>
                    + Ajouter
                  </button>
                  <button type="button" className={BTN.ghost} onClick={() => setModal({ type: 'import' })}>
                    Importer une liste
                  </button>
                  <button
                    type="button"
                    className={BTN.ghost}
                    disabled={busyId === 'verify'}
                    onClick={() =>
                      action(
                        'verify',
                        () => api('/admin/participants/verify', { method: 'POST' }),
                        ({ summary: s }) =>
                          `${s.checked} adresse(s) vérifiée(s) : ${s.mxInvalid} domaine(s) invalide(s), ${s.verificationSent} lien(s) de confirmation envoyé(s)${
                            s.verificationFailed ? `, ${s.verificationFailed} échec(s)` : ''
                          }${s.throttled ? `, ${s.throttled} déjà envoyé(s) il y a moins d'une minute` : ''}.`,
                      )
                    }
                  >
                    {busyId === 'verify' ? 'Vérification…' : 'Vérifier les adresses e-mail'}
                  </button>
                </>
              )}
            </div>
          </div>

          {participants.length > 5 && (
            <input
              type="search"
              className="adm-input mt-4 max-w-xs"
              placeholder="Rechercher…"
              aria-label="Rechercher un participant"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}

          {participants.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-pine/20 p-8 text-center text-ink/60">
              Aucun participant pour l'instant. Ajoute-les un par un, importe une liste, ou partage le lien d'inscription publique.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-pine/15 text-xs uppercase tracking-wider text-ink/50">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Nom</th>
                    <th className="py-2 pr-3 font-semibold">E-mail</th>
                    <th className="py-2 pr-3 font-semibold">Adresse</th>
                    {drawDone && <th className="py-2 pr-3 font-semibold">Envoi du tirage</th>}
                    <th className="py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pine/10">
                  {shown.map((p) => (
                    <tr key={p.id} className="align-middle">
                      <td className="py-3 pr-3">
                        <span className="font-medium text-ink">
                          {p.firstName} {p.lastName}
                        </span>
                        <span className="block text-xs text-ink/45">{p.source === 'self' ? 'Inscription publique' : 'Ajout manuel'}</span>
                      </td>
                      <td className="break-all py-3 pr-3 text-ink/80">{p.email}</td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {p.emailVerified ? (
                            <span className="badge bg-emerald-100 text-emerald-800">Confirmée</span>
                          ) : (
                            <span className="badge bg-amber-100 text-amber-800" title={p.verificationSentAt ? `Lien envoyé le ${fmt(p.verificationSentAt)}` : 'Aucun lien envoyé'}>
                              À confirmer
                            </span>
                          )}
                          {p.mxStatus === 'invalid' && <span className="badge bg-red-100 text-red-800">Domaine invalide</span>}
                        </div>
                      </td>
                      {drawDone && (
                        <td className="py-3 pr-3">
                          {p.mail ? (
                            <>
                              <span className={`badge ${MAIL_STATUS[p.mail.status].cls}`}>{MAIL_STATUS[p.mail.status].label}</span>
                              {p.mail.status === 'failed' && p.mail.lastError && <span className="mt-1 block text-xs text-santa">{p.mail.lastError}</span>}
                              {p.mail.status === 'sent' && <span className="mt-1 block text-xs text-ink/45">{fmt(p.mail.sentAt)}</span>}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                      <td className="py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-x-3 gap-y-1">
                          {!drawDone && (
                            <>
                              {!p.emailVerified && (
                                <button
                                  type="button"
                                  className="adm-link"
                                  disabled={busyId === p.id}
                                  onClick={() =>
                                    action(p.id, () => api(`/admin/participants/${p.id}/verification`, { method: 'POST' }), 'Lien de confirmation renvoyé.')
                                  }
                                >
                                  Renvoyer le lien
                                </button>
                              )}
                              <button type="button" className="adm-link" onClick={() => setModal({ type: 'edit', participant: p })}>
                                Modifier
                              </button>
                              <button type="button" className="adm-link text-santa" onClick={() => setModal({ type: 'delete', participant: p })}>
                                Supprimer
                              </button>
                            </>
                          )}
                          {drawDone && p.mail?.status === 'failed' && (
                            <button
                              type="button"
                              className="adm-link"
                              disabled={busyId === p.id}
                              onClick={() =>
                                action(
                                  p.id,
                                  () => api(`/admin/emails/${p.id}/retry`, { method: 'POST' }),
                                  (r) => (r.status === 'sent' ? 'E-mail renvoyé avec succès.' : 'Nouvel échec de l\'envoi.'),
                                )
                              }
                            >
                              {busyId === p.id ? 'Envoi…' : 'Relancer l\'envoi'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="pb-6 text-center text-xs text-ink/45">
          Cet espace donne accès aux noms, adresses et statuts d'envoi. Il ne contient, par conception, aucun moyen de consulter les résultats du tirage.
        </p>
      </main>

      {modal?.type === 'add' && (
        <Modal title="Ajouter un participant" onClose={closeModal}>
          <ParticipantForm onCancel={closeModal} onSaved={() => { closeModal(); load(); }} notify={notify} />
        </Modal>
      )}
      {modal?.type === 'edit' && (
        <Modal title="Modifier le participant" onClose={closeModal}>
          <ParticipantForm initial={modal.participant} onCancel={closeModal} onSaved={() => { closeModal(); load(); }} notify={notify} />
        </Modal>
      )}
      {modal?.type === 'import' && (
        <Modal title="Importer une liste" onClose={closeModal} wide>
          <ImportForm onDone={load} />
        </Modal>
      )}
      {modal?.type === 'delete' && (
        <Modal title="Supprimer ce participant ?" onClose={closeModal}>
          <p className="text-ink/80">
            {modal.participant.firstName} {modal.participant.lastName} ({modal.participant.email}) sera retiré(e) du Secret Santa.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={BTN.ghost} onClick={closeModal}>
              Annuler
            </button>
            <button
              type="button"
              className={BTN.danger}
              onClick={() => {
                const id = modal.participant.id;
                closeModal();
                action(id, () => api(`/admin/participants/${id}`, { method: 'DELETE' }), 'Participant supprimé.');
              }}
            >
              Supprimer
            </button>
          </div>
        </Modal>
      )}
      {modal?.type === 'draw' && (
        <Modal title="Lancer le tirage au sort" onClose={closeModal}>
          <DrawConfirm
            count={overview.participants.total}
            onCancel={closeModal}
            onDone={(res) => {
              closeModal();
              notify(`Tirage effectué pour ${res.participantCount} participants. Envoi des e-mails en cours…`);
              load();
            }}
          />
        </Modal>
      )}

      <Toast toast={toast} onClose={closeToast} />
    </div>
  );
}
