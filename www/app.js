/* No Brand Baseball - pitcher portal
   Pitchers: username = last name, password = first name (case-insensitive).
   Coaches: username (or email) + password (Coach sign in). A username maps to
   <username>@coaches.nobrandbaseball.app in Supabase; tools/provision_users.mjs creates those from COACH_LOGINS.
   Roster lives in roster.js and is refreshed from the live site on launch.
   Assessments + messages live in Supabase via backend.js (optional; see config.js). */
(function () {
  'use strict';

  var LIVE_ROSTER_URL = 'https://sicher19-dev.github.io/No-Brand-Baseball-App/roster.js';
  var STORE_KEY = 'nbb.session';
  var B = window.NBB_BACKEND;
  var PUSH = window.NBB_PUSH || null;
  var CFG = window.NBB_CONFIG || {};
  var COACH_LABEL = CFG.coachLabel || 'the coaches';

  var KIND_LABEL = {
    program: 'Throwing Program', hitting: 'Hitting Plan', pen: 'Bullpen Plan', scout: 'Scouting Reports', reverse: 'Reverse Reports', grades: 'Pitch Grades',
    picture: 'Full Picture', execution: 'Execution', player: 'Player Report',
    zone: 'Zone Usage', lab: 'Labs & Tools', snapshot: '2026 Season Snapshot'
  };
  var KIND_ORDER = ['program', 'hitting', 'pen', 'scout', 'reverse', 'grades', 'execution', 'picture', 'player', 'zone', 'snapshot', 'lab'];
  // A card marked "legacy" is a copy under an older group name, for phone builds that do not know the card's real group yet.
  function notLegacy(r) { return !r.legacy; }
  var KIND_ICO = {
    program: 'THR', hitting: 'HIT', pen: 'PEN', scout: 'SCT', reverse: 'REV', grades: 'GRD', picture: 'PIC', execution: 'EXE',
    player: 'PLR', zone: 'ZON', lab: 'LAB', snapshot: 'PDF'
  };

  var roster = window.NBB_ROSTER || { updated: '', pitchers: [] };
  // Players added from the coach view live in the backend, not in roster.js. The last list seen is kept on the
  // device so a player added that way still gets their page when the app opens with no connection.
  var ADDED_KEY = 'nbb.added';
  var added = [];
  try { added = JSON.parse(localStorage.getItem(ADDED_KEY) || '[]') || []; } catch (e) { added = []; }
  function mergeAdded() {
    var base = (roster.pitchers || []).filter(function (p) { return !p.added; });
    var have = {};
    base.forEach(function (p) { have[p.id] = true; });
    roster.pitchers = base.concat(added.filter(function (a) { return a && a.id && a.first && a.last && !have[a.id]; }).map(function (a) {
      return { id: a.id, first: a.first, last: a.last, org: a.org || '', level: a.level || '', role: a.role || '', hand: a.hand || '',
               reports: Array.isArray(a.reports) ? a.reports : [], added: true };
    }));
  }
  mergeAdded();
  var session = null;          // { kind: 'pitcher', id, backend: bool } | { kind: 'coach', name, email }
  var coachLoadedId = null;    // pitcher currently open in coach view

  var $ = function (id) { return document.getElementById(id); };
  var views = {
    login: $('view-login'), home: $('view-home'), report: $('view-report'),
    coach: $('view-coach'), coachPitcher: $('view-coach-pitcher')
  };

  function show(name) {
    Object.keys(views).forEach(function (k) { views[k].hidden = (k !== name); });
    window.scrollTo(0, 0);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    if (isNaN(d)) return iso;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function fmtWhen(iso) {
    var d = new Date(iso); if (isNaN(d)) return iso || '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' +
           d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  function fmtMB(b) { return b ? (Math.round(b / 104857.6) / 10) + ' MB' : ''; }
  function setStatus(id, text, kind) {
    var el = $(id); if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ''; el.className = 'status'; return; }
    el.hidden = false; el.textContent = text; el.className = 'status ' + (kind || '');
  }

  // ---------- roster ----------
  var refreshing = null, refreshingAll = null;
  // The newest player list: roster.js from the website, plus the players added from the coach view.
  function refreshRoster() {
    if (refreshingAll) return refreshingAll;
    refreshingAll = Promise.all([refreshRosterFile(), refreshAdded()]).then(function (r) {
      refreshingAll = null;
      mergeAdded();
      return !!(r[0] || r[1]);
    });
    return refreshingAll;
  }
  function refreshAdded() {
    if (!B || !B.enabled() || !B.listAddedPlayers) return Promise.resolve(false);
    var wait = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 6000); });
    return Promise.race([B.listAddedPlayers().catch(function () { return null; }), wait]).then(function (rows) {
      if (!rows) return false;
      var next = JSON.stringify(rows);
      if (next === JSON.stringify(added)) return false;
      added = rows;
      try { localStorage.setItem(ADDED_KEY, next); } catch (e) {}
      return true;
    });
  }
  function refreshRosterFile() {
    if (refreshing) return refreshing;
    refreshing = new Promise(function (resolve) {
      var before = window.NBB_ROSTER;
      var s = document.createElement('script');
      var done = false;
      function finish(ok) {
        if (done) return; done = true;
        refreshing = null;
        if (s.parentNode) s.parentNode.removeChild(s);
        var live = window.NBB_ROSTER;
        if (ok && live && live !== before && live.pitchers && (live.updated || '') >= (roster.updated || '')) {
          roster = live; resolve(true);
        } else {
          window.NBB_ROSTER = before; resolve(false);
        }
      }
      s.src = LIVE_ROSTER_URL + '?t=' + Date.now();
      s.async = true;
      s.onload = function () { finish(true); };
      s.onerror = function () { finish(false); };
      setTimeout(function () { finish(false); }, 6000);
      document.head.appendChild(s);
    });
    return refreshing;
  }

  // Names compare without accents, capitals or extra spaces, so "Pena" matches "Peña".
  function nameKey(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function findPitcher(username, password) {
    var u = nameKey(username);
    var p = nameKey(password);
    var matches = roster.pitchers.filter(function (x) { return nameKey(x.username || x.last) === u; });
    for (var i = 0; i < matches.length; i++) {
      // auth: "password" = the pitcher has a real password that only the backend knows (nothing to compare here).
      if (matches[i].auth === 'password') return matches[i];
      var ok = [matches[i].first].concat(matches[i].aliases || []);
      for (var j = 0; j < ok.length; j++) if (nameKey(ok[j]) === p) return matches[i];
    }
    return null;
  }
  function pitcherById(id) {
    for (var i = 0; i < roster.pitchers.length; i++) if (roster.pitchers[i].id === id) return roster.pitchers[i];
    return null;
  }

  // ---------- session ----------
  function saveSession(s) { session = s; try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) {} }
  function loadSession() { try { session = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { session = null; } return session; }
  function clearSession() { session = null; try { localStorage.removeItem(STORE_KEY); } catch (e) {} }

  // =====================================================================
  // PITCHER HOME
  // =====================================================================
  function renderHome(p) {
    $('player-name').textContent = p.first + ' ' + p.last;
    var chips = [];
    if (p.org) chips.push('<span class="chip"><b>' + esc(p.org) + '</b></span>');
    if (p.level) chips.push('<span class="chip">' + esc(p.level) + '</span>');
    if (p.role) chips.push('<span class="chip">' + esc(p.role) + '</span>');
    if (p.hand) chips.push('<span class="chip">' + esc(p.hand) + '</span>');
    $('player-chips').innerHTML = chips.join('');

    var reports = (p.reports || []).filter(notLegacy);
    reports.sort(function (a, b) { return (b.updated || '').localeCompare(a.updated || ''); });
    reports = programCards(p.id).concat(reports);

    var hero = reports.filter(function (r) { return r.kind === 'scout'; })[0] || reports.filter(function (r) { return r.kind !== 'program'; })[0];
    $('hero').innerHTML = hero ?
      '<a class="hero" href="#/r/' + esc(hero.id) + '">' +
        '<div class="hero-kicker">' + (hero.kind === 'scout' ? 'Latest Scouting Report' : 'Latest Report') + '</div>' +
        '<div class="hero-title">' + esc(hero.title) + '</div>' +
        '<div class="hero-meta mono">Updated ' + esc(fmtDate(hero.updated)) + '</div>' +
        '<span class="hero-cta">Open report &rarr;</span>' +
      '</a>' : '';

    paintHomeGroups(reports);
    renderBioOffer();

    // Backend-powered sections
    var on = !!(session && session.backend);
    $('assess-disabled').hidden = on; $('assess-enabled').hidden = !on;
    renderDrills(on ? (roster.drills || []) : []);
    $('msg-disabled').hidden = on; $('msg-enabled').hidden = !on;
    $('assess-hint').textContent = B.MAX_HINT + ', under ' + B.MAX_MB + ' MB';
    $('msg-input').placeholder = 'Message ' + COACH_LABEL;
    if (on) { loadAssessments(p); loadThread(p); loadPrograms(p); }
  }

  // ---------- throwing programs ----------
  // PDFs a coach uploaded for this pitcher. They live in the backend, not the roster, and show as cards
  // next to the roster's reports. Card ids start with "prog-".
  var programsBy = {};         // pitcher id -> rows, newest first
  function programCards(pitcherId) {
    return (programsBy[pitcherId] || []).map(function (r) {
      return { id: 'prog-' + r.id, kind: 'program', title: r.title, updated: String(r.created_at || '').slice(0, 10) };
    });
  }
  async function loadPrograms(p) {
    try {
      var rows = await B.listPrograms(p.id);
      var changed = JSON.stringify(rows) !== JSON.stringify(programsBy[p.id] || []);
      programsBy[p.id] = rows;
      if (changed && session && session.kind === 'pitcher' && session.id === p.id && !views.home.hidden) paintHomeReports(p);
    } catch (e) { console.warn('programs', e && e.message); }
  }
  function paintHomeReports(p) {
    var reports = (p.reports || []).filter(notLegacy);
    reports.sort(function (a, b) { return (b.updated || '').localeCompare(a.updated || ''); });
    reports = programCards(p.id).concat(reports);
    paintHomeGroups(reports);
  }
  // Throwing program and bullpen plan sit above the assessment section, everything else below the messages.
  var TOP_KINDS = ['program', 'hitting', 'pen'];
  function paintHomeGroups(reports) {
    var href = function (r) { return '#/r/' + r.id; };
    var top = function (r) { return TOP_KINDS.indexOf(r.kind) > -1; };
    $('report-groups-top').innerHTML = reportGroupsHtml(reports.filter(top), href);
    $('report-groups').innerHTML = reportGroupsHtml(reports.filter(function (r) { return !top(r); }), href);
    $('empty').hidden = reports.length > 0;
  }
  async function openProgram(cardId, p, token) {
    $('viewer-title').textContent = 'Throwing Program';
    $('viewer-loading').hidden = false;
    show('report');
    try {
      var id = cardId.slice(5);
      var find = function () { return (programsBy[p.id] || []).filter(function (x) { return x.id === id; })[0]; };
      var row = find();
      if (!row) { programsBy[p.id] = await B.listPrograms(p.id); row = find(); }
      if (!row) throw new Error('gone');
      var url = await B.programUrl(row.storage_path);
      if (token !== viewerToken) return; // the user already went somewhere else
      showInViewer(row.title, 'pdfview.html#f=' + encodeURIComponent(url) + '&t=' + encodeURIComponent(row.title), url);
    } catch (e) {
      if (token !== viewerToken) return;
      alert('That throwing program could not be opened. Check your connection and try again.');
      location.hash = viewerBack;
    }
  }

  // ---------- assessment uploader ----------
  // One recorder, two homes: the pitcher's own page (ids assess-*) and the coach's in-person recorder on a
  // pitcher's coach page (ids cp-assess-*). opts: pitcher(), by(), uploading, done(p), after(p).
  function assessUploader(px, opts) {
    var pending = null;
    function id(s) { return px + s; }
    function choose(file) {
      if (!file) return;
      pending = file;
      var v = $(id('video'));
      try { v.src = URL.createObjectURL(file); } catch (e) {}
      $(id('meta')).textContent = (file.name || 'video') + ' · ' + fmtMB(file.size);
      $(id('preview')).hidden = false;
      setStatus(id('status'), '');
      if (file.size > B.MAX_BYTES) setStatus(id('status'), 'This video is ' + fmtMB(file.size) + '. Keep it under ' + B.MAX_MB + ' MB (' + B.MAX_HINT + ').', 'bad');
    }
    function cancel() {
      pending = null;
      $(id('preview')).hidden = true;
      $(id('video')).removeAttribute('src');
      $(id('note')).value = '';
      $(id('record')).value = ''; $(id('pick')).value = '';
    }
    async function send() {
      var p = opts.pitcher(); if (!pending || !p) return;
      var btn = $(id('send')); var label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Uploading…';
      setStatus(id('status'), opts.uploading, 'info');
      try {
        await B.uploadAssessment(p, pending, $(id('note')).value.trim(), opts.by(), opts.drill);
        setStatus(id('status'), opts.done(p), 'good');
        cancel();
        if (opts.after) opts.after(p);
      } catch (e) {
        setStatus(id('status'), 'Upload failed: ' + e.message, 'bad');
      }
      btn.disabled = false; btn.textContent = label;
    }
    $(id('record')).addEventListener('change', function (e) { choose(e.target.files && e.target.files[0]); });
    $(id('pick')).addEventListener('change', function (e) { choose(e.target.files && e.target.files[0]); });
    $(id('cancel')).addEventListener('click', cancel);
    $(id('send')).addEventListener('click', send);
    return { cancel: cancel };
  }
  function recordedBy(a) {
    return a.uploaded_by_role === 'coach' ? 'Recorded in person' + (a.uploaded_by_name ? ' by ' + a.uploaded_by_name : '') : '';
  }

  // ---------- drills: demo video + its own upload ----------
  // roster.drills = [{ id, title, cues, video }]. "video" is a file name in the private "drills" bucket, so only
  // signed-in players and coaches can watch it. Adding a drill is a roster change; it needs no app update.
  var drillsShown = '[]';
  function renderDrills(drills) {
    $('assess-other-title').hidden = !drills.length;
    var key = JSON.stringify(drills);
    if (key === drillsShown) return;   // a repaint must not wipe a video the player is about to send
    drillsShown = key;
    $('drill-list').innerHTML = drills.map(function (d, i) {
      var px = 'drill-' + i + '-';
      return '<div class="panel drill" data-i="' + i + '">' +
        '<div class="drill-title">' + esc(d.title) + '</div>' +
        (d.cues ? '<div class="panel-text">' + esc(d.cues) + '</div>' : '') +
        '<div class="row"><button class="btn-ghost js-demo" type="button">Watch how to do it</button></div>' +
        '<video class="cp-video js-demo-video" controls playsinline loop hidden></video>' +
        '<div class="panel-text muted drill-step">Then send us yours:</div>' +
        '<div class="row">' +
          '<label class="btn-primary btn-file">Record video<input type="file" accept="video/*" capture="environment" id="' + px + 'record" hidden></label>' +
          '<label class="btn-ghost btn-file">Choose from library<input type="file" accept="video/*" id="' + px + 'pick" hidden></label>' +
        '</div>' +
        '<div id="' + px + 'preview" hidden>' +
          '<video class="cp-video" id="' + px + 'video" controls playsinline muted></video>' +
          '<div class="meta mono" id="' + px + 'meta"></div>' +
          '<textarea id="' + px + 'note" rows="2" placeholder="Anything we should know? (optional)"></textarea>' +
          '<div class="row">' +
            '<button id="' + px + 'send" class="btn-primary" type="button">Send to No Brand</button>' +
            '<button id="' + px + 'cancel" class="btn-ghost" type="button">Cancel</button>' +
          '</div>' +
        '</div>' +
        '<div id="' + px + 'status" class="status" hidden></div>' +
      '</div>';
    }).join('');
    drills.forEach(function (d, i) {
      assessUploader('drill-' + i + '-', {
        pitcher: function () { return session && session.kind === 'pitcher' && pitcherById(session.id); },
        by: function () { return { role: 'pitcher' }; },
        drill: { id: d.id, title: d.title },
        uploading: 'Uploading. Keep the app open until it finishes.',
        done: function () { return 'Sent. The coaches will see it in their inbox.'; },
        after: loadAssessments
      });
    });
  }
  $('drill-list').addEventListener('click', async function (e) {
    if (!e.target.classList.contains('js-demo')) return;
    var box = e.target.closest('.drill'), i = box.getAttribute('data-i');
    var d = JSON.parse(drillsShown)[i], v = box.querySelector('.js-demo-video');
    e.target.disabled = true;
    try {
      v.src = await B.drillUrl(d.video);   // fresh link on every tap: private links run out after an hour
      v.hidden = false; v.play().catch(function () {});
      setStatus('drill-' + i + '-status', '');
    } catch (err) { setStatus('drill-' + i + '-status', 'The video did not load. Check your connection and try again.', 'bad'); }
    e.target.disabled = false;
  });
  function drillLine(a) { return a.drill_title ? '<div class="item-text"><b>' + esc(a.drill_title) + '</b></div>' : ''; }

  // ---------- assessments (pitcher) ----------
  async function loadAssessments(p) {
    try {
      var rows = await B.listAssessments(p.id);
      $('assess-count').textContent = rows.length || '';
      $('assess-list').innerHTML = rows.length ? rows.map(function (a) {
        return '<div class="item">' +
          '<div class="item-head"><span class="item-title">' + esc(fmtWhen(a.created_at)) + '</span>' +
          '<span class="badge ' + (a.reviewed_at ? 'good' : '') + '">' + (a.reviewed_at ? 'Reviewed' : (a.uploaded_by_role === 'coach' ? 'In person' : 'Received')) + '</span></div>' +
          drillLine(a) +
          (recordedBy(a) ? '<div class="item-meta">' + esc(recordedBy(a)) + '</div>' : '') +
          (a.note ? '<div class="item-text">' + esc(a.note) + '</div>' : '') +
          (a.coach_note ? '<div class="item-reply"><b>' + esc(COACH_LABEL) + ':</b> ' + esc(a.coach_note) + '</div>' : '') +
          '<div class="item-meta mono">' + esc(fmtMB(a.size_bytes)) + '</div>' +
        '</div>';
      }).join('') : '<div class="panel-text muted">No videos sent yet.</div>';
    } catch (e) {
      $('assess-list').innerHTML = '<div class="panel-text muted">Could not load assessments: ' + esc(e.message) + '</div>';
    }
  }

  // ---------- messages (pitcher) ----------
  function renderThread(el, msgs, myRole) {
    el.innerHTML = msgs.length ? msgs.map(function (m) {
      var mine = m.sender_role === myRole;
      var who = mine ? 'You' : (m.sender_name || (m.sender_role === 'coach' ? COACH_LABEL : 'Pitcher'));
      return '<div class="bubble ' + (mine ? 'me' : 'them') + '">' +
        '<div class="bubble-meta mono">' + esc(who) + ' · ' + esc(fmtWhen(m.created_at)) + '</div>' +
        '<div class="bubble-body">' + esc(m.body) + '</div></div>';
    }).join('') : '<div class="panel-text muted">No messages yet. Say hello.</div>';
    el.scrollTop = el.scrollHeight;
  }
  async function loadThread(p) {
    try {
      var msgs = await B.listMessages(p.id);
      renderThread($('msg-thread'), msgs, 'pitcher');
      $('msg-count').textContent = msgs.length || '';
      B.markRead(p.id, 'pitcher').catch(function () {});
    } catch (e) {
      $('msg-thread').innerHTML = '<div class="panel-text muted">Could not load messages: ' + esc(e.message) + '</div>';
    }
  }
  async function sendPitcherMessage(p) {
    var input = $('msg-input'); var body = input.value.trim(); if (!body) return;
    input.disabled = true;
    try {
      await B.sendMessage(p.id, body, 'pitcher', p.first + ' ' + p.last);
      input.value = '';
      await loadThread(p);
    } catch (e) { alert('Could not send: ' + e.message); }
    input.disabled = false;
  }

  // =====================================================================
  // REPORT VIEWER
  // =====================================================================
  // Report cards grouped by kind, shared by the pitcher's home page and the coach's view of a pitcher.
  // opens (coach only): item id -> row from report_opens, adds when the pitcher last opened each card.
  function openedText(o) {
    return o ? 'Opened ' + fmtWhen(o.last_opened_at) + (Number(o.open_count) > 1 ? ' (' + o.open_count + ' times)' : '') : 'Not opened yet';
  }
  function reportGroupsHtml(reports, hrefFor, opens) {
    var groups = {};
    reports.forEach(function (r) { (groups[r.kind] = groups[r.kind] || []).push(r); });
    var html = '';
    KIND_ORDER.forEach(function (k) {
      var list = groups[k]; if (!list || !list.length) return;
      html += '<section class="group"><div class="group-title"><span>' + esc(KIND_LABEL[k] || k) + '</span><span class="c">' + list.length + '</span></div>';
      list.forEach(function (r) {
        html += '<a class="card" href="' + esc(hrefFor(r)) + '">' +
          '<div class="card-ico">' + (KIND_ICO[r.kind] || 'RPT') + '</div>' +
          '<div class="card-body"><div class="card-title">' + esc(r.title) + '</div>' +
          '<div class="card-meta">' + esc(fmtDate(r.updated)) + (r.note ? ' &middot; ' + esc(r.note) : '') + '</div>' +
          (opens ? '<div class="card-meta' + (opens[r.id] ? ' opened' : '') + '">' + esc(openedText(opens[r.id])) + '</div>' : '') + '</div>' +
          '<div class="card-arrow">&#8250;</div></a>';
      });
      html += '</section>';
    });
    return html;
  }

  // Where the viewer's Back button goes: the pitcher's home, or the coach's page for that pitcher.
  var viewerBack = '#/home';
  var viewerToken = 0;         // bumped on every open, so a slow private link cannot land on a later screen
  function openReport(id, pitcherId) {
    var coach = !!(session && session.kind === 'coach');
    var p = coach ? pitcherById(pitcherId) : (session && session.kind === 'pitcher' && pitcherById(session.id));
    if (!p) { location.hash = coach ? '#/coach' : '#/login'; return; }
    viewerBack = coach ? '#/coach/' + encodeURIComponent(p.id) : '#/home';
    viewerToken++;
    var mine = !coach && session.backend;   // only the pitcher's own opens are counted, never a coach's
    if (id.indexOf('prog-') === 0) {
      if (mine) B.logOpen(id, ((programsBy[p.id] || []).filter(function (x) { return 'prog-' + x.id === id; })[0] || {}).title);
      openProgram(id, p, viewerToken); return;
    }
    var r = (p.reports || []).filter(function (x) { return x.id === id; })[0];
    if (!r) { location.hash = viewerBack; return; }
    if (mine) B.logOpen(r.id, r.title);
    showInViewer(r.title, r.url);
  }
  // Coach-wide libraries (roster.coachTools: MoCap library, grip library...) open in the same viewer.
  function openTool(id) {
    var t = (roster.coachTools || []).filter(function (x) { return x.id === id; })[0];
    if (!t) { location.hash = '#/coach'; return; }
    viewerBack = '#/coach';
    showInViewer(t.title, t.url);
  }
  function showInViewer(title, url, extUrl) {
    $('viewer-title').textContent = title;
    $('viewer-ext').href = extUrl || url;
    var frame = $('viewer-frame'); var loading = $('viewer-loading');
    loading.hidden = false;
    frame.onload = function () { loading.hidden = true; };
    // location.replace keeps the report out of the browser history, so Back is a single tap.
    try { frame.contentWindow.location.replace(url); } catch (e) { frame.src = url; }
    show('report');
  }

  // =====================================================================
  // COACH VIEW
  // =====================================================================
  async function renderCoach() {
    $('coach-name').textContent = session.name || 'Coach';
    renderBioOffer();
    var tools = (roster.coachTools || []).map(function (t) { return { id: t.id, kind: 'lab', title: t.title, updated: t.updated, note: t.note }; });
    $('coach-tools').innerHTML = tools.length ? reportGroupsHtml(tools, function (t) { return '#/coach/lib/' + encodeURIComponent(t.id); }) : '';
    setStatus('coach-status', 'Loading…', 'info');
    var overview = [];
    try { overview = await B.coachOverview(); setStatus('coach-status', ''); }
    catch (e) { setStatus('coach-status', 'Could not load activity: ' + e.message, 'bad'); }
    var byId = {};
    overview.forEach(function (o) { byId[o.pitcher_id] = o; });

    var all = roster.pitchers.filter(function (p) { return p.id !== 'demo'; });
    var attn = all.filter(function (p) { var o = byId[p.id]; return o && (Number(o.new_assessments) > 0 || Number(o.unread_messages) > 0); });
    attn.sort(function (a, b) { return String(byId[b.id].last_activity || '').localeCompare(String(byId[a.id].last_activity || '')); });

    function card(p) {
      var o = byId[p.id] || {};
      var badges = '';
      if (Number(o.new_assessments) > 0) badges += '<span class="badge">' + o.new_assessments + ' new video' + (o.new_assessments > 1 ? 's' : '') + '</span>';
      if (Number(o.unread_messages) > 0) badges += '<span class="badge gold">' + o.unread_messages + ' unread</span>';
      return '<a class="card" href="#/coach/' + esc(p.id) + '">' +
        '<div class="card-ico">' + esc((p.first[0] || '') + (p.last[0] || '')) + '</div>' +
        '<div class="card-body"><div class="card-title">' + esc(p.first + ' ' + p.last) + ' ' + badges + '</div>' +
        '<div class="card-meta">' + esc([p.org, p.level, p.role].filter(Boolean).join(' · ')) +
        (o.last_seen ? ' · last sign-in ' + esc(fmtWhen(o.last_seen)) : (o.last_activity ? ' · last activity ' + esc(fmtWhen(o.last_activity)) : ' · never signed in')) + '</div></div>' +
        '<div class="card-arrow">&#8250;</div></a>';
    }
    // Inbox: every pitcher video not yet reviewed and every pitcher message not yet read, newest first,
    // each opening that pitcher's page. This is what the header counts are made of.
    var inbox = { videos: [], messages: [] };
    try { inbox = await B.coachInbox(); } catch (e) { console.warn('inbox', e && e.message); }
    function who(id) { var p = pitcherById(id); return p ? p.first + ' ' + p.last + (id === 'demo' ? ' (test account)' : '') : id; }
    function ini(id) { var p = pitcherById(id); return p ? (p.first[0] || '') + (p.last[0] || '') : '?'; }
    var items = inbox.videos.map(function (a) { return { t: a.created_at, id: a.pitcher_id, kind: 'video', text: [a.drill_title, a.note].filter(Boolean).join(': ') }; })
      .concat(inbox.messages.map(function (m) { return { t: m.created_at, id: m.pitcher_id, kind: 'message', text: m.body || '' }; }));
    items.sort(function (a, b) { return String(b.t).localeCompare(String(a.t)); });
    $('coach-inbox').innerHTML = items.length ? items.map(function (it) {
      var snippet = it.text.length > 140 ? it.text.slice(0, 140) + '…' : it.text;
      return '<a class="card" href="#/coach/' + esc(it.id) + '">' +
        '<div class="card-ico">' + esc(ini(it.id)) + '</div>' +
        '<div class="card-body"><div class="card-title">' + esc(who(it.id)) + ' ' +
          (it.kind === 'video' ? '<span class="badge">New video</span>' : '<span class="badge gold">Unread</span>') + '</div>' +
        '<div class="card-meta">' + esc(fmtWhen(it.t)) + (snippet ? ' · ' + esc(snippet) : '') + '</div></div>' +
        '<div class="card-arrow">&#8250;</div></a>';
    }).join('') : '<div class="panel-text muted">Nothing waiting on you.</div>';
    $('coach-inbox-count').textContent = items.length || '';
    $('coach-attn').innerHTML = attn.length ? attn.map(card).join('') : '<div class="panel-text muted">Nothing waiting on you.</div>';
    $('coach-attn-count').textContent = attn.length || '';
    // The demo account is left out of the roster lists, so its test uploads and messages must not be counted
    // in the header either; when it has activity it gets one card at the end of All pitchers so it can be cleared.
    var demo = pitcherById('demo'), od = byId.demo || {};
    var demoBusy = demo && (Number(od.new_assessments) > 0 || Number(od.unread_messages) > 0);
    $('add-player-open').hidden = !(B.enabled() && B.addPlayer) || !$('add-player-panel').hidden;
    $('coach-all').innerHTML = all.map(card).join('') + (demoBusy ? card(demo) : '');
    $('coach-all-count').textContent = all.length;
    var sum = function (key) { return all.reduce(function (n, p) { return n + Number((byId[p.id] || {})[key] || 0); }, 0); };
    var totalNew = sum('new_assessments'), totalUnread = sum('unread_messages');
    $('coach-summary').textContent = totalNew + ' new videos · ' + totalUnread + ' unread' +
      (demoBusy ? ' · demo account: ' + (Number(od.new_assessments) || 0) + ' videos, ' + (Number(od.unread_messages) || 0) + ' unread' : '');
    $('coach-summary').classList.toggle('link', items.length > 0);
  }
  // ---------- add a player (coach) ----------
  function addPlayerKind() {
    var hitter = $('ap-type').value === 'hitter';
    $('ap-hand-field').hidden = hitter;
    $('ap-role-field').hidden = hitter;
    $('ap-pos-field').hidden = !hitter;
  }
  function addPlayerShow(open) {
    $('add-player-panel').hidden = !open;
    $('add-player-open').hidden = open;
    if (open) { $('add-player-done').hidden = true; $('add-player-form').hidden = false; setStatus('ap-status', ''); addPlayerKind(); $('ap-first').focus(); }
  }
  $('add-player-open').addEventListener('click', function () { addPlayerShow(true); });
  $('ap-cancel').addEventListener('click', function () { addPlayerShow(false); });
  $('ap-close').addEventListener('click', function () { addPlayerShow(false); });
  $('ap-type').addEventListener('change', addPlayerKind);
  $('add-player-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var hitter = $('ap-type').value === 'hitter';
    var fields = {
      first: $('ap-first').value.trim(), last: $('ap-last').value.trim(), org: $('ap-org').value.trim(),
      level: $('ap-level').value, hand: hitter ? '' : $('ap-hand').value,
      role: hitter ? $('ap-pos').value.trim() : $('ap-role').value
    };
    if (!fields.first || !fields.last) { setStatus('ap-status', 'First name and last name are both needed.', 'bad'); return; }
    var btn = $('ap-save');
    btn.disabled = true; setStatus('ap-status', 'Adding…', 'info');
    try {
      var p = await B.addPlayer(fields);
      await refreshRoster();
      $('add-player-form').reset();
      $('add-player-form').hidden = true;
      $('ap-done-name').textContent = p.first + ' ' + p.last;
      $('ap-done-user').textContent = p.last;
      $('ap-done-pass').textContent = p.first;
      $('add-player-done').hidden = false;
      setStatus('ap-status', '');
      renderCoach();
    } catch (err) {
      setStatus('ap-status', err.message || String(err), 'bad');
    }
    btn.disabled = false;
  });

  // Tapping the header counts jumps to the inbox that lists them.
  $('coach-summary').addEventListener('click', function () {
    var g = $('coach-inbox-group'); if (g) g.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  async function renderCoachPitcher(id) {
    var p = pitcherById(id); if (!p) { location.hash = '#/coach'; return; }
    coachLoadedId = id;
    $('cp-title').textContent = p.first + ' ' + p.last;
    $('cp-chips').innerHTML = [p.org, p.level, p.role, p.hand].filter(Boolean).map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('');
    $('cp-record-name').textContent = p.first;
    coachRecorder.cancel();
    if (progShownFor !== id) { progCancel(); setStatus('cp-prog-status', ''); progShownFor = id; }
    $('cp-prog-name').textContent = p.first;
    // Everything on the pitcher's page, opened in the same viewer the pitcher uses.
    var reports = (p.reports || []).filter(notLegacy);
    reports.sort(function (a, b) { return (b.updated || '').localeCompare(a.updated || ''); });
    var paintReports = function () {
      var opens = opensBy[id];
      var last = opens && opens.rows[0];
      $('cp-reports').innerHTML =
        (opens ? '<div class="panel-text muted cp-opened">' + (last
          ? esc(p.first) + ' last opened: <b>' + esc(last.title || last.report_id) + '</b>, ' + esc(fmtWhen(last.last_opened_at)) + '.'
          : esc(p.first) + ' has not opened anything yet.') + ' Tracked from Dec 10, 2026. Phones need the next app update before their opens count.</div>' : '') +
        (reports.length
          ? reportGroupsHtml(reports, function (r) { return '#/coach/' + encodeURIComponent(p.id) + '/r/' + encodeURIComponent(r.id); }, opens && opens.map)
          : '<div class="panel-text muted">Nothing on ' + esc(p.first) + '\'s page yet.</div>');
    };
    paintReports();
    paintCoachPrograms(p);
    B.listOpens(id).then(function (rows) {
      var map = {}; rows.forEach(function (o) { map[o.report_id] = o; });
      opensBy[id] = { rows: rows, map: map };
      if (coachLoadedId === id) { paintReports(); paintCoachPrograms(p); }
    }).catch(function (e) { console.warn('opens', e && e.message); });
    setStatus('cp-status', 'Loading…', 'info');
    try {
      programsBy[id] = await B.listPrograms(id);
      if (coachLoadedId === id) paintCoachPrograms(p);
    } catch (e0) {
      $('cp-prog').innerHTML = '<div class="panel-text muted">Could not load throwing programs: ' + esc(e0.message) + '</div>';
    }
    try {
      var rows = await B.listAssessments(id);
      $('cp-assess-count').textContent = rows.length || '';
      $('cp-assess').innerHTML = rows.length ? rows.map(function (a) {
        return '<div class="item" data-id="' + esc(a.id) + '" data-path="' + esc(a.storage_path) + '">' +
          '<div class="item-head"><span class="item-title">' + esc(fmtWhen(a.created_at)) + '</span>' +
          '<span class="badge ' + (a.reviewed_at ? 'good' : (a.uploaded_by_role === 'coach' ? '' : 'gold')) + '">' + (a.reviewed_at ? 'Reviewed' : (a.uploaded_by_role === 'coach' ? 'In person' : 'New')) + '</span></div>' +
          drillLine(a) +
          (recordedBy(a) ? '<div class="item-meta">' + esc(recordedBy(a)) + '</div>' : '') +
          (a.note ? '<div class="item-text">' + esc(a.note) + '</div>' : '') +
          '<div class="item-meta mono">' + esc(fmtMB(a.size_bytes)) + ' · ' + esc(a.content_type || '') + '</div>' +
          '<div class="row"><button class="btn-ghost js-play" type="button">Play</button><a class="btn-ghost js-open" target="_blank" rel="noopener" href="#">Open / download</a></div>' +
          '<video class="cp-video" controls playsinline hidden></video>' +
          '<div class="review">' +
            '<textarea class="js-note" rows="2" placeholder="Note back to ' + esc(p.first) + ' (optional)">' + esc(a.coach_note || '') + '</textarea>' +
            '<button class="btn-primary js-review" type="button">' + (a.reviewed_at ? 'Update note' : 'Mark reviewed') + '</button>' +
          '</div>' +
        '</div>';
      }).join('') : '<div class="panel-text muted">No videos from ' + esc(p.first) + ' yet.</div>';
      var msgs = await B.listMessages(id);
      renderThread($('cp-thread'), msgs, 'coach');
      $('cp-msg-count').textContent = msgs.length || '';
      B.markRead(id, 'coach').catch(function () {});
      setStatus('cp-status', '');
    } catch (e) {
      setStatus('cp-status', 'Could not load: ' + e.message, 'bad');
    }
  }

  // ---------- throwing programs (coach) ----------
  var progFile = null, progShownFor = null;
  var opensBy = {};            // pitcher id -> { rows, map } from report_opens (coach only)
  function paintCoachPrograms(p) {
    var rows = programsBy[p.id] || [];
    $('cp-prog-count').textContent = rows.length || '';
    $('cp-prog').innerHTML = rows.length ? rows.map(function (r) {
      return '<div class="item" data-id="' + esc(r.id) + '">' +
        '<div class="item-head"><span class="item-title">' + esc(r.title) + '</span></div>' +
        '<div class="item-meta mono">Added ' + esc(fmtWhen(r.created_at)) + (r.uploaded_by_name ? ' by ' + esc(r.uploaded_by_name) : '') + ' · ' + esc(fmtMB(r.size_bytes)) + '</div>' +
        (opensBy[p.id] ? '<div class="item-meta mono' + (opensBy[p.id].map['prog-' + r.id] ? ' opened' : '') + '">' + esc(openedText(opensBy[p.id].map['prog-' + r.id])) + '</div>' : '') +
        '<div class="row"><a class="btn-ghost" href="#/coach/' + esc(encodeURIComponent(p.id)) + '/r/prog-' + esc(r.id) + '">Open</a>' +
        '<button class="btn-ghost js-prog-remove" type="button">Remove</button></div>' +
      '</div>';
    }).join('') : '<div class="panel-text muted">No throwing program on ' + esc(p.first) + '\'s page yet.</div>';
  }
  function progCancel() {
    progFile = null;
    $('cp-prog-preview').hidden = true;
    $('cp-prog-title').value = '';
    $('cp-prog-pick').value = '';
  }
  $('cp-prog-pick').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0]; if (!file) return;
    progFile = file;
    $('cp-prog-meta').textContent = (file.name || 'PDF') + ' · ' + fmtMB(file.size);
    if (!$('cp-prog-title').value.trim()) {
      $('cp-prog-title').value = String(file.name || '').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
    }
    $('cp-prog-preview').hidden = false;
    setStatus('cp-prog-status', '');
    if (!(file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''))) setStatus('cp-prog-status', 'That file is not a PDF.', 'bad');
    else if (file.size > B.PROGRAM_MAX_MB * 1048576) setStatus('cp-prog-status', 'This PDF is ' + fmtMB(file.size) + '. Keep it under ' + B.PROGRAM_MAX_MB + ' MB.', 'bad');
  });
  $('cp-prog-cancel').addEventListener('click', function () { progCancel(); setStatus('cp-prog-status', ''); });
  $('cp-prog-send').addEventListener('click', async function () {
    var p = coachLoadedId && pitcherById(coachLoadedId); if (!p || !progFile) return;
    var btn = $('cp-prog-send'), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Uploading…';
    setStatus('cp-prog-status', 'Uploading. Keep the app open until it finishes.', 'info');
    try {
      await B.uploadProgram(p, progFile, $('cp-prog-title').value, (session && session.name) || 'Coach');
      progCancel();
      setStatus('cp-prog-status', 'Added to ' + p.first + '\'s page.', 'good');
      programsBy[p.id] = await B.listPrograms(p.id);
      if (coachLoadedId === p.id) paintCoachPrograms(p);
    } catch (e) {
      setStatus('cp-prog-status', 'Upload failed: ' + e.message, 'bad');
    }
    btn.disabled = false; btn.textContent = label;
  });
  $('cp-prog').addEventListener('click', async function (e) {
    if (!e.target.classList.contains('js-prog-remove')) return;
    var item = e.target.closest('.item'); var p = coachLoadedId && pitcherById(coachLoadedId); if (!item || !p) return;
    var row = (programsBy[p.id] || []).filter(function (x) { return x.id === item.getAttribute('data-id'); })[0]; if (!row) return;
    if (!confirm('Remove "' + row.title + '" from ' + p.first + '\'s page? This cannot be undone.')) return;
    e.target.disabled = true;
    try {
      await B.deleteProgram(row);
      setStatus('cp-prog-status', 'Removed from ' + p.first + '\'s page.', 'good');
      programsBy[p.id] = await B.listPrograms(p.id);
      if (coachLoadedId === p.id) paintCoachPrograms(p);
    } catch (err) { alert('Could not remove it: ' + err.message); e.target.disabled = false; }
  });

  $('cp-assess').addEventListener('click', async function (e) {
    var item = e.target.closest('.item'); if (!item) return;
    var path = item.getAttribute('data-path'); var id = item.getAttribute('data-id');
    if (e.target.classList.contains('js-play')) {
      e.target.disabled = true;
      try {
        var url = await B.videoUrl(path);
        var v = item.querySelector('.cp-video'); v.src = url; v.hidden = false; v.play().catch(function () {});
        item.querySelector('.js-open').href = url;
      } catch (err) { alert('Could not load video: ' + err.message); }
      e.target.disabled = false;
    } else if (e.target.classList.contains('js-open')) {
      if (e.target.getAttribute('href') === '#') {
        e.preventDefault();
        try { var u = await B.videoUrl(path); e.target.href = u; window.open(u, '_blank'); } catch (err) { alert('Could not load video: ' + err.message); }
      }
    } else if (e.target.classList.contains('js-review')) {
      e.target.disabled = true;
      try { await B.reviewAssessment(id, item.querySelector('.js-note').value.trim()); await renderCoachPitcher(coachLoadedId); }
      catch (err) { alert('Could not save: ' + err.message); e.target.disabled = false; }
    }
  });

  $('cp-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var input = $('cp-input'); var body = input.value.trim(); if (!body || !coachLoadedId) return;
    input.disabled = true;
    try {
      await B.sendMessage(coachLoadedId, body, 'coach', session.name || 'Coach');
      input.value = '';
      var msgs = await B.listMessages(coachLoadedId);
      renderThread($('cp-thread'), msgs, 'coach');
    } catch (err) { alert('Could not send: ' + err.message); }
    input.disabled = false;
  });

  // =====================================================================
  // ROUTING
  // =====================================================================
  function route() {
    var h = location.hash || '';
    viewerToken++;
    if (!session) loadSession();
    if (session && session.kind === 'pitcher' && !pitcherById(session.id)) clearSession();

    if (!session) {
      show('login');
      if (h !== '#/login') history.replaceState(null, '', '#/login');
      return;
    }
    if (session.kind === 'coach') {
      var mt = h.match(/^#\/coach\/lib\/(.+)$/);
      if (mt) { openTool(decodeURIComponent(mt[1])); return; }
      var mr = h.match(/^#\/coach\/([^/]+)\/r\/(.+)$/);
      if (mr) { openReport(decodeURIComponent(mr[2]), decodeURIComponent(mr[1])); return; }
      try { $('viewer-frame').contentWindow.location.replace('about:blank'); } catch (e0) { $('viewer-frame').src = 'about:blank'; }
      var m = h.match(/^#\/coach\/(.+)$/);
      if (m) { renderCoachPitcher(decodeURIComponent(m[1])); show('coachPitcher'); return; }
      renderCoach(); show('coach');
      if (h !== '#/coach') history.replaceState(null, '', '#/coach');
      return;
    }
    if (h.indexOf('#/r/') === 0) { openReport(decodeURIComponent(h.slice(4))); return; }
    try { $('viewer-frame').contentWindow.location.replace('about:blank'); } catch (e) { $('viewer-frame').src = 'about:blank'; }
    renderHome(pitcherById(session.id));
    show('home');
    if (h !== '#/home') history.replaceState(null, '', '#/home');
  }

  // =====================================================================
  // SIGN-IN (shared by the form and Face ID)
  // =====================================================================
  async function signInPitcherWith(username, password) {
    await refreshRoster();
    var p = findPitcher(username, password);
    if (!p) throw new Error('That username and password did not match. Username is your last name, password is your first name.');
    var backend = false;
    if (p.auth === 'password') {
      // Real password: Supabase checks it, so there is no view-only fallback for this pitcher.
      if (!B.enabled()) throw new Error('Sign in is not available right now. Try again in a minute.');
      try { await B.signInPitcherWith(p, password); } catch (pe) { throw new Error('That username and password did not match.'); }
      backend = true;
    } else if (B.enabled()) { try { await B.signInPitcher(p); backend = true; } catch (be) { backend = false; } }
    saveSession({ kind: 'pitcher', id: p.id, backend: backend });
    if (backend) B.touch();
    syncPush();
    return p;
  }
  // Native app: ask for notification permission once signed in and store this phone for the user.
  function syncPush() {
    // roster.push is flipped to true (live, no app update) once the APNs key and profile are in place,
    // so phones are not asked for notification permission before pushes can actually arrive.
    if (!PUSH || !B.enabled() || !session || !roster.push) return;
    if (session.kind === 'pitcher' && !session.backend) return;
    PUSH.enable(B.registerDevice, function (hash) { location.hash = hash; }).catch(function (e) { console.warn('push', e && e.message); });
  }
  // Coaches may sign in with a username instead of an email; usernames live at @coaches.nobrandbaseball.app.
  function coachLoginId(entered) {
    var v = String(entered || '').trim();
    if (v.indexOf('@') >= 0) return v.toLowerCase();
    return v.toLowerCase().replace(/[^a-z0-9]/g, '') + '@coaches.nobrandbaseball.app';
  }
  async function signInCoachWith(entered, password) {
    if (!B.enabled()) throw new Error('Coach sign in is not set up yet.');
    var email = coachLoginId(entered);
    var prof;
    try { prof = await B.signInCoach(email, password); }
    catch (e) {
      if (email.indexOf('@coaches.nobrandbaseball.app') > 0 && /invalid|credentials/i.test(e.message || '')) {
        throw new Error('That username and password did not match.');
      }
      throw e;
    }
    saveSession({ kind: 'coach', name: prof.display_name || 'Coach', email: email });
    B.touch();
    syncPush();
    return prof;
  }

  // =====================================================================
  // FACE ID / TOUCH ID (native app only)
  // =====================================================================
  var BIO = window.NBB_BIO;
  var bioPending = null;   // { kind, username, password, name, label } until the user taps Turn on / Not now
  var bioLabel = 'Face ID';

  function setBioLabels(label) {
    bioLabel = label || 'Face ID';
    Array.prototype.forEach.call(document.querySelectorAll('.bio-label'), function (el) { el.textContent = bioLabel; });
    $('bio-btn').textContent = 'Unlock with ' + bioLabel;
  }
  function renderBioOffer() {
    var on = !!bioPending;
    $('bio-offer-home').hidden = !on; $('bio-offer-coach').hidden = !on;
  }
  async function offerBio(kind, username, password, name) {
    if (!BIO || !BIO.isNative() || BIO.pref()) return;
    var a = await BIO.available(); if (!a) return;
    setBioLabels(a.label);
    bioPending = { kind: kind, username: username, password: password, name: name, label: a.label };
    renderBioOffer();
  }
  Array.prototype.forEach.call(document.querySelectorAll('.js-bio-on'), function (btn) {
    btn.addEventListener('click', async function () {
      if (!bioPending) return;
      btn.disabled = true;
      try {
        await BIO.enable(bioPending.kind, bioPending.username, bioPending.password, bioPending.label, bioPending.name);
        bioPending = null; renderBioOffer();
      } catch (e) { alert('Could not turn on ' + bioLabel + ': ' + (e.message || e)); }
      btn.disabled = false;
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.js-bio-later'), function (btn) {
    btn.addEventListener('click', function () { bioPending = null; renderBioOffer(); });
  });

  function showBioPanel(pref) {
    setBioLabels(pref.label);
    $('bio-name').textContent = pref.name || '';
    $('bio-panel').hidden = false;
    $('bio-error').hidden = true;
  }
  async function unlockWithBio() {
    var pref = BIO.pref(); if (!pref) return false;
    var btn = $('bio-btn'), err = $('bio-error');
    btn.disabled = true; err.hidden = true;
    try {
      var c = await BIO.unlock(pref.label);
      if (pref.kind === 'coach') await signInCoachWith(c.username, c.password);
      else await signInPitcherWith(c.username, c.password);
      location.hash = pref.kind === 'coach' ? '#/coach' : '#/home';
      route();
      btn.disabled = false;
      return true;
    } catch (e) {
      var msg = String(e && e.message || e);
      if (!/cancel/i.test(msg)) { err.textContent = msg; err.hidden = false; }
      btn.disabled = false;
      return false;
    }
  }
  $('bio-btn').addEventListener('click', unlockWithBio);
  $('bio-other').addEventListener('click', async function () {
    await BIO.disable();
    $('bio-panel').hidden = true;
    clearSession();
    show('login');
  });

  // =====================================================================
  // EVENTS
  // =====================================================================
  var coachMode = false;
  function setCoachMode(on) {
    coachMode = on;
    $('login-pitcher-fields').hidden = coachMode;
    $('login-coach-fields').hidden = !coachMode;
    $('login-forgot').hidden = !coachMode;
    $('login-mode').textContent = coachMode ? 'Pitcher sign in' : 'Coach sign in';
    $('login-error').hidden = true;
  }
  $('login-mode').addEventListener('click', function () { setCoachMode(!coachMode); });

  $('login-forgot').addEventListener('click', async function () {
    var email = $('login-email').value.trim();
    var err = $('login-error'), info = $('login-info');
    err.hidden = true; info.hidden = true;
    if (!email) { err.textContent = 'Type your coach email first, then tap Forgot password.'; err.hidden = false; return; }
    if (email.indexOf('@') < 0) { err.textContent = 'Username logins do not have email reset. Ask Brian to reset your password.'; err.hidden = false; return; }
    try {
      await B.sendPasswordReset(email);
      info.textContent = 'Check ' + email + ' for a link to set a new password.'; info.hidden = false;
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });

  // ---------- coach invite / password reset landing ----------
  var linkType = B.enabled() ? B.linkTypeInUrl() : null;
  function showSetPassword() {
    $('login-form').hidden = true;
    $('setpw-form').hidden = false;
    show('login');
  }
  $('setpw-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var p1 = $('setpw-1').value, p2 = $('setpw-2').value, err = $('setpw-error'), btn = $('setpw-btn');
    err.hidden = true;
    if (p1.length < 8) { err.textContent = 'Use at least 8 characters.'; err.hidden = false; return; }
    if (p1 !== p2) { err.textContent = 'The two passwords do not match.'; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await B.setPassword(p1);
      var prof = await B.myProfile();
      if (prof && prof.role === 'coach') {
        saveSession({ kind: 'coach', name: prof.display_name || 'Coach', email: '' });
        $('setpw-form').hidden = true; $('login-form').hidden = false;
        history.replaceState(null, '', location.pathname + '#/coach');
        route();
      } else {
        await B.signOut();
        err.textContent = 'Password saved, but this account is not a coach account. Ask Brian to add you as a coach.'; err.hidden = false;
      }
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    btn.disabled = false; btn.textContent = 'Save password';
  });
  if (linkType) {
    // supabase-js reads the tokens from the URL and signs the user in; then we ask for a password.
    clearSession();
    B.onAuthChange(function (event, s) {
      if (s && (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY' || event === 'INITIAL_SESSION')) showSetPassword();
    });
    showSetPassword();
  }

  $('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = $('login-btn'), err = $('login-error');
    err.hidden = true; btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      if (coachMode) {
        var cEmail = $('login-email').value.trim(), cPass = $('login-coach-pass').value;
        await signInCoachWith(cEmail, cPass);
        $('login-coach-pass').value = '';
        offerBio('coach', cEmail, cPass, session.name);
        location.hash = '#/coach';
      } else {
        var pUser = $('login-user').value, pPass = $('login-pass').value;
        var p = await signInPitcherWith(pUser, pPass);
        $('login-pass').value = '';
        offerBio('pitcher', pUser.trim(), pPass.trim(), p.first + ' ' + p.last);
        location.hash = '#/home';
      }
      route();
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false;
    }
    btn.disabled = false; btn.textContent = 'Sign in';
  });

  async function doSignOut() {
    clearSession();
    bioPending = null; renderBioOffer();
    if (PUSH) { try { await PUSH.disable(B.unregisterDevice); } catch (e0) {} }
    try { await B.signOut(); } catch (e) {}
    location.hash = '#/login';
    route();
    var pref = (BIO && BIO.isNative()) ? BIO.pref() : null;
    if (pref) showBioPanel(pref); // next sign-in is a glance
  }
  $('signout').addEventListener('click', doSignOut);
  $('coach-signout').addEventListener('click', doSignOut);
  $('coach-refresh').addEventListener('click', renderCoach);
  $('cp-refresh').addEventListener('click', function () { if (coachLoadedId) renderCoachPitcher(coachLoadedId); });
  $('coach-back').addEventListener('click', function () { location.hash = '#/coach'; });
  $('back').addEventListener('click', function () { location.hash = viewerBack; });

  assessUploader('assess-', {
    pitcher: function () { return session && pitcherById(session.id); },
    by: function () { var p = pitcherById(session.id); return { role: 'pitcher', name: p ? p.first + ' ' + p.last : null }; },
    uploading: 'Uploading your video. This can take a minute on cellular; keep the app open.',
    done: function () { return 'Sent. ' + COACH_LABEL + ' will take a look and reply here.'; },
    after: loadAssessments
  });
  // Coach films a pitcher in person; the video lands on the pitcher's page like a remote assessment.
  var coachRecorder = assessUploader('cp-assess-', {
    pitcher: function () { return coachLoadedId && pitcherById(coachLoadedId); },
    by: function () { return { role: 'coach', name: (session && session.name) || 'Coach' }; },
    uploading: 'Uploading. Keep the app open until it finishes.',
    done: function (p) { return 'Saved to ' + p.first + '\'s page.'; },
    after: function () { if (coachLoadedId) renderCoachPitcher(coachLoadedId); }
  });
  $('msg-form').addEventListener('submit', function (e) { e.preventDefault(); var p = pitcherById(session.id); if (p) sendPitcherMessage(p); });

  window.addEventListener('hashchange', route);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !session) return;
    if (session.kind === 'pitcher' && !views.home.hidden) {
      refreshRoster().then(function (changed) { if (changed) renderHome(pitcherById(session.id)); });
      if (session.backend) { var p = pitcherById(session.id); if (p) { loadAssessments(p); loadThread(p); loadPrograms(p); } }
    } else if (session.kind === 'coach') {
      // Coaches get the newest player list too, so a card added today shows without restarting the app.
      refreshRoster().then(repaintCoach, repaintCoach);
    }
  });
  function repaintCoach() {
    if (!session || session.kind !== 'coach') return;
    if (!views.coach.hidden) renderCoach();
    if (!views.coachPitcher.hidden && coachLoadedId) renderCoachPitcher(coachLoadedId);
  }

  // ---------- boot ----------
  if (linkType) { return; } // set-password screen is up; routing resumes after the password is saved
  loadSession();
  // Face ID lock: when it is turned on, every cold start asks for a glance before showing anything.
  var bioPref = (BIO && BIO.isNative()) ? BIO.pref() : null;
  if (bioPref) {
    session = null; // keep the stored session for after the unlock, but do not show it yet
    showBioPanel(bioPref);
    show('login');
    unlockWithBio();
    refreshRoster();
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
    return;
  }
  // If the backend session expired or was never established, retry quietly for pitchers.
  if (session && session.kind === 'pitcher' && B.enabled()) {
    B.session().then(function (s) {
      if (!s) { var p = pitcherById(session.id); if (p) return B.signInPitcher(p).then(function () { session.backend = true; saveSession(session); B.touch(); syncPush(); if (!views.home.hidden) renderHome(p); }); }
      else { if (!session.backend) { session.backend = true; saveSession(session); } B.touch(); syncPush(); }
    }).catch(function () {});
  } else if (session && session.kind === 'coach') {
    if (B.enabled()) B.touch();
    syncPush();
  }
  route();
  refreshRoster().then(function (changed) {
    if (changed && session && session.kind === 'pitcher' && !views.home.hidden) renderHome(pitcherById(session.id));
    if (changed) repaintCoach();
  });

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
