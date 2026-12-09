// This function is packaged only in the isolated TEST review deployment.
const testUrl = 'https://zpswxefgfabzvxdbtyvq.supabase.co';
const testOrigin = 'https://tateyoko-book-test.vercel.app';
const contractsHost = 'tateyoko-book-purchase-contracts.vercel.app';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const fail = (status, error) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error }));
  };
  if (req.method !== 'POST') return fail(405, 'POST required');
  const url = new URL(req.url, 'https://candidate.invalid');
  const endpoint = url.searchParams.get('endpoint');
  let body;
  try {
    if (req.body != null) body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    else {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 16000) return fail(413, '入力が長すぎます。');
      }
      body = JSON.parse(raw);
    }
  } catch {
    return fail(400, '申込み情報をご確認ください。');
  }
  const staffAction = endpoint === 'individual-application'
    && ['list', 'issue', 'status', 'confirm_bank', 'resend_customer_mail', 'payment_notice'].includes(body?.action);
  if (staffAction && typeof req.headers.authorization !== 'string') return fail(401, 'ログインが必要です。');
  const allowed = endpoint === 'individual-application'
    ? staffAction || ['offer', 'submit', 'receipt', 'checkout'].includes(body?.action)
    : endpoint === 'individual-book-handoff'
      && (body?.action === 'issue_hp_offer' || typeof body?.receiptToken === 'string');
  if (!allowed) return fail(404, 'このTEST経路は利用できません。');
  const payload = JSON.stringify(body);
  if (payload.length > 16000) return fail(413, '入力が長すぎます。');
  try {
    const authorization = req.headers.authorization;
    const upstream = endpoint === 'individual-application' && (['checkout', 'submit'].includes(body.action) || staffAction)
      ? 'individual-application-candidate-checkout'
      : endpoint;
    const response = await fetch(testUrl + '/functions/v1/' + upstream, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        'Content-Type': 'application/json', Origin: testOrigin,
        ...(upstream === 'individual-application-candidate-checkout' && req.headers.host === contractsHost
          ? { 'X-Tateyoko-Test-Checkout-Origin': 'https://' + contractsHost } : {}),
        ...(typeof authorization === 'string' && (endpoint === 'individual-book-handoff' || staffAction) ? { Authorization: authorization } : {}),
      },
      body: payload,
    });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = response.status;
    return res.end(await response.text());
  } catch {
    return fail(502, 'TESTへの接続を確認できません。');
  }
};
