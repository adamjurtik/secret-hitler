(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const main = $('#main');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let lang = localStorage.getItem('sh_lang') || ((navigator.language || 'cs').toLowerCase().startsWith('cs') ? 'cs' : 'en');
  let session = null;
  try { session = JSON.parse(localStorage.getItem('sh_session') || 'null'); } catch { session = null; }
  let V = null, es = null, screen = 'home';
  const ui = {
    mode: 'personal', subMode: 'classic', sel: null, selKey: '', multi: [], kom2: [null, null, null], emTarget: '',
    roleOpen: false, roleShown: false, rulesOpen: false, error: '', lastChat: 0, seen: -1, gameNo: -1, joinCode: '', busy: false,
    chatFilter: localStorage.getItem('sh_chatFilter') || 'all', stick: true
  };
  const ovQueue = []; let ovTimer = null, ovCurrent = null;

  function t(k, p) {
    let s = (I18N[lang] && I18N[lang][k]) || I18N.cs[k];
    if (s == null) return k;
    if (p) s = s.replace(/\{(\w+)\}/g, (_, x) => (p[x] !== undefined ? p[x] : ''));
    return s;
  }
  const has = (k) => !!(I18N[lang][k] || I18N.cs[k]);

  /* ---------------------------------------------------------------- icons */
  const skullPath = '<path d="M32 6C18 6 9 16 9 29c0 8 4 13 9 16v9c0 2 1 3 3 3h22c2 0 3-1 3-3v-9c5-3 9-8 9-16C55 16 46 6 32 6z"/><g style="fill:var(--bgc,#1d1a17)"><circle cx="23" cy="30" r="6"/><circle cx="41" cy="30" r="6"/><path d="M32 37l-4 7h8z"/><rect x="25.5" y="49" width="3" height="8"/><rect x="30.5" y="49" width="3" height="8"/><rect x="35.5" y="49" width="3" height="8"/></g>';
  const starPts = '32,5 39.5,24 59,24 43.5,36 49,56 32,44.5 15,56 20.5,36 5,24 24.5,24';
  const S = (body, extra) => `<svg viewBox="0 0 64 64" ${extra || 'fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"'}>${body}</svg>`;
  const ICON = {
    dove: '<svg viewBox="0 0 64 64" fill="currentColor"><path d="M4 30c5 4 12 6 19 5 3 6 10 10 18 9l7 5 1-7 9-4-9-1c-2-6-8-9-14-8-4-9-12-15-23-17 3 6 6 12 9 17-6-1-11 0-17 1z"/><circle cx="46" cy="38" r="1.7" style="fill:var(--bgc,#1d1a17)"/></svg>',
    skull: '<svg viewBox="0 0 64 64" fill="currentColor">' + skullPath + '</svg>',
    hitler: '<svg viewBox="0 0 64 64" fill="currentColor"><circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="3 5"/><g transform="translate(9.6 9.6) scale(.7)">' + skullPath + '</g></svg>',
    star: `<svg viewBox="0 0 64 64" fill="currentColor"><polygon points="${starPts}"/></svg>`,
    anarchy: S('<circle cx="32" cy="32" r="25"/><path d="M14 54L32 8l18 46M19 38h26"/>'),
    investigate: S('<circle cx="27" cy="27" r="16"/><path d="M39 39l17 17"/>', 'fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"'),
    peek: S('<path d="M4 32s10-16 28-16 28 16 28 16-10 16-28 16S4 32 4 32z"/><circle cx="32" cy="32" r="8" fill="currentColor"/>'),
    special: `<svg viewBox="0 0 64 64" fill="currentColor"><polygon points="${starPts}"/></svg>`,
    presKill: S('<circle cx="32" cy="32" r="20"/><circle cx="32" cy="32" r="5" fill="currentColor"/><path d="M32 2v16M32 46v16M2 32h16M46 32h16"/>'),
    chancKill: S('<circle cx="32" cy="32" r="20"/><circle cx="32" cy="32" r="5" fill="currentColor"/><path d="M32 2v16M32 46v16M2 32h16M46 32h16"/>'),
    viewDiscard: S('<rect x="10" y="22" width="26" height="34" rx="2" transform="rotate(-10 23 39)"/><path d="M28 18s7-10 18-10 18 10 18 10-7 10-18 10S28 18 28 18z"/><circle cx="46" cy="18" r="4" fill="currentColor"/>'),
    lib1: S('<path d="M14 18h36M26 18v-6h12v6M18 18l3 38h22l3-38M27 28v20M37 28v20"/>'),
    lib2: S('<rect x="8" y="10" width="22" height="30" rx="2"/><rect x="34" y="10" width="22" height="30" rx="2"/><path d="M32 46v14M24 52l8 8 8-8"/>'),
    lib3: S('<rect x="16" y="6" width="32" height="44" rx="3"/><circle cx="32" cy="24" r="7"/><path d="M22 42c2-7 18-7 20 0M10 58h44"/>'),
    lib4: S('<circle cx="14" cy="22" r="7"/><circle cx="50" cy="22" r="7"/><path d="M4 46c2-10 18-10 20 0M40 46c2-10 18-10 20 0"/><circle cx="32" cy="50" r="9"/><path d="M32 36v6M32 58v4M18 50h6M40 50h6"/>'),
    kom1: S('<path d="M32 6l22 8v16c0 14-10 24-22 28C20 54 10 44 10 30V14z"/><path d="M22 22l20 20M42 22L22 42"/>'),
    kom2: S('<path d="M8 18h34l-8-8M8 18l0 0M56 46H22l8 8M42 18c8 0 14 6 14 14M22 46c-8 0-14-6-14-14"/>'),
    kom3: S('<circle cx="22" cy="22" r="9"/><path d="M6 52c2-12 30-12 32 0"/><path d="M44 18a12 12 0 1 1 0 22" /><path d="M44 12v8h-8"/>'),
    kom4: S('<circle cx="16" cy="18" r="7"/><path d="M6 40c2-10 18-10 20 0"/><path d="M28 30h12"/><circle cx="48" cy="30" r="12"/><circle cx="48" cy="30" r="3" fill="currentColor"/>'),
    veto: S('<circle cx="32" cy="32" r="24"/><path d="M22 22l20 20M42 22L22 42"/>', 'fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"'),
    shuffle: S('<path d="M6 20h12c10 0 18 24 28 24h10M48 36l8 8-8 8M6 44h12c4 0 7-3 10-8M56 20H46c-4 0-7 3-10 8M48 12l8 8-8 8"/>'),
    phone: '<svg viewBox="0 0 64 64" width="36" fill="none" stroke="currentColor" stroke-width="4"><rect x="8" y="10" width="20" height="36" rx="3"/><rect x="36" y="18" width="20" height="36" rx="3"/><path d="M15 40h6M43 48h6"/></svg>',
    screen: '<svg viewBox="0 0 64 64" width="38" fill="none" stroke="currentColor" stroke-width="4"><rect x="6" y="8" width="52" height="32" rx="2"/><path d="M24 48h16M32 40v8"/><rect x="6" y="50" width="9" height="12" rx="2"/><rect x="49" y="50" width="9" height="12" rx="2"/></svg>',
    emblem: '<svg viewBox="0 0 120 120"><defs><clipPath id="cl"><rect width="60" height="120"/></clipPath><clipPath id="cr"><rect x="60" width="60" height="120"/></clipPath></defs><circle cx="60" cy="60" r="56" fill="#2c5a78" clip-path="url(#cl)"/><circle cx="60" cy="60" r="56" fill="#b5301f" clip-path="url(#cr)"/><circle cx="60" cy="60" r="56" fill="none" stroke="#1d1a17" stroke-width="5"/><circle cx="60" cy="60" r="48" fill="none" stroke="#efe3c8" stroke-width="1.5"/><path d="M60 4v112" stroke="#1d1a17" stroke-width="3"/><g transform="translate(6 30) scale(.82)" fill="#efe3c8" style="--bgc:#2c5a78"><path d="M4 30c5 4 12 6 19 5 3 6 10 10 18 9l7 5 1-7 9-4-9-1c-2-6-8-9-14-8-4-9-12-15-23-17 3 6 6 12 9 17-6-1-11 0-17 1z"/></g><g transform="translate(64 35) scale(.75)" fill="#efe3c8" style="--bgc:#b5301f">' + skullPath + '</g></svg>'
  };
  const CARD_ICON = { L: ICON.dove, F: ICON.skull, K: ICON.star, A: ICON.anarchy };
  const CARD_BG = { L: 'var(--blue)', F: 'var(--red)', K: 'var(--kom)', A: 'var(--ink)' };
  const tile = (c, extra) => `<div class="tile ${c} ${extra || ''}" style="--bgc:${CARD_BG[c]}">${CARD_ICON[c]}<span class="lbl">${t('policy' + c)}</span></div>`;
  const chip = (c) => `<i class="chipc ${c}" title="${t('policy' + c)}"></i>`;

  const pl = (id) => V && V.players.find((p) => p.id === id);
  const nm = (id) => { const p = pl(id); return p ? esc(p.name) : '?'; };
  const aliveCount = () => V.players.filter((p) => p.alive).length;

  function toast(msg, ms) {
    const el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, ms || 2600);
  }
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: 'generic' }));
    if (!r.ok) throw new Error(j.error || 'generic');
    return j;
  }
  const errText = (e) => { const k = 'e_' + (e && e.message); return has(k) ? t(k) : t('e_generic'); };
  async function act(type, extra) {
    if (!session) return;
    try { await post('/api/action', { code: session.code, token: session.token, action: { type, ...(extra || {}) } }); }
    catch (e) { toast(errText(e)); }
  }
  const resolve = (x) => act('resolve', x);

  function saveSession(s) { session = s; localStorage.setItem('sh_session', JSON.stringify(s)); }
  function endSession(msg) {
    if (es) es.close(); es = null;
    localStorage.removeItem('sh_session'); session = null; V = null; screen = 'home';
    ovQueue.length = 0; ovCurrent = null; clearTimeout(ovTimer); ovTimer = null; $('#overlay').hidden = true;
    closeModal(); render(); if (msg) toast(msg, 4000);
  }
  function setConn(lost) { const c = $('#conn'); c.hidden = !lost; c.textContent = t('reconnecting'); }
  function connect() {
    if (es) es.close();
    es = new EventSource(`/api/stream?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`);
    es.onmessage = (e) => {
      const d = JSON.parse(e.data);
      if (d.closed) { endSession(d.closed === 'kicked' ? t('e_kicked') : d.closed === 'roomClosed' ? t('e_roomClosed') : null); return; }
      setConn(false); onView(d);
    };
    es.onerror = async () => {
      setConn(true);
      try {
        const r = await fetch(`/api/check?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`);
        const j = await r.json();
        if (!j.ok) return endSession(t('e_noRoom'));
        if (es && es.readyState === 2) setTimeout(() => session && connect(), 2000);
      } catch { if (es && es.readyState === 2) setTimeout(() => session && connect(), 3000); }
    };
  }
  function onView(v) {
    const g = v.game;
    const fresh = !V || ui.gameNo !== v.gameNo;
    if (fresh) { ui.seen = g ? g.eventSeq : 0; ui.gameNo = v.gameNo; }
    else if (g) {
      g.events.filter((e) => e.seq > ui.seen).forEach((e) => queueEvent(e, v));
      ui.seen = g.eventSeq;
    }
    queueNotices(v);
    const key = g ? g.phase + ':' + g.round + ':' + (g.pending ? g.pending.kind + (g.pending.actor || '') : '') : '';
    if (key !== ui.selKey) { ui.sel = null; ui.multi = []; ui.kom2 = [null, null, null]; ui.selKey = key; }
    const log = $('#chatLog');
    ui.stick = !log || log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    V = v;
    render();
  }

  /* ---------------------------------------------------------------- overlays */
  // personal notices stay on screen until tapped, and survive a reload until then
  function queueNotices(v) {
    ((v.private && v.private.results) || []).forEach((r) => {
      if (r.type !== 'youConverted' && r.type !== 'convertTried') return;
      const id = `sh_seen_${session.token}_${v.gameNo}_${r.type}`;
      if (localStorage.getItem(id) || ovQueue.some((i) => i.id === id) || (ovCurrent && ovCurrent.id === id)) return;
      const text = r.type === 'youConverted' ? t('res_youConverted', { rk: r.rk ? t('res_youRk') : '' }) : t('res_convertTried');
      ovQueue.push({ id, sticky: true, html: `<div class="ov-card"><div style="width:80px;margin:0 auto;color:var(--kom)">${ICON.kom3}</div><h2>${text}</h2><div class="type muted">${t('tapToClose')}</div></div>` });
    });
    if (!ovTimer && $('#overlay').hidden) nextOverlay();
  }
  function queueEvent(e, v) {
    const name = (id) => { const p = v.players.find((x) => x.id === id); return p ? esc(p.name) : '?'; };
    let html = null, ms = 4200;
    switch (e.type) {
      case 'vote':
        ms = 6500;
        html = `<div class="ov-card"><div class="type muted">${t('president')} ${name(e.president)} · ${t('chancellor')} ${name(e.chancellor)}</div>
          <div class="stamp ${e.passed ? 'ok' : 'no'}">${t(e.passed ? 'govElected' : 'govRejected')}</div>
          <div class="type">${t('ja')} ${e.ja} : ${e.nein} ${t('nein')}</div>
          <div class="ov-votes">${Object.entries(e.votes).map(([id, y], i) => `<div style="animation-delay:${i * 60}ms">${name(id)}<span class="mini-ballot ${y ? 'ja' : 'nein'}">${t(y ? 'ja' : 'nein')}</span></div>`).join('')}</div></div>`;
        break;
      case 'policy':
        html = `<div class="ov-card"><h2>${e.chaos ? t('chaosEnacted') : t('enacted', { card: t('policy' + e.card) })}</h2>${e.track && (e.card === 'A' || e.track !== e.card) ? `<div class="type">${t('onTrack', { track: t('track_' + e.track) })}</div>` : ''}<div class="ov-tile">${tile(e.card, 'flip')}</div></div>`;
        break;
      case 'execute':
        html = `<div class="ov-card"><div style="width:90px;margin:0 auto;color:var(--red)">${ICON.presKill}</div><h2>${t('executedOv', { name: name(e.target) })}</h2></div>`;
        break;
      case 'veto':
        html = `<div class="ov-card"><div style="width:80px;margin:0 auto;color:var(--red)">${ICON.veto}</div><h2>${t('vetoed')}</h2></div>`;
        break;
      case 'dictator':
        ms = 6000;
        html = `<div class="ov-card dict"><div style="width:90px;margin:0 auto">${ICON.hitler}</div><h2>${t('dictatorOv', { name: name(e.target) })}</h2></div>`;
        break;
      case 'reveal':
        ms = 6000;
        html = `<div class="ov-card"><h2>${t('revealOv', { name: name(e.target), role: t(e.role) })}</h2></div>`;
        break;
      case 'mark':
        html = `<div class="ov-card"><h2>${t('markOv', { name: name(e.target) })}</h2></div>`;
        break;
      case 'reshuffle':
        ms = 3200;
        html = `<div class="ov-card"><div class="shuffle-anim"><span></span><span></span><span></span><span></span></div><h2>${t('reshuffleOv')}</h2><div class="type">${t('reshuffleOvSub', { n: e.n })}</div></div>`;
        break;
      case 'converted':
        html = `<div class="ov-card"><div style="width:80px;margin:0 auto;color:var(--kom)">${ICON.kom3}</div><h2>${t('convertedOv')}</h2></div>`;
        break;
      case 'roshambo':
        html = `<div class="ov-card"><div style="width:80px;margin:0 auto">${ICON.shuffle}</div><h2>${t('roshamboOv', { a: name(e.a), b: name(e.b) })}</h2></div>`;
        break;
      case 'fist':
        html = `<div class="ov-card"><h2>${t('fistOv', { a: name(e.pair[0]), b: name(e.pair[1]), ca: e.ca, cb: e.cb })}</h2></div>`;
        break;
    }
    if (html) { ovQueue.push({ html, ms }); if (!ovTimer && $('#overlay').hidden) nextOverlay(); }
  }
  function nextOverlay() {
    const ov = $('#overlay');
    clearTimeout(ovTimer); ovTimer = null;
    if (ovCurrent && ovCurrent.id) localStorage.setItem(ovCurrent.id, '1');
    const item = ovCurrent = ovQueue.shift() || null;
    if (!item) { ov.hidden = true; return; }
    ov.className = 'overlay' + (V && V.isBoard ? ' board-screen-ov' : '');
    ov.innerHTML = item.html; ov.hidden = false;
    if (!item.sticky) ovTimer = setTimeout(nextOverlay, item.ms);
  }
  $('#overlay').addEventListener('click', nextOverlay);

  /* ---------------------------------------------------------------- role modal */
  function closeModal() { ui.roleOpen = false; ui.roleShown = false; ui.rulesOpen = false; $('#modal').hidden = true; $('#modal').innerHTML = ''; }
  const partyCard = (party) => {
    const map = { L: ['partyL', 'var(--blue2)', ICON.dove], F: ['partyF', 'var(--red2)', ICON.skull], K: ['partyK', 'var(--kom2)', ICON.star],
      any: ['partyAny', 'var(--ink)', ICON.anarchy], LF: ['partyLF', 'linear-gradient(135deg,var(--blue2) 50%,var(--red2) 50%)', ICON.dove] };
    const [k, bg, ic] = map[party] || map.L;
    return `<div class="rcard party" style="background:${bg};--bgc:${party === 'LF' ? 'var(--blue2)' : bg}"><span class="k">${t('partyMembership')}</span>${ic}<span class="v sm">${t(k)}</span></div>`;
  };
  const roleColor = (role) => {
    const team = { liberal: 'L', kitten: 'L', otto: 'L', hitler: 'H', fascist: 'F', grandma: 'F', monarchista: 'F', komunista: 'K', handler: 'K', smuggler: 'K', rote_kapelle: 'K', anarchista: 'A', kapitalista: 'C' }[role];
    return { L: ['var(--blue)', ICON.dove], H: ['var(--ink)', ICON.hitler], F: ['var(--red)', ICON.skull], K: ['var(--kom)', ICON.star], A: ['var(--ink)', ICON.anarchy], C: ['var(--gold)', ICON.special] }[team] || ['var(--ink)', ICON.skull];
  };
  function resultLine(r) {
    switch (r.type) {
      case 'investigate': return t('res_investigate', { name: nm(r.target), party: t('party' + r.party) });
      case 'peek': return t('res_peek', { cards: r.cards.map(chip).join('') });
      case 'viewDiscard': return t('res_viewDiscard', { card: r.card ? chip(r.card) : '—' });
      case 'kitten': return t('res_kitten', { a: nm(r.a), b: nm(r.b), same: `<b>${t(r.same ? 'res_same' : 'res_diff')}</b>` });
      case 'kittenAsked': return t('res_kittenAsked');
      case 'converted': return t('res_converted', { name: nm(r.target), rk: r.rk ? t('res_rk') : '' });
      case 'youConverted': return t('res_youConverted', { rk: r.rk ? t('res_youRk') : '' });
      case 'convertTried': return t('res_convertTried');
      case 'convertFail': return t('res_convertFail', { name: nm(r.target) });
    }
    return '';
  }
  function renderModal() {
    const m = $('#modal');
    if (!ui.roleOpen && !ui.rulesOpen) { m.hidden = true; return; }
    if (ui.rulesOpen) {
      const sub = V ? V.subMode : ui.subMode;
      m.innerHTML = `<div class="box panel framed rules"><div class="row" style="justify-content:space-between;margin-bottom:12px"><h3>${t('rulesShort')} · ${sub === 'expansion' ? 'Expansion' : 'Classic'}</h3><button class="btn ghost small" data-act="closeModal">${t('close')}</button></div>
        <div class="rules-body">${t(sub === 'expansion' ? 'rulesExpansion' : 'rulesClassic')}</div>
        ${V && V.game ? boardsHtml(true) : ''}
        <div class="row" style="margin-top:16px"><button class="btn block dark small" data-act="closeModal">${t('close')}</button></div></div>`;
      m.hidden = false; return;
    }
    if (!V || !V.private) { m.hidden = true; return; }
    const pr = V.private; const g = V.game; const exp = V.subMode === 'expansion';
    let body;
    if (!ui.roleShown) {
      body = `<div class="envelope" data-act="reveal"><div class="seal">S</div><h2>${t('secretRole')}</h2><div class="type">${esc(V.me.name)}</div><div class="type muted">${t('tapReveal')}</div></div>`;
    } else {
      const roleKey = g && g.dictator === V.me.id ? 'dictator' : pr.role;
      const [bg, ic] = roleColor(pr.role);
      const known = Object.entries(pr.known || {});
      const knownHtml = known.length
        ? `<div class="known"><b>${t('youKnow')}</b> ${known.map(([id, r]) => `<span class="badge k-${r}">${nm(id)} — ${t(r)}</span>`).join(' ')}</div>`
        : `<p class="goal muted">${t('knowNothing')}</p>`;
      const desc = exp ? t('desc_' + pr.role) : t('descC_' + pr.role);
      const results = (pr.results || []).map((r) => `<li><span class="r">${t('round', { n: r.round })}</span> ${resultLine(r)}</li>`).join('');
      body = `<div class="cards-pair">
          <div class="rcard" style="background:${bg};--bgc:${bg}"><span class="k">${t('secretRole')}</span>${ic}<span class="v">${t(roleKey)}</span></div>
          ${partyCard(pr.party)}
        </div>
        ${pr.party === 'any' || pr.party === 'LF' ? `<p class="goal muted">${t('partyAnyNote')}</p>` : ''}
        <p class="goal"><b>${t('goalTitle')}:</b> ${desc}</p>
        ${knownHtml}
        ${results ? `<h4 style="margin-top:14px">${t('myNotes')}</h4><ul class="notes">${results}</ul>` : ''}
        <div class="row" style="margin-top:16px"><button class="btn dark small" data-act="unreveal">${t('hide')}</button></div>`;
    }
    m.innerHTML = `<div class="box panel framed"><div class="row" style="justify-content:space-between;margin-bottom:12px"><h3>${t('myRole')}</h3><button class="btn ghost small" data-act="closeModal">${t('close')}</button></div>${body}</div>`;
    m.hidden = false;
  }
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') return closeModal();
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'reveal') { ui.roleShown = true; renderModal(); }
    if (a.dataset.act === 'unreveal') { ui.roleShown = false; renderModal(); }
    if (a.dataset.act === 'closeModal') closeModal();
  });

  /* ---------------------------------------------------------------- home / create / join */
  function homeScreen() {
    return `<section class="poster"><div class="rays"></div>
      <div class="emblem">${ICON.emblem}</div>
      <h1><span class="s">Secret</span><span class="h">Hitler</span></h1>
      <div class="year">— 1932 —</div>
      <p class="tagline">${t('tagline')}</p>
      <div class="home-btns">
        <button class="btn" data-go="create">${t('create')}</button>
        <button class="btn blue" data-go="join">${t('join')}</button>
      </div></section>
      <p class="credits">${t('credits')}</p>`;
  }
  function createScreen() {
    return `<div class="stack">
      <button class="btn ghost small" data-go="home" style="align-self:flex-start">← ${t('back')}</button>
      <h2 class="deco" style="font-size:28px">${t('chooseSubMode')}</h2>
      <button class="mode-card ${ui.subMode === 'classic' ? 'sel' : ''}" data-submode="classic"><span class="ic">${ICON.dove}</span><span><h3>${t('modeClassic')}</h3><p>${t('modeClassicDesc')}</p></span></button>
      <button class="mode-card kom ${ui.subMode === 'expansion' ? 'sel' : ''}" data-submode="expansion"><span class="ic">${ICON.star}</span><span><h3>${t('modeExpansion')}</h3><p>${t('modeExpansionDesc')}</p></span></button>
      <h2 class="deco" style="font-size:28px;margin-top:10px">${t('chooseMode')}</h2>
      <button class="mode-card ${ui.mode === 'personal' ? 'sel' : ''}" data-mode="personal"><span class="ic">${ICON.phone}</span><span><h3>${t('modePersonal')}</h3><p>${t('modePersonalDesc')}</p></span></button>
      <button class="mode-card board ${ui.mode === 'board' ? 'sel' : ''}" data-mode="board"><span class="ic">${ICON.screen}</span><span><h3>${t('modeBoard')}</h3><p>${t('modeBoardDesc')}</p></span></button>
      ${ui.mode === 'personal' ? `<div class="field"><label for="nameIn">${t('yourName')}</label><input id="nameIn" maxlength="18" autocomplete="nickname" placeholder="${t('namePh')}" value="${esc(localStorage.getItem('sh_name') || '')}"></div>` : ''}
      ${ui.error ? `<div class="error">${esc(ui.error)}</div>` : ''}
      <button class="btn block" data-act="create" ${ui.busy ? 'disabled' : ''}>${t('createGame')}</button>
    </div>`;
  }
  function joinScreen() {
    return `<div class="stack">
      <button class="btn ghost small" data-go="home" style="align-self:flex-start">← ${t('back')}</button>
      <h2 class="deco" style="font-size:34px">${t('join')}</h2>
      <div class="field"><label for="codeIn">${t('roomCode')}</label><input id="codeIn" class="code" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(ui.joinCode)}"></div>
      <div class="field"><label for="nameIn">${t('yourName')}</label><input id="nameIn" maxlength="18" autocomplete="nickname" placeholder="${t('namePh')}" value="${esc(localStorage.getItem('sh_name') || '')}"></div>
      ${ui.error ? `<div class="error">${esc(ui.error)}</div>` : ''}
      <button class="btn blue block" data-act="join" ${ui.busy ? 'disabled' : ''}>${t('joinGame')}</button>
    </div>`;
  }

  /* ---------------------------------------------------------------- lobby */
  function joinUrl() { return location.origin + '/?join=' + V.code; }
  function qrBlock(big) {
    let svg = '';
    try { svg = QR.toSVG(joinUrl()); } catch { svg = ''; }
    return `<div class="qr-box">${svg}<div class="type muted" style="font-size:13px">${t('scanToJoin')}</div>
      <div class="big-code">${V.code}</div>
      <div class="url">${t('orEnterCode')} ${esc(location.host)}</div>
      ${big ? '' : `<button class="btn ghost small" data-act="copy">${t('copyLink')}</button>`}</div>`;
  }
  function playerList(host) {
    const last = V.players.length - 1;
    return `<ul class="plist">${V.players.map((p, i) => `<li><span class="num">${i + 1}.</span><span class="dot ${p.online ? '' : 'off'}"></span><span class="grow">${esc(p.name)}
      ${V.me && p.id === V.me.id ? `<span class="tag">(${t('you')})</span>` : ''}${p.id === V.hostId ? ` <span class="tag">★ ${t('host')}</span>` : ''}</span>
      ${host ? `<span class="mv"><button class="btn ghost small" title="${t('moveUp')}" data-move="${p.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''}>▲</button><button class="btn ghost small" title="${t('moveDown')}" data-move="${p.id}" data-dir="1" ${i === last ? 'disabled' : ''}>▼</button></span>` : ''}
      ${host && p.id !== V.hostId ? `<button class="btn ghost small" data-kick="${p.id}">${t('kick')}</button>` : ''}</li>`).join('')}</ul>`;
  }
  function roleSetupBox(n) {
    if (V.subMode !== 'expansion' || !V.roleTable) return '';
    const nn = Math.min(20, Math.max(6, n));
    const rt = V.roleTable[nn];
    const deck = nn <= 8 ? { F: 9, L: 5, K: 7, A: 0 } : nn <= 15 ? { F: 10, L: 5, K: 7, A: 0 } : { F: 9, L: 4, K: 6, A: 4 };
    return `<div class="panel"><div class="panel-title">${t('roleSetup', { n: nn })}</div>
      <div class="role-chips">${Object.entries(rt).filter(([, c]) => c).map(([r, c]) => `<span class="badge k-${r}">${t(r)} × ${c}</span>`).join(' ')}</div>
      <div class="panel-title" style="margin-top:12px">${t('deckSetup')}</div>
      <div class="role-chips">${Object.entries(deck).filter(([, c]) => c).map(([c, k]) => `<span class="deckchip">${chip(c)} ${t('policy' + c)} × ${k}</span>`).join(' ')}</div></div>`;
  }
  function lobbyScreen() {
    const n = V.players.length; const [minP, maxP] = V.limits;
    const ok = n >= minP && n <= maxP;
    const host = V.isHost;
    const modeSwitch = host ? `<div class="row seg"><button class="btn small ${V.subMode === 'classic' ? '' : 'ghost'}" data-setsub="classic">Classic</button><button class="btn small ${V.subMode === 'expansion' ? 'kom' : 'ghost'}" data-setsub="expansion">Expansion</button></div>` : '';
    const startBtn = host ? `<button class="btn block" data-act="start" ${ok ? '' : 'disabled'}>${t('start')}</button><p class="type muted center" style="margin:6px 0 0;font-size:13px">${t('needPlayers', { min: minP, max: maxP, n })}</p>` : `<p class="type center">${t('waitingHost')}</p>`;
    const list = `<div class="panel"><div class="panel-title">${t('players')} · ${n}/${maxP}</div>
      <p class="type muted" style="font-size:12px;margin:0 0 8px">${t('seatOrder')}</p>${playerList(host)}
      ${host && n > 1 ? `<button class="btn ghost small" data-act="shuffleSeats" style="margin-top:10px">${t('shuffleSeats')}</button>` : ''}</div>`;
    if (V.isBoard) {
      return `<div class="board-lobby"><div class="stack"><h2 class="deco" style="font-size:44px">${t('lobby')} · ${V.subMode === 'expansion' ? 'Expansion' : 'Classic'}</h2>${modeSwitch}${list}${roleSetupBox(n)}${startBtn}</div>
        <div class="panel framed">${qrBlock(true)}</div></div>`;
    }
    return `<div class="lobby-grid">
      <h2 class="deco" style="font-size:36px">${t('lobby')} (${V.subMode === 'expansion' ? 'Expansion' : 'Classic'})</h2>
      ${modeSwitch}${list}${roleSetupBox(n)}${startBtn}
      <div class="panel framed">${qrBlock(false)}</div>
      <div class="row"><button class="btn ghost small" data-act="rules">${t('rulesShort')}</button><button class="btn ghost small" data-act="leave">${t('leave')}</button></div>
    </div>`;
  }

  /* ---------------------------------------------------------------- game: status */
  function statusLine() {
    const g = V.game; const p = nm(g.presidentId); const c = nm(g.nominee || g.chancellor);
    switch (g.phase) {
      case 'roles': return [t('st_roles'), t('readyCount', { r: g.ready.length, n: g.n })];
      case 'nominate': return [t('st_nominate', { p }), t('discuss')];
      case 'vote': return [t('st_vote', { p, c }), t('votedCount', { v: g.voted.length, n: aliveCount() })];
      case 'legPres': return [t('st_legPres', { p: nm(g.president) }), t('noTalk')];
      case 'legChanc': return [t('st_legChanc', { c: nm(g.chancellor) }), t('noTalk')];
      case 'veto': return [t('st_veto', { p: nm(g.president), c: nm(g.chancellor) }), ''];
      case 'act': {
        const pd = g.pending; if (!pd) return ['', ''];
        const a = pd.actor ? nm(pd.actor) : '';
        if (pd.kind === 'fistVote') return [t('st_fistVote', { v: pd.fistVoted.length, n: aliveCount() }), ''];
        if (pd.kind === 'kill') return [t('st_kill', { a }), t(pd.pub.by === 'chancellor' ? 'pw_chancKill' : 'pw_presKill')];
        return [t('st_' + pd.kind, { a }), ''];
      }
      default: return ['', ''];
    }
  }
  function statusBar() {
    const [a, b] = statusLine();
    const force = V.isHost && V.game.phase === 'roles' ? `<button class="btn ghost small" data-act="force">${t('forceContinue')}</button>` : '';
    return `<div class="status"><div>${a}${b ? `<small>${b}</small>` : ''}</div><div class="stack" style="gap:6px;align-items:flex-end"><span class="rnd">${t('round', { n: V.game.round })}</span>${force}</div></div>`;
  }

  /* ---------------------------------------------------------------- game: boards */
  function slotLabel(pw, track) {
    if (pw === 'win') return t('winSlot');
    if (!pw) return '';
    if (V.subMode !== 'expansion' && pw === 'presKill') return t('pwBase_presKill');
    return t('pw_' + pw);
  }
  function boardHtml(track, compact) {
    const g = V.game; const b = g.boards[track]; if (!b) return '';
    const filled = g.enactedCards.filter((e) => e.track === track);
    const count = g.tracks[track];
    const winIcon = { L: ICON.dove, F: ICON.skull, K: ICON.star }[track];
    let slots = '';
    b.forEach((pw, i) => {
      const isWin = pw === 'win';
      const danger = track === 'F' && i >= (g.boards.hitlerZone || 3) && !isWin;
      const veto = track === 'F' && i === g.boards.vetoAt - 1;
      const card = i < count ? (filled[i] ? filled[i].card : track) : null;
      const icon = isWin ? winIcon : pw ? ICON[pw] || '' : '';
      slots += `<div class="slot ${danger ? 'danger' : ''} ${isWin ? 'win' : ''} ${i === count ? 'next' : ''}">
        ${card ? tile(card, card !== track ? 'foreign' : '') : `${icon}<span>${slotLabel(pw, track)}${veto ? `<br><b>${t('vetoHere')}</b>` : ''}</span>`}
        <em class="sn">${i + 1}</em></div>`;
    });
    const notes = [];
    if (track === 'F' && count >= (g.boards.hitlerZone || 3)) notes.push(`<span class="hz-note">⚠ ${t('hitlerZone')}</span>`);
    if (track === 'K' && g.noGovKill) notes.push(`<span class="hz-note kom">⛨ ${t('noGovKillOn')}</span>`);
    return `<div class="track ${track} ${compact ? 'compact' : ''}"><div class="track-head"><h3>${t('track_' + track)}</h3><span>${count} / ${b.length}</span></div>
      <div class="slots" style="grid-template-columns:repeat(${b.length},1fr)">${slots}</div>${notes.join(' ')}</div>`;
  }
  function boardsHtml(compact) {
    const g = V.game;
    return `<div class="tracks">${boardHtml('L', compact)}${boardHtml('F', compact)}${g.boards.K ? boardHtml('K', compact) : ''}</div>`;
  }
  function deckWidget() {
    const g = V.game;
    const stack = (n, cls) => { let s = ''; const k = Math.min(10, Math.ceil(n / 2)); for (let i = 0; i < k; i++) s += `<i style="--i:${i}"></i>`; return `<div class="pile-stack ${cls}">${s}<b>${n}</b></div>`; };
    const totalStart = Object.values(g.totals).reduce((a, b) => a + b, 0);
    const rem = Object.entries(g.remaining).filter(([c]) => g.totals[c]);
    const remSum = rem.reduce((a, [, n]) => a + n, 0) || 1;
    const bar = rem.map(([c, n]) => `<span class="seg ${c}" style="flex:${n}" title="${t('policy' + c)}: ${n}">${n}</span>`).join('');
    const pips = [1, 2, 3].map((i) => `<span class="pip ${i <= g.tracker ? 'on' : ''} ${i === 3 ? 'last' : ''}">${i === 3 ? '!' : i}</span>`).join('');
    const shuffleInfo = g.reshuffles ? `${t('reshuffled', { n: g.reshuffles })} · ${t('lastShuffle', { r: g.lastReshuffleRound })}` : t('neverShuffled');
    return `<div class="deckbox panel">
      <div class="tracker">${t('electionTracker')} ${pips} <span class="type muted">→ ${t('chaos')}</span></div>
      <div class="piles2">
        <div class="pile2"><span class="lab">${t('drawPile')}</span>${stack(g.deckCount, 'draw')}</div>
        <div class="pile2"><span class="lab">${t('discardPile')}</span>${stack(g.discardCount, 'disc')}</div>
        <div class="shuf ${g.reshuffles ? 'on' : ''}" data-key="${g.reshuffles}">${ICON.shuffle}<span>${shuffleInfo}</span><small>${t('shuffleRule')}</small></div>
      </div>
      <div class="comp"><span class="lab">${t('inPlay')} (${remSum}/${totalStart})</span><div class="compbar">${bar}</div>
        <div class="complegend">${rem.map(([c, n]) => `<span>${chip(c)} ${t('policy' + c)}: <b>${n}</b> / ${g.totals[c]}</span>`).join('')}</div></div>
      ${emergencyInfo()}
    </div>`;
  }
  function emergencyInfo() {
    const g = V.game; if (!g.emergency || (!g.emergency.A48 && !g.emergency.EA && g.n < 14)) return '';
    return `<div class="em-info"><b>${t('emTitle')}:</b> ${t('em_A48')} ${g.emergency.A48} · ${t('em_EA')} ${g.emergency.EA}</div>`;
  }

  /* ---------------------------------------------------------------- game: seats */
  function seats() {
    const g = V.game; const ended = g.phase === 'ended'; const ac = aliveCount();
    const pd = g.pending;
    return `<div class="seats">${V.players.map((p, idx) => {
      const b = [];
      if (g.president === p.id) b.push(`<span class="badge P">${t('president')}</span>`);
      else if (g.presidentId === p.id && !ended && !g.president) b.push(`<span class="badge P cand">${t('president')}?</span>`);
      if (g.chancellor === p.id) b.push(`<span class="badge C">${t('chancellor')}</span>`);
      else if (g.nominee === p.id && !g.chancellor) b.push(`<span class="badge C cand">${t('chancellor')}?</span>`);
      if (g.dictator === p.id) b.push(`<span class="badge D">${t('dictator')}</span>`);
      if (!ended && g.phase === 'nominate' && p.alive && p.id !== g.presidentId && !g.eligible.includes(p.id)) b.push(`<span class="badge">${t('termLimited')}</span>`);
      if (g.notHitler.includes(p.id)) b.push(`<span class="badge nh">${t('notHitler')}</span>`);
      if (g.investigated.includes(p.id)) b.push(`<span class="badge">${t('investigatedMark')}</span>`);
      if (g.revealed[p.id]) b.push(`<span class="badge k-${g.revealed[p.id]}">${t(g.revealed[p.id])}</span>`);
      if (g.marks.includes(p.id) && p.alive) b.push(`<span class="badge mk">${t('marked')}</span>`);
      if (!p.alive) b.push(`<span class="badge">☠ ${t('dead')}</span>`);
      if (ended && g.roles) { const r = g.roles[p.id]; b.push(`<span class="badge k-${r.role}">${t(r.role)}${r.orig !== r.role ? ` (${t(r.orig)})` : ''}</span>`); if (g.winners.includes(p.id)) b.push('<span class="badge win">★</span>'); }
      const voted = (g.phase === 'vote' && g.voted.includes(p.id)) || (pd && pd.kind === 'fistVote' && pd.fistVoted.includes(p.id));
      const active = pd && pd.actor === p.id;
      return `<div class="seat ${V.me && p.id === V.me.id ? 'me' : ''} ${p.alive ? '' : 'dead'} ${active ? 'active' : ''}">
        <span class="seatno">${idx + 1}</span>${p.online ? '' : `<span class="dot off"></span>`}${voted ? '<span class="voted">✓</span>' : ''}
        <span class="nm">${esc(p.name)}</span><span class="badges">${b.join('')}</span></div>`;
    }).join('')}</div>`;
  }

  /* ---------------------------------------------------------------- game: chat & log */
  function chatParams(p) {
    const o = {};
    for (const [k, x] of Object.entries(p || {})) {
      if (k === 'card') o[k] = lang === 'cs' ? t('policy' + x).toLowerCase() : t('policy' + x).toLowerCase();
      else if (k === 'track') o[k] = x ? '(' + t('onTrack', { track: t('track_' + x) }) + ')' : '';
      else if (k === 'role') o[k] = t(x);
      else if (k === 'reason') o[k] = t('r_' + x);
      else if (k === 'mode') o[k] = x;
      else o[k] = esc(x);
    }
    if (p && p.card && ['A48', 'EA'].includes(p.card)) o.card = t('em_' + p.card);
    return o;
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function chatLog() {
    const list = ui.chatFilter === 'msg' ? V.chat.filter((m) => !m.sys) : V.chat;
    return `<div class="chat-log" id="chatLog">${list.map((m) => m.sys
      ? `<div class="m sys ${m.cls || ''}">${cap(t(m.sys, chatParams(m.params)))}</div>`
      : `<div class="m"><b>${nm(m.pid)}:</b> ${esc(m.text)}</div>`).join('')}</div>`;
  }
  function chatBox() {
    const me = V.me && pl(V.me.id);
    const canTalk = me && (V.status !== 'playing' || me.alive);
    return `<div class="chat-head"><span class="panel-title" style="flex:1;margin:0">${t('chat')}</span>
      <div class="seg mini"><button class="${ui.chatFilter === 'all' ? 'on' : ''}" data-filter="all">${t('allLog')}</button><button class="${ui.chatFilter === 'msg' ? 'on' : ''}" data-filter="msg">${t('onlyMessages')}</button></div></div>`
      + chatLog() + (canTalk ? `<form class="chat-form" id="chatForm"><input id="chatIn" maxlength="300" autocomplete="off" placeholder="${t('chatPh')}"><button class="btn small">${t('send')}</button></form>` : '');
  }

  /* ---------------------------------------------------------------- game: action panel */
  const choiceBtns = (ids, attr, selected) => `<div class="choices">${ids.map((id) => `<button class="choice ${selected && selected.includes(id) ? 'sel' : ''}" data-${attr}="${id}">${nm(id)}</button>`).join('')}</div>`;
  function taskHtml(task, me) {
    const g = V.game; const d = task.data || {};
    const ts = task.targets || [];
    switch (task.kind) {
      case 'investigate': return `<h2>${t('pw_investigate')}</h2><p class="sub">${t('t_investigate')}</p>${choiceBtns(ts, 'target')}`;
      case 'special': return `<h2>${t('pw_special')}</h2><p class="sub">${t('t_special')}</p>${choiceBtns(ts, 'target')}`;
      case 'kill': return `<h2>${t(d.optional ? 'pw_' + (g.pending && g.pending.pub.by === 'chancellor' ? 'chancKill' : 'presKill') : 'pwBase_presKill')}</h2><p class="sub">${t(d.optional ? 't_killOpt' : 't_kill')}</p>${choiceBtns(ts, 'target')}${d.optional ? `<button class="btn ghost block" style="margin-top:12px" data-skip="1">${t('skip')}</button>` : ''}`;
      case 'smuggler': return `<h2>${t('smuggler')}</h2><p class="sub">${t('t_smuggler')}</p>${choiceBtns(ts, 'target')}<button class="btn ghost block" style="margin-top:12px" data-skip="1">${t('skip')}</button>`;
      case 'grandma': return `<h2>${t('grandma')}</h2><p class="sub">${t('t_grandma')}</p>${choiceBtns(ts, 'target')}`;
      case 'showParty':
        if (d.options.length === 1) return `<h2>${t('pw_investigate')}</h2><p class="sub">${t('t_showParty')}</p><button class="btn block dark" data-value="${d.options[0]}">${t('t_giveCard')}</button>`;
        return `<h2>${t('pw_investigate')}</h2><p class="sub">${t('t_showParty')} ${t('t_showPartyChoose')}</p><div class="party-pick">${d.options.map((o) => `<button class="pp" data-value="${o}">${partyCard(o)}</button>`).join('')}</div>`;
      case 'seeResult': return `<h2>${t('t_seeResult')}</h2><p class="sub">${t('isMember', { name: `<b>${nm(d.target)}</b>` })}</p><div class="result-card">${partyCard(d.party)}</div><p class="sub">${t('youCanLie')}</p><button class="btn block dark" data-done="1">${t('done')}</button>`;
      case 'peek': return `<h2>${t('pw_peek')}</h2><p class="sub">${t('t_peek')}</p><div class="hand">${d.cards.map((c) => `<div>${tile(c, 'static')}</div>`).join('')}</div><button class="btn block dark" data-done="1">${t('done')}</button>`;
      case 'viewDiscard': return `<h2>${t('pw_viewDiscard')}</h2><p class="sub">${t('t_viewDiscard')}</p>${d.card ? `<div class="hand one"><div>${tile(d.card, 'static')}</div></div>` : `<p class="sub">${t('emptyDiscard')}</p>`}<button class="btn block dark" data-done="1">${t('done')}</button>`;
      case 'lib1': return `<h2>${t('pw_lib1')}</h2><p class="sub">${t('t_lib1')}</p><div class="row"><button class="btn" data-value="yes">${t('yes')}</button><button class="btn ghost" data-value="no">${t('no')}</button></div>`;
      case 'lib2': return `<h2>${t('pw_lib2')}</h2><p class="sub">${t('t_lib2')}</p><div class="hand two">${d.cards.map((c, i) => `<div data-sel="${i}">${tile(c, ui.sel === i ? 'sel' : '')}</div>`).join('')}</div><button class="btn block" data-value-sel="1" ${ui.sel === null ? 'disabled' : ''}>${t('enactIt')}</button>`;
      case 'anTrack': return `<h2>${t('policyA')}</h2><p class="sub">${t('t_anTrack')}</p><div class="row">${['L', 'F', 'K'].map((x) => `<button class="btn trackbtn ${x}" data-value="${x}">${t('track_' + x)}</button>`).join('')}</div>`;
      case 'lib3': return `<h2>${t('pw_lib3')}</h2><p class="sub">${t('t_lib3')}</p>${choiceBtns(ts, 'target')}`;
      case 'lib3answer': return `<h2>${t('pw_lib3')}</h2><p class="sub">${t('t_lib3answer')}</p><div class="row"><button class="btn" data-value="reveal">${t('reveal')}</button><button class="btn dark" data-value="deny">${t('deny')}</button></div>`;
      case 'lib4': return `<h2>${t('pw_lib4')}</h2><p class="sub">${t('t_lib4')}</p>${choiceBtns(ts, 'target')}`;
      case 'lib4kill': return `<h2>${t('pw_lib4')}</h2><p class="sub">${t('t_lib4kill', { name: `<b>${nm(d.target)}</b>` })}</p><div class="row"><button class="btn" data-value="yes">${t('yes')}</button><button class="btn ghost" data-value="no">${t('no')}</button></div>`;
      case 'kom2': {
        const opts = ['top', 'shuffle', 'bottom'];
        const lab = { top: 'toTop', shuffle: 'toShuffle', bottom: 'toBottom' };
        const valid = opts.every((o) => ui.kom2.filter((x) => x === o).length === 1);
        return `<h2>${t('pw_kom2')}</h2><p class="sub">${t('t_kom2')}</p><div class="hand">${d.cards.map((c, i) => `<div class="k2">${tile(c, 'static')}<div class="k2b">${opts.map((o) => `<button class="${ui.kom2[i] === o ? 'on' : ''}" data-k2="${i}:${o}">${t(lab[o])}</button>`).join('')}</div></div>`).join('')}</div>
          <button class="btn block" data-k2go="1" ${valid ? '' : 'disabled'}>${t('confirm')}</button>`;
      }
      case 'kom3': return `<h2>${t('pw_kom3')}</h2><p class="sub">${t('t_kom3')}</p>${d.lastFail ? `<div class="error">${t('convertFail', { name: nm(d.lastFail) })}</div>` : ''}${choiceBtns(ts, 'target')}`;
      case 'kom4': return `<h2>${t('pw_kom4')}</h2><p class="sub">${t('t_kom4')}</p>${choiceBtns(ts, 'target')}`;
      case 'kom4exec': return `<h2>${t('pw_kom4')}</h2><p class="sub">${t('t_kom4exec')}</p>${choiceBtns(ts, 'target')}`;
      case 'anBonus': return `<h2>${t('policyA')}</h2><p class="sub">${t('t_anBonus')}</p><div class="stack"><button class="btn dark" data-value="roshambo">${t('roshambo')}</button><button class="btn" data-value="fist">${t('fist')}</button><button class="btn ghost" data-value="none">${t('nothing')}</button></div>`;
      case 'roshambo': case 'fistPick':
        return `<h2>${t(task.kind === 'roshambo' ? 'roshambo' : 'fist')}</h2><p class="sub">${t(task.kind === 'roshambo' ? 't_roshambo' : 't_fistPick')}</p>${choiceBtns(ts, 'multi', ui.multi)}
          <button class="btn block" style="margin-top:12px" data-multigo="1" ${ui.multi.length === 2 ? '' : 'disabled'}>${t('confirm')}</button>`;
      case 'fistVote': {
        const [a, b] = d.pair;
        if (task.myVote) return `<h2>${t('fist')}</h2><p class="sub">${t('youVotedFor', { name: nm(task.myVote) })}</p>`;
        return `<h2>${t('fist')}</h2><p class="sub">${t('t_fistVote', { a: nm(a), b: nm(b) })}</p>${choiceBtns(d.pair, 'target')}`;
      }
    }
    return '';
  }
  function emergencyPanel(me) {
    const g = V.game;
    if (V.subMode !== 'expansion' || !g.emergency) return '';
    const pr = V.private;
    const card = g.president === me.id ? 'A48' : g.chancellor === me.id ? 'EA' : null;
    if (!card || !['legPres', 'legChanc', 'veto', 'act'].includes(g.phase)) return '';
    if (pr.emTop1) return `<div class="panel em"><h3>${t('emTitle')}</h3><p class="sub">${t('emTop1')}</p><div class="hand one"><div>${tile(pr.emTop1, 'static')}</div></div>
      <div class="row"><button class="btn dark small" data-em="top1Decide" data-discard="1">${t('emDiscardIt')}</button><button class="btn ghost small" data-em="top1Decide" data-discard="0">${t('emKeepIt')}</button></div></div>`;
    const left = g.emergency[card]; if (!left) return '';
    const powers = ['top1', 'top3'];
    if (g.tracks.F < 3) powers.push('mark');
    if (card === 'A48' && g.marks.length) powers.push('pardon');
    if (card === 'EA' && g.phase === 'legChanc' && pr.presDiscarded) powers.push('takeDiscard');
    const others = V.players.filter((p) => p.alive && p.id !== me.id);
    const opt = (list) => `<select data-emsel="1"><option value="">${t('emPick')}</option>${list.map((p) => `<option value="${p.id}" ${ui.emTarget === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
    return `<details class="panel em"><summary><b>${t(card === 'A48' ? 'emA48' : 'emEA')}</b> · ${t('emLeft', { n: left })}</summary><div class="stack" style="margin-top:10px">
      ${powers.map((pw) => {
        const needT = pw === 'mark' || pw === 'pardon';
        const list = pw === 'pardon' ? V.players.filter((p) => g.marks.includes(p.id)) : others;
        return `<div class="em-row"><span>${t('em_' + pw)}</span>${needT ? opt(list) : ''}<button class="btn small" data-em="${pw}" data-card="${card}">${t('emUse')}</button></div>`;
      }).join('')}</div></details>`;
  }
  function actionPanel() {
    const g = V.game, pr = V.private, me = V.me && pl(V.me.id);
    if (!pr || !me) return '';
    if (!me.alive && !(pr.task && pr.task.kind === 'fistVote')) return `<div class="panel action"><p class="sub" style="margin:0">☠ ${t('deadInfo')}</p></div>`;
    const isP = me.id === g.presidentId;
    let mine = false, h = '';
    const wait = (id) => `<p class="sub">${t('waitFor', { p: nm(id) })}</p>`;
    switch (g.phase) {
      case 'roles': {
        const ready = g.ready.includes(me.id);
        if (pr.role === 'kitten' && pr.kittenDone === false) {
          mine = true;
          const others = V.players.filter((p) => p.id !== me.id).map((p) => p.id);
          h = `<h2>${t('kitten')}</h2><p class="sub">${t('t_kitten')}</p>${choiceBtns(others, 'multi', ui.multi)}
            <div class="row" style="margin-top:12px"><button class="btn dark" data-act="role">${t('myRole')}</button><button class="btn" data-kitten="1" ${ui.multi.length === 2 ? '' : 'disabled'}>${t('kittenAsk')}</button></div>`;
        } else {
          mine = !ready;
          h = `<h2>${t('secretRole')}</h2><p class="sub">${t('tapReveal')}</p>
            <div class="row"><button class="btn dark" data-act="role">${t('myRole')}</button>
            <button class="btn" data-act="ack" ${ready ? 'disabled' : ''}>${ready ? '✓ ' : ''}${t('imReady')}</button></div>`;
        }
        break;
      }
      case 'nominate':
        if (isP) {
          mine = true;
          const others = V.players.filter((p) => p.alive && p.id !== me.id);
          h = `<h2>${t('chooseChancellor')}</h2><p class="sub">${t('discuss')}</p><div class="choices">${others.map((p) => `<button class="choice" data-nom="${p.id}" ${g.eligible.includes(p.id) ? '' : 'disabled'}>${esc(p.name)}</button>`).join('')}</div>`;
        } else h = `<h2>${t('presCand')}: ${nm(g.presidentId)}</h2>${wait(g.presidentId)}`;
        break;
      case 'vote': {
        const mv = pr.myVote; mine = mv === null;
        h = `<h2>${t('voteOn')}</h2><p class="sub">${t('president')}: <b>${nm(g.presidentId)}</b> · ${t('chancellor')}: <b>${nm(g.nominee)}</b><br>${mv === null ? t('discuss') : t('youVoted', { v: t(mv ? 'ja' : 'nein') })}</p>
          <div class="ballots"><button class="ballot ja ${mv === true ? 'sel' : ''}" data-vote="1">${t('ja')}</button><button class="ballot nein ${mv === false ? 'sel' : ''}" data-vote="0">${t('nein')}</button></div>`;
        break;
      }
      case 'legPres':
        if (me.id === g.president && pr.hand) {
          mine = true;
          h = `<h2>${t('discardOne')}</h2><p class="sub">${t('noTalk')}</p><div class="hand discard">${pr.hand.map((c, i) => `<div data-sel="${i}">${tile(c, ui.sel === i ? 'sel' : '')}</div>`).join('')}</div>
            <button class="btn block dark" data-act="discard" ${ui.sel === null ? 'disabled' : ''}>${t('discardIt')}</button>`;
        } else h = `<h2>${t('president')}: ${nm(g.president)}</h2><p class="sub">${t('noTalk')}</p>`;
        break;
      case 'legChanc':
        if (me.id === g.chancellor && pr.hand) {
          mine = true;
          h = `<h2>${t('enactOne')}</h2><p class="sub">${t('noTalk')}</p><div class="hand two">${pr.hand.map((c, i) => `<div data-sel="${i}">${tile(c, ui.sel === i ? 'sel' : '')}</div>`).join('')}</div>
            <button class="btn block" data-act="enact" ${ui.sel === null ? 'disabled' : ''}>${t('enactIt')}</button>
            ${g.vetoUnlocked && !g.vetoRefused ? `<button class="btn block ghost" style="margin-top:12px" data-act="veto">${t('requestVeto')}</button>` : ''}`;
        } else h = `<h2>${t('chancellor')}: ${nm(g.chancellor)}</h2><p class="sub">${t('noTalk')}</p>`;
        break;
      case 'veto':
        if (me.id === g.president) {
          mine = true;
          h = `<h2>${t('requestVeto')}</h2><p class="sub">${t('vetoAsk')}</p><div class="hand two">${(pr.hand || []).map((c) => `<div>${tile(c, 'static')}</div>`).join('')}</div>
            <div class="row"><button class="btn" data-veto="1">${t('vetoAgree')}</button><button class="btn ghost" data-veto="0">${t('vetoRefuse')}</button></div>`;
        } else h = wait(g.president);
        break;
      case 'act': {
        if (pr.task) { mine = !(pr.task.kind === 'fistVote' && pr.task.myVote); h = taskHtml(pr.task, me); }
        else { const [a, b] = statusLine(); h = `<h2>${a}</h2>${b ? `<p class="sub">${b}</p>` : ''}`; }
        break;
      }
    }
    return `<div class="panel action ${mine ? 'mine' : ''}">${mine ? `<span class="your-turn">${t('yourTurn')}</span>` : ''}${h}</div>${emergencyPanel(me)}`;
  }

  function endBanner() {
    const g = V.game;
    const winners = g.winners.map((id) => nm(id)).join(', ');
    return `<div class="end-banner ${g.winner}">
      <h1>${t('win_' + g.winner)}</h1><p>${t('r_' + g.reason)}</p>${winners ? `<p class="wl">${t('winnersAre')} ${winners}</p>` : ''}</div>
      ${V.isHost ? `<button class="btn block dark" data-act="newGame">${t('newGame')}</button>` : `<p class="type muted center">${t('waitingNewGame')}</p>`}`;
  }

  function gameScreen() {
    const g = V.game; const ended = g.phase === 'ended';
    const head = ended ? endBanner() : statusBar();
    const tools = `<div class="row tools">${V.private && !ended && g.phase !== 'roles' ? `<button class="btn dark small" data-act="role">${t('myRole')}</button>` : ''}${V.private && ended ? `<button class="btn dark small" data-act="role">${t('myRole')}</button>` : ''}<button class="btn ghost small" data-act="rules">${t('rulesShort')}</button></div>`;
    const chat = `<div class="panel chatpanel">${chatBox()}</div>`;
    if (V.isBoard) {
      return `<div class="game"><div class="mainc">${head}${boardsHtml()}${seats()}</div><div class="side">${deckWidget()}${chat}</div></div>`;
    }
    return `<div class="game">${head}${ended ? '' : actionPanel()}${tools}${ended ? '' : seats()}${boardsHtml()}${deckWidget()}${ended ? seats() : ''}${chat}</div>`;
  }

  function render() {
    document.documentElement.lang = lang;
    document.querySelectorAll('.lang button').forEach((b) => b.classList.toggle('on', b.dataset.lang === lang));
    const chipEl = $('#codeChip'); chipEl.hidden = !(V && session); if (V) chipEl.textContent = V.code;
    const ex = $('#exitBtn'); ex.hidden = !session; ex.textContent = t('exit');
    const focused = document.activeElement && document.activeElement.id === 'chatIn';
    const draft = focused || $('#chatIn') ? ($('#chatIn') || {}).value : '';
    let html;
    if (screen === 'room') {
      if (!V) html = `<p class="type center" style="margin-top:40px">${t('reconnecting')}</p>`;
      else if (V.status === 'lobby') html = lobbyScreen();
      else html = gameScreen();
    } else if (screen === 'create') html = createScreen();
    else if (screen === 'join') html = joinScreen();
    else html = homeScreen();
    main.className = V && screen === 'room' && V.isBoard ? 'wide board-screen' : '';
    main.innerHTML = html;
    const ci = $('#chatIn');
    if (ci && draft) ci.value = draft;
    if (ci && focused) ci.focus();
    const log = $('#chatLog'); if (log && ui.stick) log.scrollTop = log.scrollHeight;
    renderModal();
  }

  /* ---------------------------------------------------------------- events */
  document.querySelector('.lang').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    lang = b.dataset.lang; localStorage.setItem('sh_lang', lang); render();
  });
  $('#exitBtn').addEventListener('click', async () => {
    if (!session) return;
    if (!confirm(t('confirmLeave'))) return;
    if (V && V.status === 'lobby' && V.me) await act('leave');
    endSession();
  });
  $('#brand').addEventListener('click', (e) => { e.preventDefault(); if (!session) { screen = 'home'; ui.error = ''; render(); } });

  main.addEventListener('submit', (e) => {
    if (e.target.id === 'chatForm') {
      e.preventDefault(); const i = $('#chatIn'); const text = i.value.trim();
      if (text) { i.value = ''; ui.stick = true; act('chat', { text }); }
    }
  });
  main.addEventListener('input', (e) => {
    if (e.target.id === 'codeIn') { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); ui.joinCode = e.target.value; }
  });
  main.addEventListener('change', (e) => { if (e.target.dataset.emsel) ui.emTarget = e.target.value; });

  main.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-go],[data-mode],[data-submode],[data-setsub],[data-act],[data-kick],[data-move],[data-nom],[data-vote],[data-sel],[data-veto],[data-target],[data-value],[data-value-sel],[data-skip],[data-done],[data-multi],[data-multigo],[data-kitten],[data-k2],[data-k2go],[data-em],[data-filter]');
    if (!el) return;
    const d = el.dataset;
    if (d.go) { screen = d.go; ui.error = ''; render(); return; }
    if (d.mode) { ui.mode = d.mode; render(); return; }
    if (d.submode) { ui.subMode = d.submode; render(); return; }
    if (d.setsub) return act('setSubMode', { subMode: d.setsub });
    if (d.kick) return act('kick', { target: d.kick });
    if (d.move) return act('movePlayer', { target: d.move, dir: +d.dir });
    if (d.nom) return act('nominate', { target: d.nom });
    if (d.vote) return act('vote', { ja: d.vote === '1' });
    if (d.filter) { ui.chatFilter = d.filter; localStorage.setItem('sh_chatFilter', d.filter); ui.stick = true; render(); return; }
    if (d.sel !== undefined) { ui.sel = ui.sel === +d.sel ? null : +d.sel; render(); return; }
    if (d.veto) return act('vetoAnswer', { agree: d.veto === '1' });
    if (d.target) return resolve({ target: d.target });
    if (d.skip) return resolve({ skip: true });
    if (d.done) return resolve({});
    if (d.valueSel) { if (ui.sel !== null) { const v = ui.sel; ui.sel = null; resolve({ value: v }); } return; }
    if (d.value !== undefined) return resolve({ value: d.value });
    if (d.multi) {
      const i = ui.multi.indexOf(d.multi);
      if (i >= 0) ui.multi.splice(i, 1); else { ui.multi.push(d.multi); if (ui.multi.length > 2) ui.multi.shift(); }
      render(); return;
    }
    if (d.multigo) { if (ui.multi.length === 2) { const [a, b] = ui.multi; ui.multi = []; resolve({ a, b }); } return; }
    if (d.kitten) { if (ui.multi.length === 2) { const [a, b] = ui.multi; ui.multi = []; act('kitten', { a, b }); } return; }
    if (d.k2) { const [i, o] = d.k2.split(':'); ui.kom2 = ui.kom2.map((x) => (x === o ? null : x)); ui.kom2[+i] = o; render(); return; }
    if (d.k2go) return resolve({ value: ui.kom2 });
    if (d.em) {
      if (d.em === 'top1Decide') return act('emergency', { card: V.game.president === V.me.id ? 'A48' : 'EA', power: 'top1Decide', discard: d.discard === '1' });
      const row = el.closest('.em-row'); const sel = row && row.querySelector('select');
      const target = sel ? sel.value : undefined;
      if (sel && !target) { toast(t('emPick')); return; }
      ui.emTarget = '';
      return act('emergency', { card: d.card, power: d.em, target });
    }
    switch (d.act) {
      case 'create': {
        const name = ($('#nameIn') || {}).value || '';
        if (ui.mode === 'personal' && !name.trim()) { ui.error = t('e_nameRequired'); render(); return; }
        ui.busy = true; render();
        try {
          if (name) localStorage.setItem('sh_name', name.trim());
          const r = await post('/api/create', { mode: ui.mode, subMode: ui.subMode, name });
          saveSession({ code: r.code, token: r.token }); screen = 'room'; ui.error = ''; V = null; connect();
        } catch (err) { ui.error = errText(err); }
        ui.busy = false; render(); return;
      }
      case 'join': {
        const code = ($('#codeIn') ? $('#codeIn').value : ui.joinCode || '').trim().toUpperCase();
        const name = ($('#nameIn') ? $('#nameIn').value : '').trim();
        if (!code || code.length < 4) { ui.error = t('badCode'); render(); return; }
        if (!name) { ui.error = t('e_nameRequired'); render(); return; }
        ui.busy = true; render();
        try {
          localStorage.setItem('sh_name', name);
          const r = await post('/api/join', { code, name });
          saveSession({ code: r.code, token: r.token }); screen = 'room'; ui.error = ''; V = null; connect();
        } catch (err) { ui.error = errText(err); }
        ui.busy = false; render(); return;
      }
      case 'copy':
        try { await navigator.clipboard.writeText(joinUrl()); toast(t('copied')); } catch { toast(joinUrl(), 5000); }
        return;
      case 'start': return act('start');
      case 'shuffleSeats': return act('shuffleSeats');
      case 'leave': if (confirm(t('confirmLeave'))) { await act('leave'); endSession(); } return;
      case 'force': return act('forceContinue');
      case 'role': ui.roleOpen = true; ui.rulesOpen = false; ui.roleShown = false; renderModal(); return;
      case 'rules': ui.rulesOpen = true; ui.roleOpen = false; renderModal(); return;
      case 'ack': return act('ackRole');
      case 'discard': if (ui.sel !== null) { const i = ui.sel; ui.sel = null; act('presDiscard', { index: i }); } return;
      case 'enact': if (ui.sel !== null) { const i = ui.sel; ui.sel = null; act('chancEnact', { index: i }); } return;
      case 'veto': return act('vetoRequest');
      case 'newGame': return act('newGame');
    }
  });

  const params = new URLSearchParams(location.search);
  const joinParam = (params.get('join') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  if (joinParam) history.replaceState(null, '', '/');
  if (session && (!joinParam || joinParam === session.code)) { screen = 'room'; connect(); }
  else if (joinParam) { ui.joinCode = joinParam; screen = 'join'; }
  render();
})();
