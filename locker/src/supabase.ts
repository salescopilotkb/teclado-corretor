/**
 * Um login só para a página inteira: o Locker (data.ts) e as telas do app que rodam no
 * painel (src/services/supabase.ts é trocado por este arquivo em locker/vite.config.mts).
 */
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../src/config/supabase';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // O botão "Abrir" do app chega com a sessão no endereço (link de uso único)
    detectSessionInUrl: true,
    flowType: 'implicit',
  },
});
