import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const hasValidUrl =
  typeof supabaseUrl === 'string' &&
  /^https?:\/\//i.test(supabaseUrl) &&
  !supabaseUrl.includes('YOUR_');

const hasValidKey =
  typeof supabaseAnonKey === 'string' &&
  supabaseAnonKey.length > 0 &&
  !supabaseAnonKey.includes('YOUR_');

if (!hasValidUrl || !hasValidKey) {
  console.warn(
    '[B2B AI Engine] Supabase environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are missing or invalid. Running in setup-warning mode.'
  );
}

let client = null;
if (hasValidUrl && hasValidKey) {
  try {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  } catch (err) {
    console.warn('[B2B AI Engine] Failed to initialize Supabase client:', err?.message || err);
    client = null;
  }
}

export const isSupabaseConfigured = Boolean(client);
export const supabase = client;
