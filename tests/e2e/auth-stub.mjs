/* بديل محلي لمحاكي Firebase Auth: نفس عقد REST الذي يتكلمه SDK، بلا firebase-tools.
   يُستخدم في السيناريو الشامل فقط، ولا علاقة له بالتطبيق المنشور: التطبيق نفسه لم
   يُمسّ، والذي يُستبدل هو الخادم الذي يجيب على المصادقة.
   الحسابات تُقبل كما هي، والمعرّف المشتق من البريد، فكل خطوة تعرف من دخل. */
import http from 'node:http';

const PROJECT_ID = process.env.E2E_PROJECT || 'khodam-prod-2027';

function b64url(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function mintIdToken(uid, email) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url({ alg: 'none', typ: 'JWT' });
  const payload = b64url({
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    auth_time: now,
    user_id: uid,
    sub: uid,
    iat: now,
    exp: now + 3600,
    email,
    email_verified: true,
    firebase: { identities: { email: [email] }, sign_in_provider: 'password' }
  });
  return `${header}.${payload}.`;
}

export function decodeIdToken(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return {};
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch (_) { return {}; }
}

function uidFor(email) {
  return 'uid_' + String(email || '').toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function startAuthStub(port = 0) {
  const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, authorization, x-client-version, x-firebase-locale, x-firebase-gmpid',
    'access-control-allow-methods': 'POST, GET, OPTIONS'
  };
  const server = http.createServer((req, res) => {
    /* طلب التمهيد (preflight): بلا هذه الاستجابة يرفض المتصفح الطلب كله،
       فيصل للتطبيق خطأ شبكة عام بدل خطأ مصادقة مفهوم. */
    if (req.method === 'OPTIONS') {
      /* نردّ بالرؤوس المطلوبة نفسها: قائمة ثابتة كانت تُسقط رأسًا يطلبه SDK
         فيرفض المتصفح الطلب كله بلا أن يصل إلى الخادم. */
      const requested = req.headers['access-control-request-headers'];
      res.writeHead(204, { ...CORS, 'access-control-allow-headers': requested || CORS['access-control-allow-headers'] });
      res.end();
      return;
    }
    let body = '';
    req.on('data', chunk => { body += String(chunk); });
    req.on('end', () => {
      let payload = {};
      try { payload = body ? JSON.parse(body) : {}; } catch (_) {}
      if (process.env.E2E_DEBUG_AUTH) console.log('[auth-stub]', req.method, req.url, 'body:', String(body).slice(0, 300));
      const send = data => {
        res.writeHead(200, { 'content-type': 'application/json', ...CORS });
        res.end(JSON.stringify(data));
      };
      const url = String(req.url || '');
      if (url.includes('accounts:signUp')) {
        const email = String(payload.email || 'e2e@example.com').toLowerCase();
        const uid = uidFor(email);
        return send({
          kind: 'identitytoolkit#SignupNewUserResponse',
          localId: uid, email,
          idToken: mintIdToken(uid, email),
          refreshToken: `refresh_${uid}`,
          expiresIn: '3600'
        });
      }
      if (url.includes('accounts:signInWithPassword')) {
        const email = String(payload.email || 'e2e@example.com').toLowerCase();
        /* كلمة مرور مرفوضة عمدًا: بعض الشاشات تعيد التحقق قبل عمل خطير (تبديل
           قاعدة البيانات)، ولا يمكن اختبار رفضها إن كان البديل يقبل أي كلمة. */
        if (String(payload.password || '') === 'wrong-password') {
          res.writeHead(400, { 'content-type': 'application/json', ...CORS });
          res.end(JSON.stringify({ error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } }));
          return;
        }
        const uid = uidFor(email);
        return send({
          kind: 'identitytoolkit#VerifyPasswordResponse',
          localId: uid, email, displayName: email,
          idToken: mintIdToken(uid, email),
          registered: true,
          refreshToken: `refresh_${uid}`,
          expiresIn: '3600'
        });
      }
      if (url.includes('accounts:lookup')) {
        /* بعد الدخول يطلب SDK بيانات الحساب بتوكنه؛ الرد ببريد آخر يعيد الحساب
           بمعرّف آخر ويمحو من دخل. الهوية تُقرأ من التوكن نفسه. */
        const claims = decodeIdToken(payload.idToken);
        const email = String(claims.email || payload.email || 'e2e@example.com').toLowerCase();
        const uid = String(claims.user_id || claims.sub || uidFor(email));
        return send({
          kind: 'identitytoolkit#GetAccountInfoResponse',
          users: [{ localId: uid, email, emailVerified: true, passwordHash: '', providerUserInfo: [] }]
        });
      }
      if (url.includes('securetoken') || url.includes(':token') || url.includes('token?')) {
        const uid = String(payload.user_id || uidFor(payload.email || 'e2e@example.com'));
        const email = String(payload.email || 'e2e@example.com').toLowerCase();
        const token = mintIdToken(uid, email);
        return send({
          access_token: token, expires_in: '3600', token_type: 'Bearer',
          refresh_token: `refresh_${uid}`, id_token: token, user_id: uid, project_id: PROJECT_ID
        });
      }
      /* أي مسار آخر: رد فارغ صالح بدل تعليق SDK */
      return send({ kind: 'identitytoolkit#EmulatorStub', ok: true });
    });
  });
  return new Promise(resolve => {
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { port } = await startAuthStub(Number(process.env.E2E_AUTH_PORT || 9099));
  console.log(`auth stub on ${port} (project ${PROJECT_ID})`);
}
