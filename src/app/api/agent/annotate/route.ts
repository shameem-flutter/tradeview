import { NextRequest, NextResponse } from 'next/server';
import {
  addAnnotation,
  AnnotationLimitError,
  clearAnnotations,
  deleteAnnotation,
  getAnnotations,
} from '@/lib/market-store';
import {
  authenticateAgentRequest,
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  getRateLimitNumber,
  isTrustedOrigin,
  jsonError,
  rateLimitHeaders,
} from '@/lib/security';
import {
  CreateAnnotationSchema,
  DeleteAnnotationQuerySchema,
  formatZodError,
  MalformedJsonError,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
  SymbolSchema,
} from '@/lib/validation';

function sanitizePublicAnnotation(ann: ReturnType<typeof getAnnotations>[number]) {
  return {
    id: ann.id,
    symbol: ann.symbol,
    type: ann.type,
    price: ann.price,
    time: ann.time,
    label: ann.label,
    color: ann.color,
    side: ann.side,
    shape: ann.shape,
    author: ann.author,
    createdAt: ann.createdAt,
  };
}

export async function GET(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'GET, POST, DELETE, OPTIONS');
  const rl = checkRateLimit({
    bucket: 'agent_annotate_read',
    key: getClientIp(req),
    limit: getRateLimitNumber('RATE_LIMIT_AGENT_READ_PER_MIN', 30),
  });
  const headers = { ...corsHeaders, ...rateLimitHeaders(rl) };

  if (!rl.allowed) {
    return jsonError(429, 'Rate limit exceeded', headers);
  }

  const { searchParams } = new URL(req.url);
  const parsedSymbol = SymbolSchema.safeParse(searchParams.get('symbol') ?? 'AAPL');
  if (!parsedSymbol.success) {
    return NextResponse.json(formatZodError(parsedSymbol.error), {
      status: 400,
      headers,
    });
  }

  return NextResponse.json(
    {
      symbol: parsedSymbol.data,
      annotations: getAnnotations(parsedSymbol.data).map(sanitizePublicAnnotation),
    },
    { headers: { ...headers, 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'GET, POST, DELETE, OPTIONS');

  if (!isTrustedOrigin(req, false)) {
    return jsonError(403, 'Untrusted request origin', corsHeaders);
  }

  const identity = authenticateAgentRequest(req);
  if (!identity) {
    return jsonError(401, 'Missing or invalid Bearer API key', {
      ...corsHeaders,
      'WWW-Authenticate': 'Bearer',
    });
  }

  const rl = checkRateLimit({
    bucket: 'agent_annotate_write',
    key: identity.id,
    limit: getRateLimitNumber('RATE_LIMIT_AGENT_WRITE_PER_MIN', 10),
  });
  const headers = { ...corsHeaders, ...rateLimitHeaders(rl) };

  if (!rl.allowed) {
    return jsonError(429, 'Annotation write rate limit exceeded', headers);
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithLimit(req);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return jsonError(413, err.message, headers);
    }
    if (err instanceof MalformedJsonError) {
      return jsonError(400, err.message, headers);
    }
    return jsonError(400, 'Invalid request body', headers);
  }

  const parsed = CreateAnnotationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), {
      status: 400,
      headers,
    });
  }

  try {
    const data = parsed.data;
    const annotation = addAnnotation({
      symbol: data.symbol,
      type: data.type,
      price: data.type === 'horizontal_line' ? data.price : undefined,
      time: data.type === 'marker' ? data.time : undefined,
      label: data.label,
      color: data.color,
      side: data.type === 'marker' ? data.side : undefined,
      shape: data.type === 'marker' ? data.shape : undefined,
      author: 'agent',
      ownerId: identity.id,
    });

    return NextResponse.json(
      { status: 'ok', annotation: sanitizePublicAnnotation(annotation) },
      { status: 201, headers }
    );
  } catch (err) {
    if (err instanceof AnnotationLimitError) {
      return jsonError(429, err.message, headers);
    }
    return jsonError(500, 'Failed to create annotation', headers);
  }
}

export async function DELETE(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'GET, POST, DELETE, OPTIONS');

  if (!isTrustedOrigin(req, false)) {
    return jsonError(403, 'Untrusted request origin', corsHeaders);
  }

  const identity = authenticateAgentRequest(req);
  if (!identity) {
    return jsonError(401, 'Missing or invalid Bearer API key', {
      ...corsHeaders,
      'WWW-Authenticate': 'Bearer',
    });
  }

  const rl = checkRateLimit({
    bucket: 'agent_annotate_write',
    key: identity.id,
    limit: getRateLimitNumber('RATE_LIMIT_AGENT_WRITE_PER_MIN', 10),
  });
  const headers = { ...corsHeaders, ...rateLimitHeaders(rl) };

  if (!rl.allowed) {
    return jsonError(429, 'Annotation write rate limit exceeded', headers);
  }

  const { searchParams } = new URL(req.url);
  const parsed = DeleteAnnotationQuerySchema.safeParse({
    symbol: searchParams.get('symbol') ?? undefined,
    id: searchParams.get('id') ?? undefined,
    scope: searchParams.get('scope') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), {
      status: 400,
      headers,
    });
  }

  const { symbol, id, scope } = parsed.data;

  if (id) {
    const result = deleteAnnotation(symbol, id, identity.id, identity.isAdmin);
    if (result === 'forbidden') {
      return jsonError(
        403,
        'Forbidden: annotation belongs to another identity',
        headers
      );
    }
    if (result === 'not_found') {
      return jsonError(404, 'Annotation not found', headers);
    }
    return NextResponse.json({ status: 'deleted', id }, { headers });
  }

  const clearResult = clearAnnotations(
    symbol,
    identity.id,
    identity.isAdmin,
    scope
  );
  if (clearResult === 'forbidden') {
    return jsonError(
      403,
      'Forbidden: admin API key required to clear all annotations',
      headers
    );
  }

  return NextResponse.json(
    {
      status: 'cleared',
      symbol,
      scope,
      clearedCount: clearResult.clearedCount,
    },
    { headers }
  );
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req, 'GET, POST, DELETE, OPTIONS'),
  });
}
