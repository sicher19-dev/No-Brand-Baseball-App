// No Brand Baseball - live radar feed receiver (Execution Lab, bullpens).
//
// The radar vendor's live play-by-play feed pushes one HTTPS request per event (session start/end, each
// tracked ball, play metadata) through Azure Event Grid. This function is the webhook: it answers the
// subscription-validation handshake and stores every event in public.execution_feed_events, where the
// bullpen page (www/lab/execution/pen.html, coach signed in) picks them up a second or two later.
//
// Deploy with --no-verify-jwt (the vendor cannot send a Supabase token). The shared key in the URL is the
// only gate, so the URL given to the vendor is a secret:
//   https://<project>.supabase.co/functions/v1/radar-feed?key=<RADAR_FEED_KEY>
// The same URL serves as both the "session" webhook and the "ball events" webhook.
//
// Function secret:  RADAR_FEED_KEY   long random string; with it unset the function refuses everything.
//
// The vendor sends each message once, with no retry: if this endpoint or the facility's internet is down,
// that pitch is not delivered. The session file loaded after the bullpen fills any gap.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KEY = Deno.env.get("RADAR_FEED_KEY") ?? "";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function sameKey(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// What kind of payload this is, from its own fields (the eventType names are not relied on).
function kindOf(d: Record<string, any>): string {
  if (d.Kind) return "ball";
  if (d.SessionState) return "session";
  if (d.StrikeZones) return "zone";
  if (d.TaggerBehavior || d.Players || d.PitchTag) return "meta";
  return "other";
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (!KEY || !sameKey(url.searchParams.get("key") ?? "", KEY)) return json({ error: "not allowed" }, 401);

  // CloudEvents-style validation: an OPTIONS request asking whether this origin may deliver.
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: { "WebHook-Allowed-Origin": req.headers.get("WebHook-Request-Origin") ?? "*", "WebHook-Allowed-Rate": "120" } });
  }
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "body is not JSON" }, 400); }
  const events: any[] = Array.isArray(body) ? body : [body];

  // Event Grid validation handshake: echo the code back within 30 seconds.
  for (const e of events) {
    if (e && e.eventType === "Microsoft.EventGrid.SubscriptionValidationEvent" && e.data && e.data.validationCode) {
      return json({ validationResponse: e.data.validationCode });
    }
  }

  const rows = [];
  for (const e of events) {
    if (!e || typeof e !== "object") continue;
    let d: any = e.data ?? e;                       // normally wrapped; accept a bare payload too
    if (typeof d === "string") { try { d = JSON.parse(d); } catch { d = { raw: d }; } }
    if (!d || typeof d !== "object") continue;
    rows.push({
      event_id: String(e.id ?? crypto.randomUUID()),
      event_type: typeof e.eventType === "string" ? e.eventType : null,
      kind: kindOf(d),
      session_id: d.SessionId ?? null,
      play_id: d.PlayId ?? null,
      payload: d,
    });
  }
  if (!rows.length) return json({ stored: 0 });
  const { error } = await sb.from("execution_feed_events").upsert(rows, { onConflict: "event_id" });
  if (error) return json({ error: error.message }, 500);
  return json({ stored: rows.length });
});
