import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const email = process.argv[2];
const password = process.env.OPERATOR_PASSWORD;

if (!url || !secret) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set');
}
if (!email || !password) {
  throw new Error('usage: OPERATOR_PASSWORD=... npx tsx scripts/create-operator.ts <email>');
}

const admin = createClient(url, secret, { auth: { persistSession: false } });

async function main() {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: 'operator' },
  });
  if (error) throw error;
  console.log('created operator', data.user.id);
}

main();
