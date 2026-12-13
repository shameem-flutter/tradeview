import { NextRequest, NextResponse } from 'next/server';
import { analyzeMarketState } from '@/lib/indicators';
import {
  getAnnotations,
  getTimeSeries,
  MarketFeedError,
} from '@/lib/market-store';
import {
  authenticateAgentRequest,
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  getRateLimitNumber,
  jsonError,
  rateLimitHeaders,
} from '@/lib/security';
import { AgentChartQuerySchema, formatZodError } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'GET, OPTIONS');
  const identity = authenticateAgentRequest(req);
  const rateKey = identity ? identity.id : getClientIp(req);

  const rl = checkRateLimit({
    bucket: 'agent_chart',
    key: rateKey,
    limit: getRateLimitNumber('RATE_LIMIT_AGENT_READ_PER_MIN', 30),
  });
  const headers = { ...corsHeaders, ...rateLimitHeaders(rl) };

  if (!rl.allowed) {
    return jsonError(429, 'Rate limit exceeded for agent chart endpoint', headers);
  }

  const { searchParams } = new URL(req.url);
  const parsed = AgentChartQuerySchema.safeParse({
    symbol: searchParams.get('symbol') ?? undefined,
    interval: searchParams.get('interval') ?? undefined,
    limit: searchParams.get('limit') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), {
      status: 400,
      headers,
    });
  }

  const { symbol, interval, limit } = parsed.data;

  try {
    const data = await getTimeSeries(symbol, interval, 150);
    const analysis = analyzeMarketState(data.candles);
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
        schemaVersion: '1.1',
        symbol,
        interval,
        timestamp: new Date().toISOString(),
        fetchedAt: data.fetchedAt,
        source: data.source,
        data_status: data.dataStatus,
        meta: data.meta,
        analysis,
        annotations,
        recentCandles: data.candles.slice(-limit),
        agentActions: {
          annotate: {
            method: 'POST',
            endpoint: '/api/agent/annotate',
            auth: 'Bearer <AGENT_API_KEY>',
            description:
              'Draw a horizontal price level or bar marker onto the live chart.',
          },
          deleteAnnotation: {
            method: 'DELETE',
            endpoint: '/api/agent/annotate',
            auth: 'Bearer <AGENT_API_KEY>',
            description:
              'Delete an owned annotation by id, or clear own annotations.',
          },
          openApiSpec: '/api/agent/openapi.json',
        },
      },
      {
        headers: {
          ...headers,
          'Cache-Control': 'no-store',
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
    return jsonError(500, 'Internal agent analysis error', {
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
