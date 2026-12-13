import { NextRequest, NextResponse } from 'next/server';
import {
  addAnnotation,
  AnnotationLimitError,
  clearAnnotations,
  deleteAnnotation,
} from '@/lib/market-store';
import {
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  getRateLimitNumber,
  jsonError,
  rateLimitHeaders,
  verifyUiSessionAndCsrf,
} from '@/lib/security';
import {
  CreateAnnotationSchema,
  DeleteAnnotationQuerySchema,
  formatZodError,
  MalformedJsonError,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
} from '@/lib/validation';

export async function POST(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'POST, DELETE, OPTIONS');
  const identity = verifyUiSessionAndCsrf(req);
  if (!identity) {
    return jsonError(403, 'Invalid UI session or CSRF token', corsHeaders);
  }

  const rl = checkRateLimit({
    bucket: 'ui_annotate_write',
    key: `${identity.id}:${getClientIp(req)}`,
    limit: getRateLimitNumber('RATE_LIMIT_AGENT_WRITE_PER_MIN', 10) * 2,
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
      author: 'human',
      ownerId: identity.id,
    });

    return NextResponse.json(
      {
        status: 'ok',
        annotation: {
          id: annotation.id,
          symbol: annotation.symbol,
          type: annotation.type,
          price: annotation.price,
          time: annotation.time,
          label: annotation.label,
          color: annotation.color,
          side: annotation.side,
          shape: annotation.shape,
          author: annotation.author,
          createdAt: annotation.createdAt,
        },
      },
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
  const corsHeaders = buildCorsHeaders(req, 'POST, DELETE, OPTIONS');
  const identity = verifyUiSessionAndCsrf(req);
  if (!identity) {
    return jsonError(403, 'Invalid UI session or CSRF token', corsHeaders);
  }

  const rl = checkRateLimit({
    bucket: 'ui_annotate_write',
    key: `${identity.id}:${getClientIp(req)}`,
    limit: getRateLimitNumber('RATE_LIMIT_AGENT_WRITE_PER_MIN', 10) * 2,
  });
  const headers = { ...corsHeaders, ...rateLimitHeaders(rl) };
  if (!rl.allowed) {
    return jsonError(429, 'Annotation write rate limit exceeded', headers);
  }

  const { searchParams } = new URL(req.url);
  const parsed = DeleteAnnotationQuerySchema.safeParse({
    symbol: searchParams.get('symbol') ?? undefined,
    id: searchParams.get('id') ?? undefined,
    scope: 'own',
  });

  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), {
      status: 400,
      headers,
    });
  }

  const { symbol, id } = parsed.data;
  if (id) {
    const result = deleteAnnotation(symbol, id, identity.id, false);
    if (result === 'forbidden') {
      return jsonError(
        403,
        'Cannot remove agent-owned annotation without admin credentials',
        headers
      );
    }
    if (result === 'not_found') {
      return jsonError(404, 'Annotation not found', headers);
    }
    return NextResponse.json({ status: 'deleted', id }, { headers });
  }

  const cleared = clearAnnotations(symbol, identity.id, false, 'own');
  if (cleared === 'forbidden') {
    return jsonError(403, 'Forbidden', headers);
  }
  return NextResponse.json(
    { status: 'cleared', symbol, clearedCount: cleared.clearedCount },
    { headers }
  );
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req, 'POST, DELETE, OPTIONS'),
  });
}

