-- 0012 · Fija el search_path de private.setting (aviso de seguridad de Supabase).
alter function private.setting(text) set search_path = '';
