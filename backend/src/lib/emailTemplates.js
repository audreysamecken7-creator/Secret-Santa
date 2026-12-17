const C = { red: '#A51D2D', pine: '#164B35', gold: '#D6AD60', cream: '#FFF8ED', ink: '#1F2A24' };

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout({ preheader, body }) {
  return `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Secret Santa 2026</title></head>
<body style="margin:0;padding:0;background:${C.pine};">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.pine};padding:32px 12px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.cream};border-radius:18px;overflow:hidden;border:1px solid ${C.gold};">
      <tr><td style="background:${C.red};padding:22px 28px;text-align:center;border-bottom:3px solid ${C.gold};">
        <div style="font-family:Georgia,'Times New Roman',serif;font-size:13px;letter-spacing:4px;color:${C.gold};text-transform:uppercase;">✦ Secret Santa ✦</div>
        <div style="font-family:Georgia,'Times New Roman',serif;font-size:28px;color:${C.cream};margin-top:6px;">Noël 2026</div>
      </td></tr>
      <tr><td style="padding:32px 32px 28px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:${C.ink};">
        ${body}
      </td></tr>
      <tr><td style="padding:16px 28px;background:${C.pine};text-align:center;font-family:Helvetica,Arial,sans-serif;font-size:12px;color:${C.gold};">
        Message personnel et confidentiel, envoyé à toi seul(e).
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px auto;"><tr><td style="background:${C.red};border-radius:999px;">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 28px;font-family:Helvetica,Arial,sans-serif;font-size:15px;font-weight:bold;color:${C.cream};text-decoration:none;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

/** E-mail du tirage : contient UNIQUEMENT le destinataire de ce participant. */
export function drawEmail({ giverFirstName, receiverName, revealCode, revealUrl }) {
  const subject = '🎅 Ton Secret Santa 2026 est prêt !';
  const name = escapeHtml(receiverName);
  const html = layout({
    preheader: 'La magie de Noël commence…',
    body: `
<p style="margin:0 0 6px;font-family:Georgia,serif;font-size:26px;color:${C.red};">Ho Ho Ho ${escapeHtml(giverFirstName)} !</p>
<p style="margin:0 0 18px;">La magie de Noël commence !</p>
<p style="margin:0 0 10px;">Cette année, tu as été désigné(e) pour offrir un cadeau à :</p>
<div style="margin:18px 0;padding:22px;text-align:center;background:#fff;border:2px dashed ${C.gold};border-radius:14px;">
  <div style="font-size:34px;line-height:1;">🎁</div>
  <div style="font-family:Georgia,serif;font-size:30px;color:${C.pine};margin-top:8px;">${name}</div>
</div>
<p style="margin:0 0 10px;"><strong>Garde bien ce secret !</strong> Ne révèle ton identité à personne.</p>
<p style="margin:0 0 10px;">Rendez-vous le 25 décembre pour découvrir la suite de la magie de Noël.</p>
<p style="margin:0 0 22px;font-family:Georgia,serif;font-size:19px;color:${C.red};">Joyeux Secret Santa ! 🎄</p>
<div style="margin:0;padding:18px;background:${C.pine};border-radius:12px;color:${C.cream};">
  <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.gold};">Ton code de révélation</div>
  <div style="font-family:'Courier New',monospace;font-size:20px;letter-spacing:1px;margin:8px 0 6px;color:#fff;">${escapeHtml(revealCode)}</div>
  <div style="font-size:13px;line-height:1.5;">Il te servira le 25 décembre sur la page de révélation, avec ton adresse e-mail.
  <strong>Conserve précieusement cet e-mail :</strong> ce code est la seule clé capable de déchiffrer ton attribution.
  Personne, pas même l'organisatrice, ne peut le retrouver pour toi.</div>
</div>
${button(revealUrl, 'Ouvrir la page de révélation')}`,
  });
  const text = `Ho Ho Ho ${giverFirstName} !

La magie de Noël commence !

Cette année, tu as été désigné(e) pour offrir un cadeau à :

🎁 ${receiverName}

Garde bien ce secret ! Ne révèle ton identité à personne.

Rendez-vous le 25 décembre pour découvrir la suite de la magie de Noël.

Joyeux Secret Santa ! 🎄

---
Ton code de révélation : ${revealCode}
Il te servira le 25 décembre sur la page de révélation : ${revealUrl}
Conserve précieusement cet e-mail : ce code est la seule clé capable de déchiffrer ton attribution. Personne, pas même l'organisatrice, ne peut le retrouver pour toi.`;
  return { subject, html, text };
}

export function verificationEmail({ firstName, verifyUrl }) {
  const subject = '🎄 Confirme ta participation au Secret Santa 2026';
  const html = layout({
    preheader: 'Un clic pour confirmer ton adresse e-mail.',
    body: `
<p style="margin:0 0 14px;font-family:Georgia,serif;font-size:24px;color:${C.red};">Bonjour ${escapeHtml(firstName)} !</p>
<p style="margin:0 0 10px;">Tu as été inscrit(e) au <strong>Secret Santa 2026</strong>. Pour que le Père Noël puisse t'écrire le jour du tirage, confirme ton adresse e-mail :</p>
${button(verifyUrl, 'Je confirme ma participation')}
<p style="margin:0;font-size:13px;color:#555;">Ce lien est valable 72 heures. Si tu n'es pas à l'origine de cette inscription, ignore simplement ce message.</p>`,
  });
  const text = `Bonjour ${firstName} !

Tu as été inscrit(e) au Secret Santa 2026. Pour confirmer ton adresse e-mail, ouvre ce lien (valable 72 heures) :
${verifyUrl}

Si tu n'es pas à l'origine de cette inscription, ignore simplement ce message.`;
  return { subject, html, text };
}

export function emailChangedNotice({ firstName, newEmailMasked }) {
  const subject = 'Secret Santa 2026 : ton adresse e-mail a été modifiée';
  const html = layout({
    preheader: 'Ton adresse de participation a changé.',
    body: `
<p style="margin:0 0 14px;font-family:Georgia,serif;font-size:22px;color:${C.red};">Bonjour ${escapeHtml(firstName)},</p>
<p style="margin:0 0 10px;">L'adresse e-mail associée à ta participation au Secret Santa 2026 vient d'être remplacée par <strong>${escapeHtml(newEmailMasked)}</strong>.</p>
<p style="margin:0;">Si tu n'as pas demandé ce changement, préviens l'organisatrice et les autres participants : c'est à cette nouvelle adresse que ton attribution sera envoyée.</p>`,
  });
  const text = `Bonjour ${firstName},

L'adresse e-mail associée à ta participation au Secret Santa 2026 vient d'être remplacée par ${newEmailMasked}.
Si tu n'as pas demandé ce changement, préviens l'organisatrice et les autres participants : c'est à cette nouvelle adresse que ton attribution sera envoyée.`;
  return { subject, html, text };
}

export function maskEmail(email) {
  const [local, domain] = email.split('@');
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'•'.repeat(Math.max(1, local.length - visible.length))}@${domain}`;
}
