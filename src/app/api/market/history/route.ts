import { NextRequest, NextResponse } from 'next/server';
import {
  getAnnotations,
  getTimeSeries,
  MarketFeedError,
} from '@/lib/market-store';
import {
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  getRateLimitNumber,
  jsonError,
  rateLimitHeaders,
} from '@/lib/security';
import { formatZodError, HistoryQuerySchema } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'GET, OPTIONS');
  const ip = getClientIp(req);
  const rl = checkRateLimit({
    bucket: 'market_history',
    key: ip,
    limit: getRateLimitNumber('RATE_LIMIT_HISTORY_PER_MIN', 30),
  });
  const headers = { ...corsHeaders, ...rateLimitHeaders(rl) };

  if (!rl.allowed) {
    return jsonError(429, 'Rate limit exceeded for market history', headers);
  }

  const { searchParams } = new URL(req.url);
  const parsed = HistoryQuerySchema.safeParse({
    symbol: searchParams.get('symbol') ?? undefined,
    interval: searchParams.get('interval') ?? undefined,
    outputsize: searchParams.get('outputsize') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), {
      status: 400,
      headers,
    });
  }

  const { symbol, interval, outputsize } = parsed.data;

  try {
    const data = await getTimeSeries(symbol, interval, outputsize);
    const annotations = getAnnotations(symbol).map((ann) => ({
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
    }));

    return NextResponse.json(
      {
        ...data,
        annotations,
      },
      {
        headers: {
          ...headers,
          'Cache-Control':
            data.dataStatus === 'simulated'
              ? 'no-store'
              : 'public, max-age=5, stale-while-revalidate=10',
        },
      }
    );
  } catch (err) {
    if (err instanceof MarketFeedError) {
      return jsonError(err.statusCode, err.message, {
        ...headers,
        'Cache-Control': 'no-store',
      });
    }
    return jsonError(500, 'Internal market data error', {
      ...headers,
      'Cache-Control': 'no-store',
    });
  }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req, 'GET, OPTIONS'),
  });
}
