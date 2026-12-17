/* No Brand Baseball backend settings.
   Fill these in from Supabase -> Project Settings -> API (Project URL and the "anon public" key).
   The anon key is safe to ship in the app; row-level security in supabase/schema.sql does the protecting.
   Leave both empty and the app runs reports-only (assessments and messages show "not enabled"). */
window.NBB_CONFIG = {
  supabaseUrl: "https://qmsjapplovtvkxxkbdmw.supabase.co",
  supabaseAnonKey: "sb_publishable_qEs-DLQ9fS-P1x2Ln4Z5xQ_hftIgdm1",
  maxVideoMB: 500,              // Pro plan. Must match Storage -> Settings, the assessments bucket limit and supabase/schema.sql
  coachLabel: "Brian & Derek",
  coachInbox: "nobrandbaseball@gmail.com",
  siteUrl: "https://sicher19-dev.github.io/No-Brand-Baseball-App/"   // where invite / password-reset links land (must be in Supabase -> Auth -> URL Configuration)
};
