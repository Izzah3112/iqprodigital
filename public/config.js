// =====================================================================
// IQ Pro Digital — sambungan ke Supabase (WAJIB diisi sebelum deploy)
// Supabase → Project Settings → API:
//   supabaseUrl     = "Project URL"           cth: https://abcdefghijkl.supabase.co
//   supabaseAnonKey = "anon public" key        (selamat diletak di sini — BUKAN service_role)
// =====================================================================
window.BD_CONFIG = {
  supabaseUrl: "https://upxsyyzschxoerwgomoz.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVweHN5eXpzY2h4b2Vyd2dvbW96Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzODE4NDcsImV4cCI6MjEwOTk1Nzg0N30.oboBmAABSFiaPF1r3tj5e4C6c__udP0QWlwwZAsB4IQ",
  shopName: "IQ Pro Digital",
};
if (/ISI-/.test(window.BD_CONFIG.supabaseUrl)) window.BD_CONFIG.supabaseUrl = "";   // kekal mod paparan sehingga diisi
