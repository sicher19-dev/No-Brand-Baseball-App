/* No Brand Baseball - backend wrapper (Supabase).
   Everything here degrades gracefully: when config.js is empty, enabled() is false and the
   app runs reports-only. Pitcher accounts use a derived login (id + first name) so the
   two-field sign-in stays the same for players; coaches sign in with a real email + password. */
window.NBB_BACKEND = (function () {
  'use strict';

  var cfg = window.NBB_CONFIG || {};
  var client = null;
  var BUCKET = 'assessments';
  var MAX_MB = Number(cfg.maxVideoMB) > 0 ? Number(cfg.maxVideoMB) : 50;
  var MAX_BYTES = MAX_MB * 1024 * 1024;
  var MAX_HINT = MAX_MB >= 500 ? 'about 5 minutes' : MAX_MB >= 200 ? 'about two minutes' : 'about 30 seconds at normal quality';

  function enabled() {
    return !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase && window.supabase.createClient);
  }

  function sb() {
    if (!enabled()) return null;
    if (!client) {
      client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
    }
    return client;
  }

  // Invite / password-reset links land on the app with tokens in the URL hash.
  function linkTypeInUrl() {
    var m = (location.hash + location.search).match(/[?&#]type=(invite|recovery|magiclink|signup)/);
    return m ? m[1] : null;
  }
  function onAuthChange(fn) { var c = sb(); if (c) c.auth.onAuthStateChange(fn); }
  async function setPassword(newPassword) {
    var c = sb(); if (!c) fail('The backend is not set up yet.');
    var r = await c.auth.updateUser({ password: newPassword });
    if (r.error) fail(r.error);
    return r.data.user;
  }
  async function sendPasswordReset(email) {
    var c = sb(); if (!c) fail('The backend is not set up yet.');
    // Inside the native app location is capacitor://localhost, which Mail cannot open; send the link to the web app instead.
    var redirect = /^https?:/.test(location.protocol) ? location.origin + location.pathname : (cfg.siteUrl || location.origin + location.pathname);
    var r = await c.auth.resetPasswordForEmail(email, { redirectTo: redirect });
    if (r.error) fail(r.error);
  }

  function fail(e) {
    var msg = (e && e.message) ? e.message : String(e);
    throw new Error(msg);
  }

  function pitcherCreds(p) {
    // Accents come off first (Tomás -> tomas), the same way the add-player function builds the password.
    var first = String(p.first || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return { email: p.id + '@pitchers.nobrandbaseball.app', password: 'nbb-' + p.id + '-' + first };
  }

  async function session() {
    var c = sb(); if (!c) return null;
    var r = await c.auth.getSession();
    return r.data ? r.data.session : null;
  }

  async function myProfile() {
    var c = sb(); var s = await session();
    if (!c || !s) return null;
    var r = await c.from('profiles').select('*').eq('user_id', s.user.id).maybeSingle();
    if (r.error) fail(r.error);
    return r.data;
  }

  async function signInPitcher(p) {
    var c = sb(); if (!c) return null;
    var r = await c.auth.signInWithPassword(pitcherCreds(p));
    if (r.error) fail(r.error);
    return r.data.user;
  }

  // Pitchers with their own password (roster auth: "password"): the entered password goes to Supabase as typed.
  // The password is set by Provision app users from the PITCHER_LOGINS secret, never written into the roster.
  async function signInPitcherWith(p, password) {
    var c = sb(); if (!c) fail('The backend is not set up yet.');
    var r = await c.auth.signInWithPassword({ email: p.id + '@pitchers.nobrandbaseball.app', password: String(password || '') });
    if (r.error) fail(r.error);
    return r.data.user;
  }

  async function signInCoach(email, password) {
    var c = sb(); if (!c) fail('The backend is not set up yet.');
    var r = await c.auth.signInWithPassword({ email: email, password: password });
    if (r.error) fail(r.error);
    var prof = await myProfile();
    if (!prof || prof.role !== 'coach') {
      await c.auth.signOut();
      fail('That account is not a coach account.');
    }
    return prof;
  }

  async function signOut() {
    var c = sb(); if (c) { try { await c.auth.signOut(); } catch (e) {} }
  }

  // ---------- assessments ----------
  async function listAssessments(pitcherId) {
    var c = sb();
    var q = c.from('assessments').select('*').order('created_at', { ascending: false });
    if (pitcherId) q = q.eq('pitcher_id', pitcherId);
    var r = await q; if (r.error) fail(r.error);
    return r.data || [];
  }

  // by = { role: 'pitcher' | 'coach', name } - a coach can film a pitcher in person and save it to that pitcher's page.
  // drill = { id, title } when the video is for one of the drills, so coaches see which one it is.
  async function uploadAssessment(p, file, note, by, drill) {
    var c = sb(); if (!c) fail('The backend is not set up yet.');
    by = by || { role: 'pitcher' };
    if (file.size > MAX_BYTES) {
      fail('That video is ' + Math.round(file.size / 1048576) + ' MB. Please keep it under ' + MAX_MB + ' MB (' + MAX_HINT + ').');
    }
    var ext = (file.name && file.name.indexOf('.') > -1) ? file.name.split('.').pop() : ((file.type || '').split('/')[1] || 'mp4');
    ext = String(ext).toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
    var stamp = new Date().toISOString().replace(/[:.]/g, '-');
    var path = p.id + '/' + stamp + '.' + ext;
    var up = await c.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'video/mp4', upsert: false });
    if (up.error) fail(up.error);
    var s = await session();
    var row = {
      pitcher_id: p.id, user_id: s.user.id, storage_path: path,
      note: note || null, size_bytes: file.size, content_type: file.type || null,
      uploaded_by_role: by.role === 'coach' ? 'coach' : 'pitcher', uploaded_by_name: by.name || null
    };
    if (drill) { row.drill_id = drill.id; row.drill_title = drill.title; }
    var ins = await c.from('assessments').insert(row).select().single();
    if (ins.error) fail(ins.error);
    return ins.data;
  }

  // Demo videos: private bucket every signed-in player and coach can read.
  async function drillUrl(path) {
    var c = sb(); if (!c) fail('The backend is not set up yet.');
    var r = await c.storage.from('drills').createSignedUrl(path, 3600);
    if (r.error) fail(r.error);
    return r.data.signedUrl;
  }

  async function videoUrl(path) {
    var c = sb();
    var r = await c.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (r.error) fail(r.error);
    return r.data.signedUrl;
  }

  async function reviewAssessment(id, coachNote) {
    var c = sb();
    var r = await c.from('assessments').update({ reviewed_at: new Date().toISOString(), coach_note: coachNote || null })
      .eq('id', id).select().single();
    if (r.error) fail(r.error);
    return r.data;
  }

  // ---------- throwing programs (PDF a coach uploads for one pitcher) ----------
  var PROGRAM_BUCKET = 'programs';
  var PROGRAM_MAX_MB = 25;
  async function listPrograms(pitcherId) {
    var c = sb();
    var r = await c.from('programs').select('*').eq('pitcher_id', pitcherId).order('created_at', { ascending: false });
    if (r.error) fail(r.error);
    return r.data || [];
  }
  async function uploadProgram(p, file, title, byName) {
    var c = sb(); if (!c) fail('The backend is not set up yet.');
    title = String(title || '').trim();
    if (!title) fail('Give it a title first.');
    if (!(file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''))) fail('That file is not a PDF.');
    if (file.size > PROGRAM_MAX_MB * 1024 * 1024) fail('That PDF is ' + Math.round(file.size / 1048576) + ' MB. Keep it under ' + PROGRAM_MAX_MB + ' MB.');
    var stamp = new Date().toISOString().replace(/[:.]/g, '-');
    var path = p.id + '/' + stamp + '.pdf';
    var up = await c.storage.from(PROGRAM_BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: false });
    if (up.error) fail(up.error);
    var s = await session();
    var ins = await c.from('programs').insert({
      pitcher_id: p.id, title: title.slice(0, 200), storage_path: path, size_bytes: file.size,
      uploaded_by: s.user.id, uploaded_by_name: byName || null
    }).select().single();
    if (ins.error) {
      // Do not leave a file behind that no card points to.
      try { await c.storage.from(PROGRAM_BUCKET).remove([path]); } catch (e) {}
      fail(ins.error);
    }
    return ins.data;
  }
  async function programUrl(path) {
    var c = sb();
    var r = await c.storage.from(PROGRAM_BUCKET).createSignedUrl(path, 3600);
    if (r.error) fail(r.error);
    return r.data.signedUrl;
  }
  async function deleteProgram(row) {
    var c = sb();
    var d = await c.from('programs').delete().eq('id', row.id).select();
    if (d.error) fail(d.error);
    if (!d.data || !d.data.length) fail('It could not be removed.');
    var rm = await c.storage.from(PROGRAM_BUCKET).remove([row.storage_path]);
    if (rm.error) console.warn('program file', rm.error.message);
  }

  // ---------- messages ----------
  async function listMessages(pitcherId) {
    var c = sb();
    var r = await c.from('messages').select('*').eq('pitcher_id', pitcherId).order('created_at', { ascending: true });
    if (r.error) fail(r.error);
    return r.data || [];
  }

  async function sendMessage(pitcherId, body, role, senderName) {
    var c = sb(); var s = await session();
    var r = await c.from('messages').insert({
      pitcher_id: pitcherId, sender_user_id: s.user.id, sender_role: role, sender_name: senderName || null,
      body: body, read_by_coach: role === 'coach', read_by_pitcher: role === 'pitcher'
    }).select().single();
    if (r.error) fail(r.error);
    return r.data;
  }

  async function markRead(pitcherId, role) {
    var c = sb();
    var col = role === 'coach' ? 'read_by_coach' : 'read_by_pitcher';
    var other = role === 'coach' ? 'pitcher' : 'coach';
    var patch = {}; patch[col] = true;
    var r = await c.from('messages').update(patch).eq('pitcher_id', pitcherId).eq('sender_role', other).eq(col, false);
    if (r.error) fail(r.error);
  }

  async function unreadForPitcher(pitcherId) {
    var c = sb();
    var r = await c.from('messages').select('id', { count: 'exact', head: true })
      .eq('pitcher_id', pitcherId).eq('sender_role', 'coach').eq('read_by_pitcher', false);
    return r.error ? 0 : (r.count || 0);
  }

  // ---------- push devices ----------
  async function registerDevice(token, platform) {
    var c = sb(); var s = await session(); if (!c || !s) return;
    var r = await c.from('devices').upsert(
      { token: token, user_id: s.user.id, platform: platform || 'ios', updated_at: new Date().toISOString() },
      { onConflict: 'token' });
    if (r.error) fail(r.error);
  }
  async function unregisterDevice(token) {
    var c = sb(); if (!c || !token) return;
    await c.from('devices').delete().eq('token', token);
  }

  // Players added from the coach view (public.players). Readable without signing in, like the roster file.
  async function listAddedPlayers() {
    var c = sb(); if (!c) return [];
    var r = await c.from('players').select('id, first, last, org, level, role, hand, reports').order('created_at', { ascending: true });
    if (r.error) fail(r.error);
    return r.data || [];
  }
  // Coach only: creates the player's login and their row. Returns the new player.
  async function addPlayer(fields) {
    var c = sb(); var s = await session();
    if (!c || !s) fail('Sign in as a coach first.');
    var res = await fetch(cfg.supabaseUrl.replace(/\/+$/, '') + '/functions/v1/add-player', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey, Authorization: 'Bearer ' + s.access_token },
      body: JSON.stringify(fields)
    });
    var out = null;
    try { out = await res.json(); } catch (e) {}
    if (!res.ok || !out || !out.player) fail((out && out.error) || 'Could not add the player. Try again in a minute.');
    return out.player;
  }

  async function coachOverview() {
    var c = sb();
    var r = await c.rpc('coach_overview');
    if (r.error) fail(r.error);
    return r.data || [];
  }
  // Everything waiting on a coach, newest first: pitcher videos not yet reviewed and pitcher messages not yet read.
  async function coachInbox() {
    var c = sb();
    var a = await c.from('assessments').select('*').eq('uploaded_by_role', 'pitcher').is('reviewed_at', null).order('created_at', { ascending: false }).limit(50);
    if (a.error) fail(a.error);
    var m = await c.from('messages').select('id,pitcher_id,created_at,body,sender_name').eq('sender_role', 'pitcher').eq('read_by_coach', false).order('created_at', { ascending: false }).limit(100);
    if (m.error) fail(m.error);
    return { videos: a.data || [], messages: m.data || [] };
  }
  // Stamp "last seen" on the signed-in user's profile so the coach list can show when a pitcher last opened the app.
  // Best effort: an old backend without the function must never break sign-in.
  async function touch() {
    var c = sb(); if (!c) return;
    try { await c.rpc('touch_profile'); } catch (e) { /* ignore */ }
  }

  // ---------- item opens ----------
  // Stamp that the signed-in pitcher opened an item on his page. Best effort: it must never get in the way of the report.
  async function logOpen(reportId, title) {
    var c = sb(); if (!c || !reportId) return;
    try { await c.rpc('log_report_open', { p_report_id: String(reportId), p_title: title ? String(title) : null }); } catch (e) { /* ignore */ }
  }
  // Coach: when this pitcher last opened each item, newest first.
  async function listOpens(pitcherId) {
    var c = sb();
    var r = await c.from('report_opens').select('report_id,title,last_opened_at,open_count').eq('pitcher_id', pitcherId).order('last_opened_at', { ascending: false });
    if (r.error) fail(r.error);
    return r.data || [];
  }

  return {
    logOpen: logOpen, listOpens: listOpens, drillUrl: drillUrl,
    enabled: enabled, session: session, myProfile: myProfile,
    signInPitcher: signInPitcher, signInPitcherWith: signInPitcherWith, signInCoach: signInCoach, signOut: signOut,
    registerDevice: registerDevice, unregisterDevice: unregisterDevice,
    listAssessments: listAssessments, uploadAssessment: uploadAssessment, videoUrl: videoUrl, reviewAssessment: reviewAssessment,
    listPrograms: listPrograms, uploadProgram: uploadProgram, programUrl: programUrl, deleteProgram: deleteProgram, PROGRAM_MAX_MB: PROGRAM_MAX_MB,
    listMessages: listMessages, sendMessage: sendMessage, markRead: markRead, unreadForPitcher: unreadForPitcher,
    listAddedPlayers: listAddedPlayers, addPlayer: addPlayer,
    coachOverview: coachOverview, coachInbox: coachInbox, touch: touch, MAX_BYTES: MAX_BYTES, MAX_MB: MAX_MB, MAX_HINT: MAX_HINT,
    linkTypeInUrl: linkTypeInUrl, onAuthChange: onAuthChange, setPassword: setPassword, sendPasswordReset: sendPasswordReset
  };
})();
