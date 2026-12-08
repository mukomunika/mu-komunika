// Supabase Edge Function "resi-track" — proxy pelacakan resi (J&T / SPX) untuk MU Komunika ERP.
// API key Binderbyte disimpan sebagai secret server, tidak pernah terlihat di aplikasi/perangkat karyawan.
// Deploy:
//   supabase secrets set BINDERBYTE_API_KEY=xxxxxxxx
//   supabase functions deploy resi-track
// Hanya pengguna yang sudah login (JWT Supabase valid) yang bisa memanggil fungsi ini.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const KURIR = new Set(['jnt', 'spx', 'jne', 'sicepat', 'anteraja', 'ninja', 'pos', 'tiki', 'lion', 'idexpress']);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const { courier, awb } = await req.json();
    const c = String(courier || '').toLowerCase();
    const a = String(awb || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!KURIR.has(c) || a.length < 8 || a.length > 40) return json({ error: 'Ekspedisi / nomor resi tidak valid' }, 400);
    const key = Deno.env.get('BINDERBYTE_API_KEY');
    if (!key) return json({ error: 'BINDERBYTE_API_KEY belum diset di server' }, 500);
    const r = await fetch(`https://api.binderbyte.com/v1/track?api_key=${encodeURIComponent(key)}&courier=${c}&awb=${a}`);
    const body = await r.json().catch(() => ({ status: r.status, message: 'Jawaban ekspedisi tidak valid' }));
    return json(body);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
