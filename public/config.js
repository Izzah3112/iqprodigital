// =====================================================================
// IQ Pro Digital — sambungan ke Supabase (WAJIB diisi sebelum deploy)
// Supabase → Project Settings → API:
//   supabaseUrl     = "Project URL"           cth: https://abcdefghijkl.supabase.co
//   supabaseAnonKey = "anon public" key        (selamat diletak di sini — BUKAN service_role)
// =====================================================================
window.BD_CONFIG = {
  supabaseUrl: "https://lbjoysehiddnqxdrgcsg.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxiam95c2VoaWRkbnF4ZHJnY3NnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4MTE5MzIsImV4cCI6MjExMDM4NzkzMn0.c_iWcZWk8FRjt-0rSAvQiWPXzmaMvehZDcmyLgCp-s4",
  shopName: "IQ Pro Digital",
  // Cloudflare Worker untuk fail produk (R2): upload & download
  workerUrl: "https://iqpro-files.izzahdollah3112.workers.dev",
};
if (/ISI-/.test(window.BD_CONFIG.supabaseUrl)) window.BD_CONFIG.supabaseUrl = "";   // kekal mod paparan sehingga diisi