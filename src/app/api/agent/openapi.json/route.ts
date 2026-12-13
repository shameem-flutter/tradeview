import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const origin = new URL(req.url).origin;

  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'Market Terminal AI Agent API',
      version: '1.1.0',
      description:
        'Authenticated machine-readable market charting API. Enables AI agents to inspect OHLCV candles, descriptive technical indicators, support/resistance levels, and publish owned annotations onto the live chart.',
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description:
            'Agent or Admin API key passed via Authorization: Bearer <token>',
        },
      },
    },
    paths: {
      '/api/health': {
        get: {
          summary: 'Service health and ingestion mode status',
          responses: {
            '200': { description: 'Service health snapshot' },
          },
        },
      },
      '/api/market/history': {
        get: {
          summary: 'Fetch normalized historical OHLCV bars',
          parameters: [
            { name: 'symbol', in: 'query', schema: { type: 'string', default: 'AAPL' } },
            {
              name: 'interval',
              in: 'query',
              schema: {
                type: 'string',
                enum: ['1min', '5min', '15min', '1h', '1day'],
                default: '1min',
              },
            },
            {
              name: 'outputsize',
              in: 'query',
              schema: { type: 'integer', minimum: 20, maximum: 500, default: 150 },
            },
          ],
          responses: {
            '200': { description: 'Normalized OHLCV history and active annotations' },
            '400': { description: 'Validation error' },
            '429': { description: 'Rate limit exceeded' },
          },
        },
      },
      '/api/agent/chart': {
        get: {
          summary: 'Read semantic chart state and technical indicators',
          parameters: [
            { name: 'symbol', in: 'query', schema: { type: 'string', default: 'AAPL' } },
            {
              name: 'interval',
              in: 'query',
              schema: {
                type: 'string',
                enum: ['1min', '5min', '15min', '1h', '1day'],
                default: '1min',
              },
            },
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
            },
          ],
          responses: {
            '200': {
              description:
                'Structured market summary, indicator methodology, levels, annotations, and recent candles.',
            },
            '400': { description: 'Validation error' },
            '429': { description: 'Rate limit exceeded' },
          },
        },
      },
      '/api/agent/annotate': {
        get: {
          summary: 'List annotations for a symbol',
          parameters: [
            { name: 'symbol', in: 'query', schema: { type: 'string', default: 'AAPL' } },
          ],
          responses: {
            '200': { description: 'Active annotations for symbol' },
          },
        },
        post: {
          summary: 'Draw a horizontal level or marker onto the live chart',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['symbol', 'type', 'label'],
                  properties: {
                    symbol: { type: 'string', example: 'AAPL' },
                    type: { type: 'string', enum: ['horizontal_line', 'marker'] },
                    price: { type: 'number', exclusiveMinimum: 0, example: 245.5 },
                    time: { type: 'integer', example: 1765468740 },
                    label: { type: 'string', maxLength: 48, example: 'Support S1' },
                    color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$', example: '#089981' },
                    side: { type: 'string', enum: ['aboveBar', 'belowBar'] },
                    shape: { type: 'string', enum: ['arrowUp', 'arrowDown', 'circle'] },
                  },
                },
              },
            },
          },
          responses: {
            '201': { description: 'Annotation created and broadcast via SSE.' },
            '400': { description: 'Validation error' },
            '401': { description: 'Missing or invalid Bearer token' },
            '413': { description: 'Payload too large' },
            '429': { description: 'Rate or annotation cap exceeded' },
          },
        },
        delete: {
          summary: 'Delete an owned annotation or clear annotations',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'symbol', in: 'query', schema: { type: 'string', default: 'AAPL' } },
            { name: 'id', in: 'query', schema: { type: 'string' } },
            {
              name: 'scope',
              in: 'query',
              schema: { type: 'string', enum: ['own', 'all'], default: 'own' },
            },
          ],
          responses: {
            '200': { description: 'Annotation(s) deleted' },
            '401': { description: 'Missing or invalid Bearer token' },
            '403': { description: 'Forbidden (not owner or admin)' },
            '404': { description: 'Annotation not found' },
          },
        },
      },
    },
  };

  return NextResponse.json(spec, {
    headers: { 'Cache-Control': 'public, max-age=60' },
  });
}
