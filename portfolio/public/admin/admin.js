'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v; // icônes statiques uniquement
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  const I = {
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    up: '<path d="M18 15l-6-6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>',
    check: '<path d="M20 6L9 17l-5-5"/>', ext: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>',
  };
  const svg = (n) => h('span', { style: 'display:contents', html: `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>` });
  const iconBtn = (name, title, onclick, cls = '') => h('button', { type: 'button', class: 'icon-btn ' + cls, title, 'aria-label': title, onclick }, svg(name));
  const fmtDateTime = (iso) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
  const fmtMonth = (d) => {
    if (!d) return '—';
    const [y, m] = d.split('-');
    return m ? new Date(+y, +m - 1).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }) : y;
  };

  /* ---------- API ---------- */
  let CSRF = '';
  let D = null; // données
  async function api(method, url, body) {
    const opts = { method, headers: {}, credentials: 'same-origin' };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    if (method !== 'GET') opts.headers['X-CSRF-Token'] = CSRF;
    const r = await fetch(url, opts);
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !url.endsWith('/login') && !url.endsWith('/password')) { showLogin(); throw new Error('Session expirée, reconnectez-vous.'); }
    if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
    return j;
  }

  /* ---------- UI utilitaires ---------- */
  function toast(msg, type = 'ok') {
    const t = h('div', { class: `toast toast--${type}` }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.remove(), type === 'err' ? 6000 : 3200);
  }
  function confirmBox(text, title = 'Confirmer la suppression', okLabel = 'Supprimer') {
    const dlg = $('#confirm-dialog');
    $('#confirm-title').textContent = title;
    $('#confirm-text').textContent = text;
    $('#confirm-ok').textContent = okLabel;
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise((res) => dlg.addEventListener('close', () => res(dlg.returnValue === 'ok'), { once: true }));
  }
  async function withBusy(btn, fn) {
    btn.disabled = true;
    try { return await fn(); } catch (e) { toast(e.message, 'err'); } finally { btn.disabled = false; }
  }
  const field = (label, input, cls = '', hint) => h('label', { class: 'field ' + cls }, label, hint && h('span', { class: 'hint' }, ' ' + hint), input);

  /** Lit un fichier image, le redimensionne et le convertit en data URL. */
  async function imageToDataUrl(file, max = 1600) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Format accepté : PNG, JPEG ou WebP.');
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let url = c.toDataURL('image/webp', 0.86);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', 0.88);
    return url;
  }
  const fileToDataUrl = (file) => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file);
  });

  /** Composant d'envoi de fichier. */
  function uploader(root, { value = '', kind = 'image', onChange = () => {}, square = false } = {}) {
    root.classList.add('upload'); if (square) root.classList.add('upload--square');
    if (!root.querySelector('.upload__preview')) {
      root.append(
        h('div', { class: 'upload__preview' }),
        h('div', { class: 'upload__actions' },
          h('label', { class: 'btn btn--ghost btn--sm' }, kind === 'pdf' ? 'Choisir un PDF' : 'Choisir une image',
            h('input', { type: 'file', accept: kind === 'pdf' ? 'application/pdf' : 'image/png,image/jpeg,image/webp', hidden: true })),
          h('button', { type: 'button', class: 'btn btn--text btn--sm', 'data-clear': '' }, 'Retirer'),
          h('span', { class: 'hint' }, kind === 'pdf' ? 'PDF · 6 Mo max' : 'PNG, JPEG ou WebP · redimensionnée automatiquement')));
    }
    const prev = root.querySelector('.upload__preview');
    const input = root.querySelector('input[type=file]');
    let current = value;
    const paint = () => {
      prev.textContent = '';
      if (!current) prev.append('Aucun');
      else if (kind === 'pdf') prev.append(h('a', { href: current, target: '_blank', class: 'mono' }, 'PDF ↗'));
      else prev.append(h('img', { src: current, alt: '' }));
    };
    const set = (v) => { current = v; paint(); onChange(v); };
    input.onchange = async () => {
      const f = input.files[0]; input.value = '';
      if (!f) return;
      prev.textContent = 'Envoi…';
      try {
        const dataUrl = kind === 'pdf' ? await fileToDataUrl(f) : await imageToDataUrl(f);
        const { url } = await api('POST', '/api/admin/upload', { dataUrl });
        set(url); toast('Fichier envoyé.');
      } catch (e) { paint(); toast(e.message, 'err'); }
    };
    root.querySelector('[data-clear]').onclick = () => set('');
    paint();
    return { get: () => current, set: (v) => { current = v; paint(); } };
  }

  /** Éditeur générique de liste (certifications, parcours, compétences). */
  function listEditor(schema, items, blank, label) {
    const wrap = h('div', { class: 'rows' });
    const render = () => {
      wrap.textContent = '';
      if (!items.length) wrap.append(h('div', { class: 'empty-state' }, h('p', {}, 'Aucun élément pour le moment.')));
      items.forEach((item, i) => {
        const grid = h('div', { class: 'row__grid' });
        for (const f of schema) {
          let input;
          const val = item[f.key] ?? '';
          if (f.type === 'select') input = h('select', {}, f.options.map((o) => h('option', { value: o, selected: o === val }, o)));
          else if (f.type === 'textarea') input = h('textarea', { rows: f.rows || 3, placeholder: f.placeholder || '' });
          else input = h('input', { type: f.type || 'text', placeholder: f.placeholder || '' });
          input.value = val;
          input.addEventListener('input', () => { item[f.key] = input.value; });
          input.addEventListener('change', () => { item[f.key] = input.value; });
          grid.append(h('label', { class: f.cls || 's2' }, f.label, input));
        }
        wrap.append(h('div', { class: 'row' },
          h('div', { class: 'row__tools' },
            h('span', { class: 'idx' }, `#${String(i + 1).padStart(2, '0')}`),
            i > 0 && iconBtn('up', 'Monter', () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; render(); }),
            i < items.length - 1 && iconBtn('down', 'Descendre', () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; render(); }),
            iconBtn('trash', 'Supprimer', () => { items.splice(i, 1); render(); }, 'icon-btn--danger')),
          grid));
      });
    };
    render();
    const add = h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => { items.push(blank()); render(); wrap.lastElementChild?.querySelector('input,textarea')?.focus(); } }, svg('plus'), label);
    return { el: h('div', {}, wrap, h('div', { style: 'margin-top:14px' }, add)), items };
  }

  function saveBar(onSave) {
    const btn = h('button', { class: 'btn btn--primary', type: 'button' }, svg('check'), 'Enregistrer les modifications');
    btn.onclick = () => withBusy(btn, onSave);
    return h('div', { class: 'save-bar' }, btn);
  }

  /* ---------- Vues ---------- */
  const TITLES = { dashboard: 'Tableau de bord', projects: 'Projets', profile: 'Profil', skills: 'Compétences', certifications: 'Certifications', experience: 'Parcours', messages: 'Messages', settings: 'Paramètres' };
  const view = () => $('#view');
  const actions = () => $('#view-actions');

  function updateUnread() {
    const n = D.messages.filter((m) => !m.read).length;
    const pill = $('#unread-pill'); pill.hidden = !n; pill.textContent = n;
  }

  const VIEWS = {
    dashboard() {
      const published = D.projects.filter((p) => p.published).length;
      const unread = D.messages.filter((m) => !m.read).length;
      const kpi = (label, val, accent) => h('div', { class: 'kpi' }, h('span', {}, label), h('strong', { class: accent ? 'accent' : '' }, val));
      view().append(
        h('div', { class: 'kpis' },
          kpi('Projets publiés', published, true), kpi('Brouillons', D.projects.length - published),
          kpi('Messages non lus', unread, unread > 0), kpi('Certifications', D.certifications.length)),
        h('div', { class: 'card' },
          h('div', { class: 'card__head' }, h('h2', {}, 'Derniers projets'), h('a', { class: 'btn btn--ghost btn--sm', href: '#projects' }, 'Tout voir')),
          D.projects.length ? projectTable(D.projects.slice(0, 5), true) : h('p', { class: 'muted' }, 'Aucun projet.')),
        h('div', { class: 'card' },
          h('div', { class: 'card__head' }, h('h2', {}, 'Derniers messages'), h('a', { class: 'btn btn--ghost btn--sm', href: '#messages' }, 'Boîte de réception')),
          D.messages.length ? D.messages.slice(0, 3).map(messageCard) : h('p', { class: 'muted' }, 'Aucun message reçu pour le moment.')));
      actions().append(h('button', { class: 'btn btn--primary', onclick: () => openProject() }, svg('plus'), 'Nouveau projet'));
    },

    projects() {
      actions().append(h('button', { class: 'btn btn--primary', onclick: () => openProject() }, svg('plus'), 'Nouveau projet'));
      if (!D.projects.length) {
        view().append(h('div', { class: 'card empty-state' }, h('h3', {}, 'Aucun projet'), h('p', {}, 'Ajoutez votre premier projet pour le présenter sur votre portfolio.'),
          h('button', { class: 'btn btn--primary', onclick: () => openProject() }, svg('plus'), 'Ajouter un projet')));
        return;
      }
      const search = h('input', { type: 'search', placeholder: 'Rechercher un projet, une technologie…' });
      const cat = h('select', {}, h('option', { value: '' }, 'Toutes les catégories'), D.categories.map((c) => h('option', { value: c }, c)));
      const st = h('select', {}, h('option', { value: '' }, 'Tous les statuts'), h('option', { value: 'on' }, 'Publiés'), h('option', { value: 'off' }, 'Brouillons'));
      const holder = h('div');
      const refresh = () => {
        const q = search.value.toLowerCase().trim();
        const list = D.projects.filter((p) =>
          (!cat.value || p.category === cat.value) &&
          (!st.value || (st.value === 'on') === p.published) &&
          (!q || [p.title, p.summary, ...p.tags].join(' ').toLowerCase().includes(q)));
        holder.textContent = '';
        holder.append(list.length ? projectTable(list) : h('p', { class: 'muted', style: 'padding:20px' }, 'Aucun résultat.'));
      };
      [search, cat, st].forEach((el) => el.addEventListener('input', refresh));
      view().append(h('div', { class: 'toolbar' }, search, cat, st), h('div', { class: 'card', style: 'padding:14px 10px' }, holder));
      refresh();
    },

    profile() {
      const p = structuredClone(D.profile); p.links ||= {};
      const inp = (key, attrs = {}) => { const el = h('input', { value: p[key] ?? '', ...attrs }); el.oninput = () => { p[key] = el.value; }; return el; };
      const ta = (key, rows) => { const el = h('textarea', { rows }); el.value = p[key] || ''; el.oninput = () => { p[key] = el.value; }; return el; };
      const link = (key) => { const el = h('input', { type: 'url', value: p.links[key] || '', placeholder: 'https://…' }); el.oninput = () => { p.links[key] = el.value; }; return el; };
      const avatarBox = h('div'); const cvBox = h('div');
      view().append(
        h('div', { class: 'card' }, h('div', { class: 'card__head' }, h('h2', {}, 'Identité')),
          h('div', { class: 'form-grid' },
            field('Nom complet', inp('name')), field('Titre professionnel', inp('title', { placeholder: 'Ingénieur Cybersécurité & Réseaux' })),
            field('Accroche', ta('tagline', 2), 'full', '(affichée sous votre nom)'),
            field('Biographie', ta('bio', 7), 'full', '(une ligne vide = nouveau paragraphe)'),
            field('Localisation', inp('location')), field('Langues', inp('languages')),
            field('Années d\'expérience', inp('yearsExperience', { type: 'number', min: 0, max: 60 })),
            field('Disponibilité', inp('availability', { placeholder: 'Disponible pour de nouvelles missions' }), '', '(vide = masqué)'),
            h('div', { class: 'field' }, 'Photo de profil', avatarBox), h('div', { class: 'field' }, 'CV (PDF)', cvBox))),
        h('div', { class: 'card' }, h('div', { class: 'card__head' }, h('h2', {}, 'Contact')),
          h('div', { class: 'form-grid' }, field('E-mail', inp('email', { type: 'email' })), field('Téléphone', inp('phone', { type: 'tel' })))),
        h('div', { class: 'card' }, h('div', { class: 'card__head' }, h('h2', {}, 'Liens & plateformes')),
          h('div', { class: 'form-grid' },
            field('GitHub', link('github')), field('LinkedIn', link('linkedin')), field('X / Twitter', link('twitter')), field('Site web / blog', link('website')),
            field('TryHackMe', link('tryhackme')), field('Hack The Box', link('hackthebox')), field('Root-Me', link('rootme')))),
        saveBar(async () => {
          p.yearsExperience = Number(p.yearsExperience) || 0;
          D.profile = await api('PUT', '/api/admin/profile', p);
          toast('Profil enregistré.');
        }));
      uploader(avatarBox, { value: p.avatar, square: true, onChange: (v) => { p.avatar = v; } });
      uploader(cvBox, { value: p.cv, kind: 'pdf', onChange: (v) => { p.cv = v; } });
    },

    skills() {
      const items = D.skills.map((g) => ({ name: g.name, itemsText: g.items.map((i) => `${i.name} | ${i.level}`).join('\n') }));
      const ed = listEditor([
        { key: 'name', label: 'Domaine', cls: 's6', placeholder: 'Ex. Cybersécurité' },
        { key: 'itemsText', label: 'Compétences — une par ligne, au format « Nom | niveau (0-100) »', type: 'textarea', rows: 5, cls: 's6', placeholder: 'Tests d\'intrusion | 85\nSIEM / SOC | 80' },
      ], items, () => ({ name: '', itemsText: '' }), 'Ajouter un domaine');
      view().append(h('div', { class: 'card' }, h('div', { class: 'card__head' }, h('h2', {}, 'Domaines de compétences'), h('span', { class: 'hint' }, 'Le niveau s\'affiche sous forme de barre de progression.')), ed.el),
        saveBar(async () => {
          const payload = ed.items.map((g) => ({
            name: g.name,
            items: String(g.itemsText || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
              const [name, lvl] = l.split('|').map((s) => s.trim());
              return { name, level: lvl === undefined ? 70 : Number(lvl) };
            }),
          }));
          D.skills = await api('PUT', '/api/admin/skills', payload);
          toast('Compétences enregistrées.');
        }));
    },

    certifications() {
      const ed = listEditor([
        { key: 'name', label: 'Certification', cls: 's3', placeholder: 'OSCP' },
        { key: 'issuer', label: 'Organisme', cls: 's3', placeholder: 'OffSec' },
        { key: 'date', label: 'Année / date', cls: 's2', placeholder: '2025' },
        { key: 'status', label: 'Statut', type: 'select', options: D.certStatus, cls: 's2' },
        { key: 'credentialId', label: 'N° de certificat', cls: 's2' },
        { key: 'url', label: 'Lien de vérification', type: 'url', cls: 's6', placeholder: 'https://…' },
      ], structuredClone(D.certifications), () => ({ name: '', issuer: '', date: '', status: 'Obtenue', credentialId: '', url: '' }), 'Ajouter une certification');
      view().append(h('div', { class: 'card' }, ed.el), saveBar(async () => {
        D.certifications = await api('PUT', '/api/admin/certifications', ed.items);
        toast('Certifications enregistrées.');
      }));
    },

    experience() {
      const ed = listEditor([
        { key: 'role', label: 'Poste / diplôme', cls: 's3' },
        { key: 'org', label: 'Entreprise / école', cls: 's3' },
        { key: 'type', label: 'Type', type: 'select', options: D.expTypes, cls: 's2' },
        { key: 'start', label: 'Début', cls: 's2', placeholder: '2023' },
        { key: 'end', label: 'Fin', cls: 's2', placeholder: 'Aujourd\'hui' },
        { key: 'location', label: 'Lieu', cls: 's6' },
        { key: 'description', label: 'Missions / réalisations — une par ligne', type: 'textarea', rows: 4, cls: 's6' },
      ], structuredClone(D.experience), () => ({ role: '', org: '', type: 'Expérience', start: '', end: '', location: '', description: '' }), 'Ajouter une étape');
      view().append(h('div', { class: 'card' }, h('div', { class: 'card__head' }, h('h2', {}, 'Expériences & formations'), h('span', { class: 'hint' }, 'Affichées dans l\'ordre ci-dessous (la plus récente en premier).')), ed.el),
        saveBar(async () => {
          D.experience = await api('PUT', '/api/admin/experience', ed.items);
          toast('Parcours enregistré.');
        }));
    },

    messages() {
      if (!D.messages.length) {
        view().append(h('div', { class: 'card empty-state' }, h('h3', {}, 'Boîte de réception vide'), h('p', {}, 'Les messages envoyés depuis le formulaire de contact apparaîtront ici.')));
        return;
      }
      const unread = D.messages.filter((m) => !m.read);
      if (unread.length) actions().append(h('button', { class: 'btn btn--ghost', onclick: async (e) => withBusy(e.currentTarget, async () => {
        for (const m of unread) Object.assign(m, await api('PATCH', `/api/admin/messages/${m.id}`, { read: true }));
        updateUnread(); render();
      }) }, svg('check'), 'Tout marquer comme lu'));
      view().append(...D.messages.map(messageCard));
    },

    settings() {
      const cur = h('input', { type: 'password', autocomplete: 'current-password' });
      const nxt = h('input', { type: 'password', autocomplete: 'new-password', minlength: 12 });
      const cfm = h('input', { type: 'password', autocomplete: 'new-password' });
      const pwBtn = h('button', { class: 'btn btn--primary', type: 'submit' }, 'Mettre à jour le mot de passe');
      const pwForm = h('form', { class: 'form-grid', onsubmit: (e) => {
        e.preventDefault();
        withBusy(pwBtn, async () => {
          if (nxt.value !== cfm.value) throw new Error('Les deux mots de passe ne correspondent pas.');
          await api('POST', '/api/admin/password', { current: cur.value, next: nxt.value });
          pwForm.reset(); toast('Mot de passe modifié. Les autres sessions ont été déconnectées.');
        });
      } }, field('Mot de passe actuel', cur, 'full'), field('Nouveau mot de passe', nxt, '', '(12 caractères min.)'), field('Confirmation', cfm), h('div', {}, pwBtn));

      const importInput = h('input', { type: 'file', accept: 'application/json', hidden: true });
      importInput.onchange = async () => {
        const f = importInput.files[0]; importInput.value = '';
        if (!f) return;
        if (!(await confirmBox('Le contenu actuel (profil, projets, compétences, etc.) sera remplacé par celui de la sauvegarde.', 'Restaurer une sauvegarde ?', 'Restaurer'))) return;
        try {
          const r = await api('POST', '/api/admin/import', JSON.parse(await f.text()));
          await loadData(); toast(`Sauvegarde restaurée (${r.projects} projets).`);
        } catch (e) { toast(e.message || 'Fichier invalide.', 'err'); }
      };
      view().append(
        h('div', { class: 'card' }, h('div', { class: 'card__head' }, h('h2', {}, 'Sécurité du compte')), pwForm),
        h('div', { class: 'card' }, h('div', { class: 'card__head' }, h('h2', {}, 'Sauvegarde & restauration')),
          h('p', { class: 'muted', style: 'margin-bottom:16px' }, 'Téléchargez régulièrement une sauvegarde de votre contenu au format JSON. Les images restent stockées sur le serveur (dossier data/uploads).'),
          h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' },
            h('a', { class: 'btn btn--ghost', href: '/api/admin/export' }, 'Télécharger une sauvegarde'),
            h('label', { class: 'btn btn--ghost' }, 'Restaurer depuis un fichier…', importInput))));
    },
  };

  function projectTable(list, compact = false) {
    return h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Projet'), h('th', { class: 'hide-sm' }, 'Catégorie'), !compact && h('th', { class: 'hide-sm' }, 'Date'), h('th', {}, 'Statut'), h('th', {}, ''))),
      h('tbody', {}, list.map((p) => h('tr', {},
        h('td', {}, p.image ? h('img', { class: 'thumb', src: p.image, alt: '' }) : h('div', { class: 'thumb' }, 'IMG')),
        h('td', { class: 't-title' }, h('strong', {}, p.title, p.featured && h('span', { class: 'star', title: 'À la une' }, '★')), h('small', {}, '/' + p.slug)),
        h('td', { class: 'hide-sm' }, p.category),
        !compact && h('td', { class: 'hide-sm mono' }, fmtMonth(p.date)),
        h('td', {}, h('button', {
          class: 'status ' + (p.published ? 'status--on' : 'status--off'), style: 'border:0;cursor:pointer', title: 'Cliquer pour changer',
          onclick: async () => {
            try { Object.assign(p, await api('PUT', `/api/admin/projects/${p.id}`, { published: !p.published })); toast(p.published ? 'Projet publié.' : 'Projet passé en brouillon.'); render(); }
            catch (e) { toast(e.message, 'err'); }
          },
        }, p.published ? 'Publié' : 'Brouillon')),
        h('td', {}, h('div', { class: 'actions' },
          p.published && h('a', { class: 'icon-btn', href: '/#projet/' + p.slug, target: '_blank', title: 'Voir sur le site', 'aria-label': 'Voir sur le site' }, svg('eye')),
          iconBtn('edit', 'Modifier', () => openProject(p)),
          iconBtn('trash', 'Supprimer', async () => {
            if (!(await confirmBox(`Le projet « ${p.title} » sera définitivement supprimé.`))) return;
            try { await api('DELETE', `/api/admin/projects/${p.id}`); D.projects = D.projects.filter((x) => x.id !== p.id); toast('Projet supprimé.'); render(); }
            catch (e) { toast(e.message, 'err'); }
          }, 'icon-btn--danger')))))));
  }

  function messageCard(m) {
    const card = h('article', { class: 'msg' + (m.read ? '' : ' msg--unread') },
      h('div', { class: 'msg__head' },
        h('div', { class: 'msg__from' }, h('strong', {}, m.name), h('a', { href: 'mailto:' + m.email }, m.email)),
        h('span', { class: 'msg__date' }, fmtDateTime(m.createdAt))),
      m.subject && h('p', { class: 'msg__subject' }, m.subject),
      h('p', { class: 'msg__body' }, m.message),
      h('div', { class: 'msg__actions' },
        h('a', { class: 'btn btn--primary btn--sm', href: `mailto:${m.email}?subject=${encodeURIComponent('Re: ' + (m.subject || 'Votre message'))}` }, svg('mail'), 'Répondre'),
        h('button', { class: 'btn btn--ghost btn--sm', onclick: async () => {
          try { Object.assign(m, await api('PATCH', `/api/admin/messages/${m.id}`, { read: !m.read })); updateUnread(); render(); } catch (e) { toast(e.message, 'err'); }
        } }, m.read ? 'Marquer non lu' : 'Marquer comme lu'),
        h('button', { class: 'btn btn--danger-ghost btn--ghost btn--sm', onclick: async () => {
          if (!(await confirmBox(`Supprimer le message de ${m.name} ?`))) return;
          try { await api('DELETE', `/api/admin/messages/${m.id}`); D.messages = D.messages.filter((x) => x.id !== m.id); updateUnread(); render(); toast('Message supprimé.'); } catch (e) { toast(e.message, 'err'); }
        } }, 'Supprimer')));
    return card;
  }

  /* ---------- Éditeur de projet ---------- */
  const pDialog = $('#project-dialog'), pForm = $('#project-form');
  let editing = null;
  const imgUp = uploader($('#project-image'), { onChange: (v) => { pForm.elements.image.value = v; } });
  pDialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => pDialog.close()));

  function openProject(p = null) {
    editing = p;
    $('#project-dialog-title').textContent = p ? 'Modifier le projet' : 'Nouveau projet';
    const sel = $('#category-select'); sel.textContent = '';
    D.categories.forEach((c) => sel.append(h('option', { value: c }, c)));
    const v = p || { title: '', category: D.categories[0], date: new Date().toISOString().slice(0, 7), summary: '', description: '', tags: [], image: '', repo: '', demo: '', slug: '', published: true, featured: false };
    const f = pForm.elements;
    for (const k of ['title', 'category', 'date', 'summary', 'description', 'repo', 'demo', 'image']) f[k].value = v[k] || '';
    f.slug.value = p ? v.slug : '';
    f.tags.value = (v.tags || []).join(', ');
    f.published.checked = v.published !== false;
    f.featured.checked = !!v.featured;
    imgUp.set(v.image || '');
    pDialog.showModal();
    pDialog.querySelector('.drawer__body').scrollTop = 0;
    setTimeout(() => f.title.focus(), 50);
  }

  pForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = pForm.elements;
    if (!f.title.value.trim()) { toast('Le titre est obligatoire.', 'err'); f.title.focus(); return; }
    const body = {
      title: f.title.value, category: f.category.value, date: f.date.value, summary: f.summary.value, description: f.description.value,
      tags: f.tags.value, image: f.image.value, repo: f.repo.value, demo: f.demo.value, slug: f.slug.value,
      published: f.published.checked, featured: f.featured.checked,
    };
    withBusy(pForm.querySelector('[type=submit]'), async () => {
      if (editing) {
        Object.assign(editing, await api('PUT', `/api/admin/projects/${editing.id}`, body));
        toast('Projet mis à jour.');
      } else {
        D.projects.unshift(await api('POST', '/api/admin/projects', body));
        toast('Projet créé.');
      }
      pDialog.close();
      if (!['projects', 'dashboard'].includes(current())) location.hash = '#projects'; else render();
    });
  });

  /* ---------- Routage & session ---------- */
  const current = () => (location.hash.slice(1) in VIEWS ? location.hash.slice(1) : 'dashboard');
  function render() {
    const name = current();
    $('#view-title').textContent = TITLES[name];
    document.title = `${TITLES[name]} — Administration`;
    $$('#sidebar-nav a').forEach((a) => a.classList.toggle('is-active', a.dataset.view === name));
    view().textContent = ''; actions().textContent = '';
    VIEWS[name]();
    updateUnread();
  }
  addEventListener('hashchange', () => { if (D) { render(); window.scrollTo(0, 0); $('#sidebar').classList.remove('is-open'); } });
  $('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('is-open'));

  async function loadData() { D = await api('GET', '/api/admin/data'); render(); }

  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('#login-form').password.focus(); }
  async function showApp() { $('#login').hidden = true; $('#app').hidden = false; await loadData(); }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'), err = $('#login-error');
    err.textContent = ''; btn.disabled = true;
    try {
      const r = await api('POST', '/api/admin/login', { password: e.target.password.value });
      CSRF = r.csrf; e.target.reset(); await showApp();
    } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });

  $('#logout').addEventListener('click', async () => {
    try { await api('POST', '/api/admin/logout'); } catch {}
    CSRF = ''; D = null; showLogin();
  });

  (async () => {
    try {
      const s = await api('GET', '/api/admin/session');
      if (s.authenticated) { CSRF = s.csrf; await showApp(); } else showLogin();
    } catch { showLogin(); }
  })();
})();
