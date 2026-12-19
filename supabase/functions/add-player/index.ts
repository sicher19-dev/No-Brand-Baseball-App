// No Brand Baseball - "Add player" from the coach view.
// A signed-in coach posts { first, last, org, level, role, hand }. This creates the player's login (the same
// derived login tools/provision_users.mjs makes: <id>@pitchers.nobrandbaseball.app, the player signs in with
// last name + first name) and a row in public.players, which the app merges into its player list.
// Reports, snapshots and bullpen plans are still added to www/roster.js by hand; a roster entry with the
// same id replaces the row from this table.
//
// Deployed with --no-verify-jwt; the caller's token is checked here and must belong to a coach.
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const bad = (message: string, status = 400) => json({ error: message }, status);

const LEVELS = ["MLB", "MiLB", "College", "High School", ""];
const HANDS = ["RHP", "LHP", ""];
const GRIPS_URL = "https://sicher19-dev.github.io/No-Brand-Baseball-Pitch-Grip-Library/";

const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const slug = (s: string) => plain(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return bad("POST only", 405);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return bad("Sign in as a coach first.", 401);
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return bad("Sign in as a coach first.", 401);
  const { data: me } = await admin.from("profiles").select("role").eq("user_id", who.user.id).maybeSingle();
  if (!me || me.role !== "coach") return bad("Only coaches can add players.", 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return bad("Bad request."); }
  const first = text(body.first, 40), last = text(body.last, 40);
  const org = text(body.org, 60), role = text(body.role, 40);
  const level = text(body.level, 40), hand = text(body.hand, 3).toUpperCase();
  if (!first || !last) return bad("First name and last name are both needed.");
  if (!LEVELS.includes(level)) return bad("Pick a level from the list.");
  if (!HANDS.includes(hand)) return bad("Throws must be RHP or LHP.");
  const firstKey = plain(first).replace(/[^a-z0-9]/g, "");
  const lastSlug = slug(last);
  if (!firstKey || !lastSlug) return bad("Names need at least one letter (A-Z).");

  // One player per name: the sign-in is last name + first name, so a second "Nate Taylor" could never sign in.
  const full = `${first} ${last}`;
  const { data: sameName } = await admin.from("profiles").select("pitcher_id").eq("role", "pitcher").ilike("display_name", full.replace(/[%_\\]/g, "\\$&"));
  if (sameName && sameName.length) return bad(`${full} is already on the list.`, 409);

  // Id: last name, then last-first, then a number. Every existing player has a profile, so that is the list to check.
  const { data: taken } = await admin.from("profiles").select("pitcher_id").not("pitcher_id", "is", null);
  const used = new Set((taken ?? []).map((r) => r.pitcher_id));
  const { data: rows } = await admin.from("players").select("id");
  (rows ?? []).forEach((r) => used.add(r.id));
  let id = lastSlug;
  if (used.has(id)) id = `${lastSlug}-${slug(first)}`;
  for (let n = 2; used.has(id) && n < 50; n++) id = `${lastSlug}-${slug(first)}-${n}`;
  if (used.has(id)) return bad("Could not make a login for that name.", 409);

  const email = `${id}@pitchers.nobrandbaseball.app`;
  const meta = { pitcher_id: id, display_name: full, role: "pitcher" };
  const { data: made, error: makeErr } = await admin.auth.admin.createUser({
    email, password: `nbb-${id}-${firstKey}`, email_confirm: true, user_metadata: meta,
  });
  if (makeErr || !made?.user) return bad("Could not create the login: " + (makeErr?.message ?? "unknown error"), 500);
  const userId = made.user.id;

  const undo = async () => { try { await admin.auth.admin.deleteUser(userId); } catch (_) { /* best effort */ } };
  const { error: profErr } = await admin.from("profiles").upsert({ user_id: userId, pitcher_id: id, role: "pitcher", display_name: full });
  if (profErr) { await undo(); return bad("Could not save the player: " + profErr.message, 500); }

  // The standard card every pitcher starts with. Hitters start with an empty page.
  const reports = hand
    ? [{ id: `${id}-grips`, kind: "lab", title: "Pitch Grip Library", updated: "2026-09-07", url: GRIPS_URL }]
    : [];
  const player = { id, first, last, org, level, role, hand, reports };
  const { error: rowErr } = await admin.from("players").insert({ ...player, added_by: who.user.id });
  if (rowErr) { await undo(); return bad("Could not save the player: " + rowErr.message, 500); }

  console.log(`add-player: ${id} added`);
  return json({ player });
});
