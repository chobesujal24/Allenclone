/* Supabase connection. This is the only place to change it for the web app and the APK.
 *
 * url             Supabase → Project Settings → Data API → Project URL
 * publishableKey  Supabase → Project Settings → API Keys → Publishable key (sb_publishable_…)
 *                 The older "anon" key also works.
 *
 * Both values are public by design: Row Level Security in supabase/schema.sql decides who can
 * read what. NEVER put an sb_secret_… or service_role key here. The app refuses to use one.
 *
 * Leave both empty to run without accounts, on this device's own SQLite library only.
 * The Node server reads SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and ALLENC_OWNER_EMAIL from its
 * environment first; an empty variable turns the cloud off.
 */
(function (root) {
  var config = {
    url: 'https://eamubijhtjgijmhfvoaz.supabase.co',
    publishableKey: 'sb_publishable_zzS4r4Yed_BqF4PlpBOWzg_U0A3Jxes',
    bucket: 'allenc-media',
    // Typing the code ALNC-2026 on the sign-in screen stands for this email. Leave it empty and
    // the app asks for the email once per device, then remembers it.
    defaultAccount: { accessCode: 'ALNC-2026', email: '' },
  };
  if (typeof module === 'object' && module.exports) module.exports = config;
  else if (!root.ALLEN_SUPABASE) root.ALLEN_SUPABASE = config;
})(typeof globalThis !== 'undefined' ? globalThis : this);
