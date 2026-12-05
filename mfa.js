/* Double vérification de « Mes mots de passe » : après le mot de passe, une seconde preuve — Face ID / Touch ID (passkey de
 * l'appareil, WebAuthn) et / ou un lien reçu par mail (connexion par lien Firebase, gratuite, 5 mails par jour).
 *
 * Ce que c'est : une porte ajoutée par l'appli. Le contenu reste chiffré avec le mot de passe seul ; la seconde vérification protège
 * contre quelqu'un qui connaîtrait ce mot de passe et ouvrirait l'appli, pas contre une copie des données manipulée hors de l'appli.
 * Pour ne jamais rester dehors : un moyen n'est activé qu'après un essai réussi, et un code de secours est remis à l'activation.
 *
 * Réglages : persoCoffre().mfa = { mail, creds: [{ id, rp }], both, grace (heures), rec: { salt, hash } } — synchronisé et exporté.
 * Propres à l'appareil (localStorage) : dernière vérification réussie (pour « redemander après … ») et lien de mail en attente. */
'use strict';

const Mfa = (() => {
  const TRUST = 'applimemo2.mfa.trust', PENDING = 'applimemo2.mfa.pending', MAILOK = 'applimemo2.mfa.mailok';
  const FRESH = 5 * 60000;   // un lien de mail ouvert dans un autre onglet compte pendant 5 minutes
  let passed = false;        // vérification faite pour l'ouverture en cours
  let onMail = null;         // écran qui attend qu'un lien soit ouvert ailleurs
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignoré */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignoré */ } },
  };
  const cfg = () => { const c = persoCoffre(); return (c && c.mfa) || null; };
  const reset = () => { passed = false; onMail = null; };
  /** La seconde vérification est-elle satisfaite (ou inutile) ? */
  function ok() {
    const m = cfg();
    if (!m || passed) return true;
    const age = Date.now() - +ls.get(TRUST);
    return m.grace > 0 && age >= 0 && age < m.grace * 36e5;
  }
  function markPassed() { passed = true; ls.set(TRUST, String(Date.now())); }
  const mailFresh = () => { const age = Date.now() - +ls.get(MAILOK); return age >= 0 && age < FRESH; };

  /* ---------- Octets ---------- */
  const b64 = buf => toB64(buf), raw = s => new Uint8Array(fromB64(s));
  const random = n => crypto.getRandomValues(new Uint8Array(n));

  /* ---------- Face ID / Touch ID ---------- */
  const bioAvailable = async () => {
    try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
    catch (e) { return false; }
  };
  const credsHere = m => ((m && m.creds) || []).filter(c => c.rp === location.hostname);   // une passkey n'est valable que sur son adresse
  /** À appeler dans un clic → { id, rp }. */
  async function bioRegister() {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: random(32), rp: { name: 'AppliMémo' }, user: { id: random(16), name: 'Mes mots de passe', displayName: 'Mes mots de passe' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, timeout: 60000, attestation: 'none' } });
    return { id: b64(cred.rawId), rp: location.hostname };
  }
  /** Demande le visage / le doigt (ou le code de l'appareil) ; lève une erreur sinon. */
  async function bioCheck(creds) {
    const challenge = random(32);
    const a = await navigator.credentials.get({ publicKey: { challenge, userVerification: 'required', timeout: 60000,
      allowCredentials: creds.map(c => ({ type: 'public-key', id: raw(c.id) })) } });
    const flags = new Uint8Array(a.response.authenticatorData)[32];
    const sent = JSON.parse(new TextDecoder().decode(a.response.clientDataJSON)).challenge.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    if (!(flags & 4) || sent !== b64(challenge).replace(/=+$/, '')) throw new Error('non vérifié');
  }
  const bioError = e => (e && e.name === 'NotAllowedError' ? 'Vérification annulée ou refusée.' : e && e.name === 'SecurityError' ? 'Impossible sur cette adresse (il faut HTTPS ou localhost).' : 'Face ID / Touch ID indisponible sur cet appareil.');

  /* ---------- Lien par mail ---------- */
  const masked = e => String(e || '').replace(/^(.{2}).*(@.*)$/, '$1•••$2');
  const pageUrl = () => location.origin + location.pathname;
  async function mailSend(email) {
    await Sync.mail.send(email, pageUrl());
    ls.del(MAILOK); ls.set(PENDING, JSON.stringify({ email, at: Date.now() }));
  }
  async function mailVerify(email, link) { await Sync.mail.check(email, String(link).trim()); ls.del(PENDING); }
  /** Zone « coller le lien reçu » ; done() quand l'adresse est prouvée (ici, ou le lien ouvert dans un autre onglet). */
  function linkZone(zone, email, done) {
    zone.innerHTML = `<p class="meta">Mail envoyé à <b>${esc(masked(email))}</b>. Colle ici le lien qu’il contient (sur iPhone : appui long sur le lien → Copier).</p>
      <div class="row"><input type="text" class="grow" data-link placeholder="https://…" autocomplete="off" autocapitalize="off"><button type="button" class="btn-gold" data-check>Valider</button></div>`;
    let over = false;
    const finish = () => { if (over || !zone.isConnected) return; over = true; onMail = null; ls.del(MAILOK); done(); };
    onMail = finish;
    $('[data-check]', zone).onclick = async () => {
      const link = $('[data-link]', zone).value;
      if (!link.trim()) return toast('Colle d’abord le lien reçu.');
      try { await mailVerify(email, link); } catch (e) { return toast(Sync.mail.message(e)); }
      finish();
    };
  }
  window.addEventListener('storage', e => { if (e.key === MAILOK && e.newValue && onMail) onMail(); });
  /** Au démarrage : l'appli a-t-elle été ouverte par le lien d'un mail ? */
  async function onLoad() {
    const q = new URLSearchParams(location.search);
    if (!q.get('oobCode') || q.get('mode') !== 'signIn') return;
    const link = location.href;
    history.replaceState(null, '', location.pathname + '#/menu'); render();
    let p = null; try { p = JSON.parse(ls.get(PENDING)); } catch (e) { /* ignoré */ }
    if (!p || !p.email) return toast('Lien reçu : copie-le et colle-le dans l’appli qui l’a demandé.');
    try { await mailVerify(p.email, link); ls.set(MAILOK, String(Date.now())); toast('Adresse vérifiée ✓ Reviens à « Mes mots de passe ».'); }
    catch (e) { toast(Sync.mail.message(e)); }
  }

  /* ---------- Code de secours ---------- */
  const SET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const cleanCode = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const digest = async (salt, code) => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + cleanCode(code))));
  async function newRecovery() {
    const code = [...random(16)].map(v => SET[v & 31]).join('').replace(/(.{4})(?=.)/g, '$1-'), salt = b64(random(12));
    return { code, rec: { salt, hash: await digest(salt, code) } };
  }
  const checkRecovery = async (code, rec) => !!rec && (await digest(rec.salt, code)) === rec.hash;
  /** Montre le code ; save() seulement une fois qu'il est noté. */
  function recoverySheet(code, save_) {
    openSheet(`<h3>🆘 Ton code de secours</h3><p class="meta">Il ouvre « Mes mots de passe » (avec le mot de passe) si Face ID / Touch ID ou le mail ne sont pas disponibles. <b>Note-le hors de ce téléphone</b> : il ne sera plus affiché.</p>
      <p class="mfa-code">${esc(code)}</p><button type="button" class="aj-wide" data-copy>📋 Copier</button>
      <label class="row" style="gap:8px;margin-bottom:10px"><input type="checkbox" data-ok style="width:auto;flex:none"><span>Je l’ai noté</span></label>
      <div class="row"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-save>Activer</button></div>`, c => {
      $('[data-copy]', c).onclick = () => copyText(code, 'Code copié');
      $('[data-no]', c).onclick = closeSheet;
      $('[data-save]', c).onclick = () => { if (!$('[data-ok]', c).checked) return toast('Note le code, puis coche la case.'); closeSheet(); save_(); };
    });
  }

  /* ---------- L'écran de la seconde vérification ---------- */
  function gate(box, then) {
    const m = cfg(); if (!m) return then();
    const creds = credsHere(m), have = { bio: creds.length > 0, mail: !!m.mail };
    const needBoth = m.both && have.bio && have.mail, got = new Set();
    box.innerHTML = `<div class="card mfa"><h3 style="margin-top:0">🛡️ Double vérification</h3>
      <p class="meta">${needBoth ? 'Les deux sont demandées.' : have.bio && have.mail ? 'Choisis l’une des deux.' : 'Seconde étape pour ouvrir « Mes mots de passe ».'}</p>
      ${have.bio ? '<button type="button" class="btn-gold aj-wide" data-bio>👤 Face ID / Touch ID</button>' : m.creds.length ? '<p class="meta">Face ID / Touch ID n’a pas été activé sur cette adresse : utilise le mail ou le code de secours, puis active-le ici.</p>' : ''}
      ${have.mail ? '<button type="button" class="aj-wide" data-mail>✉️ Recevoir un lien par mail</button><div data-zone></div>' : ''}
      <p class="meta" data-state hidden></p>
      <button type="button" class="more-row" data-rec>🆘 Utiliser mon code de secours</button>
      <form class="row" data-recform hidden><input type="text" class="grow" name="code" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters"><button type="submit">Valider</button></form></div>`;
    const pass = () => { onMail = null; markPassed(); then(); };
    const step = k => {
      got.add(k);
      if (!needBoth || got.size === 2) return pass();
      const s = $('[data-state]', box); s.hidden = false; s.textContent = `${got.has('bio') ? '✓' : '○'} Face ID / Touch ID · ${got.has('mail') ? '✓' : '○'} mail`;
    };
    const bio = $('[data-bio]', box);
    if (bio) bio.onclick = async () => { try { await bioCheck(creds); } catch (e) { return toast(bioError(e)); } step('bio'); };
    const mail = $('[data-mail]', box);
    if (mail) {
      const zone = $('[data-zone]', box);
      mail.onclick = async () => {
        if (mailFresh()) { ls.del(MAILOK); return step('mail'); }
        mail.disabled = true;
        try { await mailSend(m.mail); linkZone(zone, m.mail, () => step('mail')); }
        catch (e) { toast(Sync.mail.message(e)); }
        mail.disabled = false;
      };
      if (mailFresh()) { ls.del(MAILOK); setTimeout(() => { if (mail.isConnected) step('mail'); }, 0); }
    }
    $('[data-rec]', box).onclick = () => { const f = $('[data-recform]', box); f.hidden = !f.hidden; if (!f.hidden) f.elements.code.focus(); };
    $('[data-recform]', box).onsubmit = async e => { e.preventDefault(); if (await checkRecovery(e.target.elements.code.value, m.rec)) pass(); else toast('Code de secours incorrect.'); };
  }

  /* ---------- Réglages ---------- */
  function write(next) {
    const c = persoCoffre(); if (!c) return;
    if (next && (next.mail || next.creds.length)) c.mfa = next; else delete c.mfa;
    touch(c); save(); persistKeys();
  }
  /** Ajoute un moyen ; au tout premier, un code de secours est remis d'abord. */
  async function enable(change, message) {
    const m = cfg();
    const base = m ? { ...m, creds: [...m.creds] } : { mail: '', creds: [], both: false, grace: 0 };
    const next = change(base);
    const done = () => { write(next); markPassed(); render(); sheet(); toast(message); };
    if (m) return done();
    const { code, rec } = await newRecovery();
    next.rec = rec;
    recoverySheet(code, done);
  }
  async function sheet() {
    const m = cfg(), can = await bioAvailable(), here = credsHere(m).length > 0;
    const account = (m && m.mail) || Sync.mail.account() || prefs.gmail || '';
    openSheet(`<h3>🛡️ Double vérification</h3>
      <p class="memo">En plus du mot de passe, une seconde preuve pour ouvrir « Mes mots de passe » : Face ID / Touch ID et / ou un lien par mail. C’est une vérification faite par l’appli ; le contenu reste chiffré avec ton mot de passe.</p>
      <p class="meta">${m ? '✅ Activée.' : '⚠️ Pas encore activée.'}</p>
      <div class="h2">👤 Face ID / Touch ID</div>
      ${here ? '<p class="meta">Activé sur cette adresse.</p><button type="button" class="aj-wide" data-biooff>Retirer Face ID / Touch ID</button>' : ''}
      ${can ? `<button type="button" class="aj-wide ${here ? '' : 'btn-gold'}" data-bioon>${here ? 'Ajouter cet appareil' : 'Activer sur cet appareil'}</button>` : '<p class="meta">Non disponible sur cet appareil (ou dans ce navigateur).</p>'}
      <div class="h2">✉️ Lien par mail</div>
      ${m && m.mail ? `<p class="meta">Activé : <b>${esc(masked(m.mail))}</b></p><button type="button" class="aj-wide" data-mailoff>Retirer le mail</button>`
    : Sync.mail.available() ? `<div class="row" style="margin-bottom:8px"><input type="email" class="grow" data-email value="${esc(account)}" placeholder="ton adresse mail" autocomplete="email" autocapitalize="off"><button type="button" data-mailon>Essayer</button></div><div data-zone></div>
        <p class="meta">Gratuit, 5 mails par jour au plus ; il faut internet.</p>` : '<p class="meta">Indisponible : la connexion Firebase n’est pas configurée.</p>'}
      ${m && m.mail && m.creds.length ? `<div class="h2">Quand les deux sont activés</div><select data-both><option value="0">L’une des deux suffit (au choix)</option><option value="1">Les deux sont demandées</option></select>` : ''}
      ${m ? `<div class="h2">La redemander</div><select data-grace><option value="0">À chaque ouverture</option><option value="24">Une fois par 24 h sur cet appareil</option><option value="168">Une fois par semaine sur cet appareil</option></select>
        <div class="btn-list" style="margin-top:10px"><button type="button" data-newrec>🆘 Nouveau code de secours</button><button type="button" data-off>Désactiver la double vérification</button></div>` : ''}
      <button type="button" data-close style="width:100%;margin-top:10px">Fermer</button>`, c => {
      $('[data-close]', c).onclick = closeSheet;
      const on = $('[data-bioon]', c);
      if (on) on.onclick = async () => {
        let cred; try { cred = await bioRegister(); await bioCheck([cred]); } catch (e) { return toast(bioError(e)); }
        enable(x => ({ ...x, creds: [...x.creds, cred].slice(-20) }), 'Face ID / Touch ID activé ✓');
      };
      const mailOn = $('[data-mailon]', c);
      if (mailOn) mailOn.onclick = async () => {
        const email = $('[data-email]', c).value.trim();
        if (!Core.validEmail(email)) return toast('Adresse mail invalide.');
        mailOn.disabled = true;
        try {
          await mailSend(email);   // activé seulement si le lien reçu fonctionne
          linkZone($('[data-zone]', c), email, () => enable(x => ({ ...x, mail: email, grace: x.grace || 24 }), 'Vérification par mail activée ✓'));
        } catch (e) { toast(Sync.mail.message(e)); }
        mailOn.disabled = false;
      };
      const off = (sel, change, msg) => { const b = $(sel, c); if (b) b.onclick = () => confirmSheet(msg, 'Retirer', () => { write(change(cfg())); render(); sheet(); }); };
      off('[data-biooff]', x => ({ ...x, creds: x.creds.filter(k => k.rp !== location.hostname), both: false }), 'Retirer Face ID / Touch ID de la double vérification ?');
      off('[data-mailoff]', x => ({ ...x, mail: '', both: false }), 'Retirer la vérification par mail ?');
      off('[data-off]', () => null, 'Désactiver la double vérification ? Seul le mot de passe sera demandé.');
      const both = $('[data-both]', c); if (both) { both.value = m.both ? '1' : '0'; both.onchange = () => { write({ ...cfg(), both: both.value === '1' }); toast('Enregistré ✓'); }; }
      const grace = $('[data-grace]', c); if (grace) { grace.value = String(m.grace); grace.onchange = () => { write({ ...cfg(), grace: +grace.value }); toast('Enregistré ✓'); }; }
      const nr = $('[data-newrec]', c);
      if (nr) nr.onclick = async () => { const { code, rec } = await newRecovery(); recoverySheet(code, () => { write({ ...cfg(), rec }); toast('Nouveau code activé ✓ (l’ancien ne marche plus)'); }); };
    });
  }

  return { ok, reset, gate, sheet, onLoad, enabled: () => !!cfg() };
})();
