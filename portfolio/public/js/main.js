'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Crée un élément DOM en toute sécurité (aucun innerHTML pour les données). */
  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v; // réservé aux icônes statiques
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }

  /* Icônes (statiques) */
  const P = {
    github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
    linkedin: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2z"/><circle cx="4" cy="4" r="2"/>',
    twitter: '<path d="M4 4l16 16M20 4L4 20"/>',
    flag: '<path d="M4 22V4m0 0s1-1 4-1 5 2 8 2 4-1 4-1v11s-1 1-4 1-5-2-8-2-4 1-4 1"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 0 20M12 2a15.3 15.3 0 0 0 0 20"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
    network: '<rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4M5 16v-2h14v2"/>',
    server: '<rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><path d="M6 7h.01M6 17h.01"/>',
    cloud: '<path d="M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
    code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
    box: '<path d="M21 16V8l-9-5-9 5v8l9 5 9-5z"/><path d="M3.3 7L12 12l8.7-5M12 22V12"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 13L17 22l-5-3-5 3 1.5-9"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>',
    terminal: '<path d="M4 17l6-6-6-6M12 19h8"/>',
  };
  const icon = (name) => h('span', { html: `<svg viewBox="0 0 24 24" aria-hidden="true">${P[name] || P.box}</svg>`, style: 'display:contents' });
  const CAT_ICON = { 'Cybersécurité': 'shield', 'Réseau': 'network', 'Systèmes': 'server', 'Cloud': 'cloud', 'Développement': 'code' };
  const skillIcon = (name) => {
    const n = name.toLowerCase();
    if (/s[ée]cu|cyber|pentest|soc/.test(n)) return 'shield';
    if (/r[ée]seau|network/.test(n)) return 'network';
    if (/cloud/.test(n)) return 'cloud';
    if (/syst|linux|windows|infra/.test(n)) return 'server';
    if (/auto|dev|script|code|program/.test(n)) return 'code';
    return 'terminal';
  };
  const SOCIALS = [
    ['github', 'GitHub', 'github'], ['linkedin', 'LinkedIn', 'linkedin'], ['twitter', 'X / Twitter', 'twitter'],
    ['tryhackme', 'TryHackMe', 'flag'], ['hackthebox', 'Hack The Box', 'flag'], ['rootme', 'Root-Me', 'flag'], ['website', 'Site web', 'globe'],
  ];
  const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const fmtDate = (d) => {
    if (!d) return '';
    const [y, m] = d.split('-');
    return m ? `${MONTHS[+m - 1]} ${y}` : y;
  };
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '>_';

  /** Texte libre → paragraphes et listes (lignes commençant par « - »). */
  function richText(text) {
    const frag = document.createDocumentFragment();
    for (const block of String(text || '').split(/\n\s*\n/)) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      let list = null, para = [];
      const flush = () => { if (para.length) { frag.append(h('p', {}, para.join(' '))); para = []; } };
      for (const l of lines) {
        if (/^[-*•]\s+/.test(l)) {
          flush();
          if (!list) { list = h('ul'); frag.append(list); }
          list.append(h('li', {}, l.replace(/^[-*•]\s+/, '')));
        } else { list = null; para.push(l); }
      }
      flush();
    }
    return frag;
  }
  const media = (p) => p.image
    ? h('img', { src: p.image, alt: '', loading: 'lazy', decoding: 'async' })
    : h('div', { class: 'placeholder' }, icon(CAT_ICON[p.category] || 'box'));

  /* ---------- Rendu ---------- */
  let DATA = null;

  function renderProfile(p) {
    const name = p.name || 'Portfolio';
    const parts = name.split(' ');
    $('#brand-name').textContent = name;
    $('#brand-mark').textContent = initials(name);
    $('#footer-name').textContent = name;
    $('#year').textContent = new Date().getFullYear();

    const h1 = $('#hero-name'); h1.textContent = '';
    h1.append(parts.length > 1 ? parts.slice(0, -1).join(' ') + ' ' : '', h('span', { class: 'accent' }, parts.at(-1)));
    $('#hero-title').textContent = p.title || '';
    $('#hero-tagline').textContent = p.tagline || '';
    if (p.availability) { const s = $('#hero-status'); s.hidden = false; s.lastElementChild.textContent = p.availability; }
    if (p.cv) { const cv = $('#hero-cv'); cv.href = p.cv; cv.hidden = false; }

    const socials = $('#hero-socials');
    for (const [key, label, ic] of SOCIALS) {
      const url = p.links?.[key];
      if (url) socials.append(h('li', {}, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': label, title: label }, icon(ic))));
    }
    if (p.email) socials.append(h('li', {}, h('a', { href: 'mailto:' + p.email, 'aria-label': 'E-mail', title: 'E-mail' }, icon('mail'))));

    const bio = $('#about-bio'); bio.textContent = '';
    bio.append(richText(p.bio));

    const av = $('#about-avatar'); av.textContent = '';
    av.append(p.avatar ? h('img', { src: p.avatar, alt: name }) : initials(name));

    const facts = $('#about-facts'); facts.textContent = '';
    const fact = (k, v) => v && facts.append(h('li', {}, h('span', {}, k), h('span', {}, v)));
    fact('Rôle', p.title);
    fact('Localisation', p.location);
    fact('Langues', p.languages);
    if (p.email) fact('E-mail', h('a', { href: 'mailto:' + p.email }, p.email));
    fact('Statut', p.availability);

    const cl = $('#contact-list'); cl.textContent = '';
    if (p.email) cl.append(h('li', {}, h('a', { href: 'mailto:' + p.email }, icon('mail'), p.email)));
    if (p.phone) cl.append(h('li', {}, h('a', { href: 'tel:' + p.phone.replace(/\s/g, '') }, icon('phone'), p.phone)));
    if (p.location) cl.append(h('li', {}, h('span', { class: 'item' }, icon('pin'), p.location)));
    if (p.links?.linkedin) cl.append(h('li', {}, h('a', { href: p.links.linkedin, target: '_blank', rel: 'noopener noreferrer' }, icon('linkedin'), 'LinkedIn')));
  }

  function renderStats(d) {
    const set = (id, v, plus) => { const el = $(id); el.textContent = v; el.classList.toggle('plus', !!plus); };
    set('#stat-years', d.profile.yearsExperience || 0, true);
    set('#stat-projects', d.projects.length);
    set('#stat-certs', d.certifications.filter((c) => c.status === 'Obtenue').length);
    set('#stat-domains', d.skills.length);
  }

  function renderSkills(skills) {
    const grid = $('#skills-grid'); grid.textContent = '';
    for (const g of skills) {
      grid.append(h('article', { class: 'skill-card reveal' },
        h('div', { class: 'skill-card__head' }, h('span', { class: 'skill-card__icon' }, icon(skillIcon(g.name))), h('h3', {}, g.name)),
        g.items.map((s) => h('div', { class: 'skill' },
          h('div', { class: 'skill__row' }, h('span', {}, s.name), h('span', {}, s.level + '%')),
          h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': s.level, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': s.name },
            h('i', { style: `--w:${s.level}%` }))))));
    }
  }

  function renderProjects(projects, filter = 'Tous') {
    const grid = $('#projects-grid'); grid.textContent = '';
    const list = filter === 'Tous' ? projects : projects.filter((p) => p.category === filter);
    $('#projects-empty').hidden = list.length > 0;
    for (const p of list) {
      grid.append(h('button', { class: 'project reveal is-visible', type: 'button', onclick: () => openProject(p), 'aria-label': `Voir le projet ${p.title}` },
        h('div', { class: 'project__media' }, media(p), h('span', { class: 'badge' }, p.category), p.featured && h('span', { class: 'badge badge--star' }, '★ À la une')),
        h('div', { class: 'project__body' },
          h('div', { class: 'project__meta' }, fmtDate(p.date) || ' '),
          h('h3', {}, p.title),
          h('p', {}, p.summary),
          p.tags.length > 0 && h('ul', { class: 'tags' }, p.tags.slice(0, 5).map((t) => h('li', {}, t))),
          h('span', { class: 'project__more' }, 'Détails du projet', icon('arrow')))));
    }
  }

  function renderFilters(projects) {
    const cats = ['Tous', ...new Set(projects.map((p) => p.category))];
    const wrap = $('#filters'); wrap.textContent = '';
    if (cats.length <= 2) return;
    for (const c of cats) {
      const count = c === 'Tous' ? projects.length : projects.filter((p) => p.category === c).length;
      wrap.append(h('button', {
        class: 'chip', role: 'tab', type: 'button', 'aria-selected': c === 'Tous' ? 'true' : 'false',
        onclick: (e) => {
          wrap.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-selected', 'false'));
          e.currentTarget.setAttribute('aria-selected', 'true');
          renderProjects(projects, c);
        },
      }, c, h('small', {}, count)));
    }
  }

  function renderCerts(certs) {
    const grid = $('#certs-grid'); grid.textContent = '';
    if (!certs.length) { $('#certifications').hidden = true; return; }
    for (const c of certs) {
      const pending = c.status !== 'Obtenue';
      const inner = [
        h('span', { class: 'cert__icon' + (pending ? ' cert__icon--pending' : '') }, icon(pending ? 'clock' : 'award')),
        h('div', {},
          h('h3', {}, c.name),
          h('p', {}, [c.issuer, c.date].filter(Boolean).join(' · ')),
          c.credentialId && h('p', { class: 'mono', style: 'font-size:12px' }, 'ID : ' + c.credentialId),
          h('span', { class: 'cert__status' + (pending ? ' cert__status--pending' : '') }, c.status)),
      ];
      grid.append(c.url
        ? h('a', { class: 'cert reveal', href: c.url, target: '_blank', rel: 'noopener noreferrer' }, inner)
        : h('div', { class: 'cert reveal' }, inner));
    }
  }

  function renderTimeline(items) {
    const tl = $('#timeline'); tl.textContent = '';
    if (!items.length) { $('#experience').hidden = true; return; }
    for (const e of items) {
      const lines = e.description.split('\n').map((l) => l.replace(/^[-*•]\s*/, '').trim()).filter(Boolean);
      tl.append(h('li', { class: 'tl reveal' + (e.type === 'Formation' ? ' tl--edu' : '') },
        h('div', {}, h('span', { class: 'tl__date' }, [e.start, e.end].filter(Boolean).join(' — ')), h('span', { class: 'tl__type' }, e.type)),
        h('h3', {}, e.role),
        h('div', { class: 'tl__org' }, e.org, e.location && h('span', {}, ' · ' + e.location)),
        lines.length > 0 && h('ul', {}, lines.map((l) => h('li', {}, l)))));
    }
  }

  /* ---------- Terminal animé ---------- */
  function runTerminal(d) {
    const p = d.profile;
    const user = (p.name || 'user').split(' ')[0].toLowerCase().normalize('NFD').replace(/[^\w]/g, '') || 'user';
    $('#term-title').textContent = `${user}@portfolio: ~`;
    const top = d.skills.flatMap((g) => g.items).sort((a, b) => b.level - a.level).slice(0, 6).map((s) => s.name);
    const certs = d.certifications.filter((c) => c.status === 'Obtenue').map((c) => c.name);
    const script = [
      ['cmd', 'whoami'], ['out', p.name || ''],
      ['cmd', 'cat role.txt'], ['out', p.title || ''],
      ['cmd', 'nmap -sV --top-skills localhost'],
      ['muted', `Starting scan on ${p.location || 'localhost'}…`],
      ...top.map((s, i) => ['port', `${String(22 + i * 421).padEnd(5)}/tcp  open  ${s}`]),
      ...(certs.length ? [['cmd', 'ls ./certifications'], ['out', certs.join('  ')]] : []),
      ['cmd', 'echo $STATUS'], ['ok', p.availability || 'En ligne ✔'],
    ];
    const el = $('#terminal');
    const lineEl = (type) => {
      if (type === 'cmd') { const s = h('span'); el.append(h('span', { class: 'p' }, '➜ '), h('span', { class: 'c' }, '~ '), s); return s; }
      const cls = { muted: 'm', port: '', ok: 'p', out: '' }[type];
      const s = h('span', { class: cls }); el.append(s); return s;
    };
    const cursor = h('span', { class: 'cursor' });
    if (reduceMotion) {
      for (const [t, txt] of script) { lineEl(t).textContent = txt; el.append('\n'); }
      el.append(h('span', { class: 'p' }, '➜ '), cursor); return;
    }
    let i = 0;
    const next = () => {
      if (i >= script.length) { el.append(h('span', { class: 'p' }, '➜ '), h('span', { class: 'c' }, '~ '), cursor); return; }
      const [type, text] = script[i++];
      const span = lineEl(type);
      span.after(cursor);
      if (type === 'cmd') {
        let k = 0;
        const t = setInterval(() => {
          span.textContent = text.slice(0, ++k);
          if (k >= text.length) { clearInterval(t); cursor.remove(); el.append('\n'); setTimeout(next, 260); }
        }, 45);
      } else { span.textContent = text; cursor.remove(); el.append('\n'); setTimeout(next, type === 'port' ? 90 : 180); }
    };
    setTimeout(next, 400);
  }

  /* ---------- Modale projet ---------- */
  const modal = $('#project-modal');
  function openProject(p, push = true) {
    const m = $('#modal-media'); m.textContent = ''; m.append(media(p));
    $('#modal-meta').textContent = [p.category, fmtDate(p.date)].filter(Boolean).join('  ·  ');
    $('#modal-title').textContent = p.title;
    const tags = $('#modal-tags'); tags.textContent = '';
    p.tags.forEach((t) => tags.append(h('li', {}, t)));
    const desc = $('#modal-desc'); desc.textContent = '';
    desc.append(richText(p.description || p.summary));
    const links = $('#modal-links'); links.textContent = '';
    if (p.repo) links.append(h('a', { class: 'btn btn--ghost', href: p.repo, target: '_blank', rel: 'noopener noreferrer' }, icon('github'), 'Code source'));
    if (p.demo) links.append(h('a', { class: 'btn btn--primary', href: p.demo, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), 'Voir la démo'));
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    if (push) history.replaceState(null, '', '#projet/' + p.slug);
  }
  const closeModal = () => { modal.close(); };
  modal.addEventListener('close', () => { if (location.hash.startsWith('#projet/')) history.replaceState(null, '', '#projects'); });
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  $('#modal-close').addEventListener('click', closeModal);

  /* ---------- Navigation ---------- */
  const nav = $('#nav'), toggle = $('#nav-toggle'), links = $('#nav-links');
  addEventListener('scroll', () => nav.classList.toggle('is-scrolled', scrollY > 10), { passive: true });
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', open); links.classList.toggle('is-open', open);
  });
  links.addEventListener('click', (e) => { if (e.target.closest('a')) { toggle.setAttribute('aria-expanded', 'false'); links.classList.remove('is-open'); } });

  function observe() {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); }
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => io.observe(el));

    const navLinks = [...links.querySelectorAll('a[href^="#"]:not(.btn)')];
    const spy = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) {
        navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + e.target.id));
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('main section[id]').forEach((s) => spy.observe(s));
  }

  /* ---------- Formulaire de contact ---------- */
  const form = $('#contact-form'), status = $('#contact-status');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    status.className = 'form__status';
    if (!data.name.trim() || !/^\S+@\S+\.\S+$/.test(data.email) || data.message.trim().length < 10) {
      status.textContent = 'Merci de renseigner votre nom, un e-mail valide et un message (10 caractères minimum).';
      status.classList.add('err'); return;
    }
    const btn = form.querySelector('button'); btn.disabled = true;
    status.textContent = 'Envoi en cours…';
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Erreur lors de l\'envoi.');
      form.reset();
      status.textContent = '✔ Message envoyé. Merci, je vous réponds rapidement !'; status.classList.add('ok');
    } catch (err) {
      status.textContent = err.message; status.classList.add('err');
    } finally { btn.disabled = false; }
  });

  /* ---------- Initialisation ---------- */
  async function init() {
    try {
      const r = await fetch('/api/public');
      if (!r.ok) throw new Error();
      DATA = await r.json();
    } catch {
      $('#hero-name').textContent = 'Portfolio';
      $('#hero-tagline').textContent = 'Le contenu est momentanément indisponible. Veuillez réessayer plus tard.';
      return;
    }
    renderProfile(DATA.profile);
    renderStats(DATA);
    renderSkills(DATA.skills);
    renderFilters(DATA.projects);
    renderProjects(DATA.projects);
    renderCerts(DATA.certifications);
    renderTimeline(DATA.experience);
    runTerminal(DATA);
    observe();
    const m = location.hash.match(/^#projet\/(.+)$/);
    if (m) { const p = DATA.projects.find((x) => x.slug === decodeURIComponent(m[1])); if (p) openProject(p, false); }
  }
  init();
})();
