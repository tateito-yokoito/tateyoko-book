import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const projectUrl = Deno.env.get('SUPABASE_URL')!;
const gatewayKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const service = createClient(projectUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const auth = createClient(projectUrl, gatewayKey, {
  auth: { autoRefreshToken: false, persistSession: false },
}).auth;

const productionOrigins = new Set(['https://tateito-yokoito.jp', 'https://www.tateito-yokoito.jp']);
const testProject = new URL(projectUrl).hostname.startsWith('zpswxefgfabzvxdbtyvq.');
const testOrigin = /^https:\/\/tateyoko-book-test(?:(?:-[a-z0-9-]+)?-tateito-yokoito)?\.vercel\.app$/;
const loginPaths = new Set(['/', '/app', '/login']);
const entryParams = new Set(['app', 'beta']);
const ticketPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.\d{10}$/;

function ordinaryReturnUrl(value: unknown, origin: string) {
  if (typeof value !== 'string' || value.length > 512) return null;
  try {
    const url = new URL(value);
    if (url.origin === origin && loginPaths.has(url.pathname) && !url.hash
      && !url.username && !url.password
      && [...url.searchParams.keys()].every(key => entryParams.has(key))) return url;
  } catch {
    // An invalid URL is not eligible for recovery.
  }
  return null;
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') || '';
  if (!(testProject ? testOrigin.test(origin) : productionOrigins.has(origin))) {
    return new Response(null, { status: 403 });
  }

  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
  const reply = (body: Record<string, unknown>) => Response.json(body, { headers });

  if (request.method === 'OPTIONS') return new Response(null, { headers });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers });

  try {
    const body = await request.json();
    if (body?.action === 'prepare') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const url = ordinaryReturnUrl(body.returnUrl, origin);
      if (!url || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return reply({ status: 'unavailable' });
      }

      const { data, error } = await service.rpc('prepare_resume_email_retry', {
        p_email: email,
        p_return_url: url.href,
      });
      if (error || !data) return reply({ status: 'unavailable' });
      return reply({ ticket: `${data.id}.${data.expiresAt}` });
    }

    if (body?.action === 'match_session') {
      if (typeof body.ticket !== 'string' || !ticketPattern.test(body.ticket)) {
        return reply({ status:'unavailable' });
      }
      const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      if (!token) return reply({ status:'unavailable' });
      const { data:{ user }, error: userError } = await auth.getUser(token);
      if (userError || !user?.email || !user.email_confirmed_at || user.is_anonymous) return reply({ status:'unavailable' });
      const { data:ticket, error } = await service.from('resume_email_retries')
        .select('return_url').eq('id', body.ticket.split('.')[0])
        .eq('email', user.email.trim().toLowerCase())
        .gt('expires_at', new Date().toISOString()).maybeSingle();
      return reply({ status:!error && ordinaryReturnUrl(ticket?.return_url, origin) ? 'same_account' : 'unavailable' });
    }

    if (body?.action !== 'resend' || typeof body.ticket !== 'string' || !ticketPattern.test(body.ticket)) {
      return reply({ status: 'unavailable' });
    }

    const [id] = body.ticket.split('.');
    const { data, error } = await service.rpc('claim_resume_email_retry', { p_ticket: id, p_origin: origin });
    if (error || !data) return reply({ status: 'unavailable' });
    if (data.status !== 'ready') return reply({ status: data.status });

    const url = ordinaryReturnUrl(data.returnUrl, origin);
    if (!url) return reply({ status: 'unavailable' });
    url.searchParams.set('email_retry', `${id}.${data.expiresAt}`);

    const { error: sendError } = await auth.signInWithOtp({
      email: data.email,
      options: { shouldCreateUser: false, emailRedirectTo: url.href },
    });

    if (sendError?.status === 429) return reply({ status: 'wait' });
    return reply({ status: sendError ? 'unavailable' : 'sent' });
  } catch {
    return reply({ status: 'unavailable' });
  }
});
