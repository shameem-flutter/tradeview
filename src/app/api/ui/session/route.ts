import { NextRequest, NextResponse } from 'next/server';
import {
  buildCorsHeaders,
  createUiSessionToken,
  isTrustedOrigin,
  jsonError,
  UI_SESSION_COOKIE,
} from '@/lib/security';

export async function GET(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'GET, OPTIONS');

  if (!isTrustedOrigin(req, false)) {
    return jsonError(403, 'Untrusted origin', corsHeaders);
  }

  const { cookieValue, csrfToken, maxAgeSec } = createUiSessionToken();
  const res = NextResponse.json(
    { csrfToken },
    {
      headers: {
        ...corsHeaders,
        'Cache-Control': 'no-store',
      },
    }
  );

  res.cookies.set(UI_SESSION_COOKIE, cookieValue, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSec,
  });

  return res;
}

