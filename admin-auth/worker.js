/* ==========================================================================
   PSG calendar sign-in service (a Cloudflare Worker)

   Why it exists: "Sign in with GitHub" ends with a step that needs a secret
   (the GitHub app's client secret). A static website can't keep secrets, so
   this tiny service does that one step and sends the admin back to the
   calendar. It stores nothing.

   Flow:
   1. calendar.html  ->  /auth?return=<calendar page address>
   2. /auth          ->  GitHub's sign-in page
   3. GitHub         ->  /callback?code=...
   4. /callback trades the code for a token, then sends the admin back to
      <calendar page address>#psg-auth=<token>. The calendar reads the token,
      removes it from the address bar and keeps it until the tab closes.

   Settings (Cloudflare dashboard -> the Worker -> Settings -> Variables):
     GITHUB_CLIENT_ID      from the GitHub App
     GITHUB_CLIENT_SECRET  from the GitHub App (add it as a secret)
     ALLOWED_ORIGINS       the site addresses allowed to use this service,
                           comma-separated, e.g.
                           https://purduestudentgov.org,http://localhost:8766
   Setup steps are in docs/calendar.md.
   ========================================================================== */

const COOKIE = 'psg_calendar_auth';

function text(body, status = 200) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function randomState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

function readCookie(request) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) {
      try {
        return JSON.parse(decodeURIComponent(rest.join('=')));
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

function allowedReturn(address, env) {
  let url;
  try {
    url = new URL(address);
  } catch (e) {
    return null;
  }
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return allowed.includes(url.origin) ? url : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Step 1: start signing in
    if (url.pathname === '/auth') {
      const back = allowedReturn(url.searchParams.get('return') || '', env);
      if (!back) return text('This site isn’t allowed to use the PSG calendar sign-in.', 403);
      const state = randomState();
      const github = new URL('https://github.com/login/oauth/authorize');
      github.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
      github.searchParams.set('redirect_uri', `${url.origin}/callback`);
      github.searchParams.set('state', state);
      const cookie = encodeURIComponent(JSON.stringify({ state, back: back.href }));
      return new Response(null, {
        status: 302,
        headers: {
          Location: github.toString(),
          'Set-Cookie': `${COOKIE}=${cookie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
          'Cache-Control': 'no-store'
        }
      });
    }

    // Step 2: GitHub sends the admin back here
    if (url.pathname === '/callback') {
      const saved = readCookie(request);
      if (!saved || !saved.state || saved.state !== url.searchParams.get('state')) {
        return text('This sign-in link expired. Go back to the calendar and try again.', 400);
      }
      const back = allowedReturn(saved.back, env);
      if (!back) return text('This site isn’t allowed to use the PSG calendar sign-in.', 403);

      let hash;
      const code = url.searchParams.get('code');
      if (!code) {
        hash = `psg-auth-error=${encodeURIComponent(url.searchParams.get('error') || 'cancelled')}`;
      } else {
        const res = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'psg-calendar-sign-in' },
          body: JSON.stringify({
            client_id: env.GITHUB_CLIENT_ID,
            client_secret: env.GITHUB_CLIENT_SECRET,
            code,
            redirect_uri: `${url.origin}/callback`
          })
        });
        const json = await res.json().catch(() => ({}));
        hash = json.access_token
          ? `psg-auth=${encodeURIComponent(json.access_token)}`
          : `psg-auth-error=${encodeURIComponent(json.error || 'failed')}`;
      }
      back.hash = hash;
      return new Response(null, {
        status: 302,
        headers: {
          Location: back.toString(),
          'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer'
        }
      });
    }

    return text('PSG calendar sign-in service. Nothing to see here.');
  }
};
