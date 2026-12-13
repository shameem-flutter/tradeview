import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DELETE as deleteAnnotate,
  POST as postAnnotate,
} from '@/app/api/agent/annotate/route';
import { GET as getAgentChart } from '@/app/api/agent/chart/route';
import { GET as getHistory } from '@/app/api/market/history/route';
import { GET as getStream } from '@/app/api/market/stream/route';
import { resetMarketStoreForTests } from '@/lib/market-store';
import { resetSecurityStateForTests } from '@/lib/security';

const AGENT_A_KEY = 'agent_a_super_secret_token_123456';
const AGENT_B_KEY = 'agent_b_super_secret_token_654321';
const ADMIN_KEY = 'admin_root_super_secret_token_999999';

function makeJsonReq(
  url: string,
  method: string,
  body: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('Security Controls & Input Validation', () => {
  const origKeys = process.env.AGENT_API_KEYS;
  const origAdmin = process.env.ADMIN_API_KEY;
  const origRateWrite = process.env.RATE_LIMIT_AGENT_WRITE_PER_MIN;
  const origRateHistory = process.env.RATE_LIMIT_HISTORY_PER_MIN;
  const origDemo = process.env.ALLOW_DEMO_MODE;

  beforeEach(() => {
    resetMarketStoreForTests();
    resetSecurityStateForTests();
    process.env.AGENT_API_KEYS = `alpha:${AGENT_A_KEY},beta:${AGENT_B_KEY}`;
    process.env.ADMIN_API_KEY = ADMIN_KEY;
    process.env.RATE_LIMIT_AGENT_WRITE_PER_MIN = '10';
    process.env.RATE_LIMIT_HISTORY_PER_MIN = '30';
    process.env.ALLOW_DEMO_MODE = 'true';
  });

  afterEach(() => {
    process.env.AGENT_API_KEYS = origKeys;
    process.env.ADMIN_API_KEY = origAdmin;
    process.env.RATE_LIMIT_AGENT_WRITE_PER_MIN = origRateWrite;
    process.env.RATE_LIMIT_HISTORY_PER_MIN = origRateHistory;
    process.env.ALLOW_DEMO_MODE = origDemo;
  });

  it('rejects unauthenticated and invalid Bearer token annotation writes with 401', async () => {
    const unauth = await postAnnotate(
      makeJsonReq('http://localhost/api/agent/annotate', 'POST', {
        symbol: 'AAPL',
        type: 'horizontal_line',
        price: 245,
        label: 'Support',
      })
    );
    expect(unauth.status).toBe(401);

    const invalidToken = await postAnnotate(
      makeJsonReq(
        'http://localhost/api/agent/annotate',
        'POST',
        {
          symbol: 'AAPL',
          type: 'horizontal_line',
          price: 245,
          label: 'Support',
        },
        { Authorization: 'Bearer wrong-token' }
      )
    );
    expect(invalidToken.status).toBe(401);
  });

  it('enforces annotation ownership and admin-only clear all', async () => {
    const createRes = await postAnnotate(
      makeJsonReq(
        'http://localhost/api/agent/annotate',
        'POST',
        {
          symbol: 'AAPL',
          type: 'horizontal_line',
          price: 245.5,
          label: 'S1',
          color: '#089981',
        },
        { Authorization: `Bearer ${AGENT_A_KEY}` }
      )
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      annotation: { id: string; author: string };
    };
    expect(created.annotation.author).toBe('agent');

    // Agent B cannot delete Agent A's annotation
    const forbiddenDel = await deleteAnnotate(
      new NextRequest(
        `http://localhost/api/agent/annotate?symbol=AAPL&id=${created.annotation.id}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${AGENT_B_KEY}` },
        }
      )
    );
    expect(forbiddenDel.status).toBe(403);

    // Non-admin cannot clear all annotations
    const forbiddenClearAll = await deleteAnnotate(
      new NextRequest(
        'http://localhost/api/agent/annotate?symbol=AAPL&scope=all',
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${AGENT_B_KEY}` },
        }
      )
    );
    expect(forbiddenClearAll.status).toBe(403);

    // Agent A can delete its own annotation
    const ownerDel = await deleteAnnotate(
      new NextRequest(
        `http://localhost/api/agent/annotate?symbol=AAPL&id=${created.annotation.id}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${AGENT_A_KEY}` },
        }
      )
    );
    expect(ownerDel.status).toBe(200);

    // Admin can clear all
    const adminClear = await deleteAnnotate(
      new NextRequest(
        'http://localhost/api/agent/annotate?symbol=AAPL&scope=all',
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${ADMIN_KEY}` },
        }
      )
    );
    expect(adminClear.status).toBe(200);
  });

  it('rejects invalid symbols, invalid prices, XSS payloads, extra props, and oversized bodies', async () => {
    const auth = { Authorization: `Bearer ${AGENT_A_KEY}` };

    // Invalid symbol on history & agent chart
    const badSymbolHist = await getHistory(
      new NextRequest('http://localhost/api/market/history?symbol=<script>alert(1)</script>')
    );
    expect(badSymbolHist.status).toBe(400);

    const badOutputSize = await getHistory(
      new NextRequest('http://localhost/api/market/history?symbol=AAPL&outputsize=NaN')
    );
    expect(badOutputSize.status).toBe(400);

    const badAgentLimit = await getAgentChart(
      new NextRequest('http://localhost/api/agent/chart?symbol=AAPL&limit=9999')
    );
    expect(badAgentLimit.status).toBe(400);

    // Negative price
    const negPrice = await postAnnotate(
      makeJsonReq(
        'http://localhost/api/agent/annotate',
        'POST',
        {
          symbol: 'AAPL',
          type: 'horizontal_line',
          price: -10,
          label: 'Bad',
          color: '#089981',
        },
        auth
      )
    );
    expect(negPrice.status).toBe(400);

    // XSS payload in label
    const xssLabel = await postAnnotate(
      makeJsonReq(
        'http://localhost/api/agent/annotate',
        'POST',
        {
          symbol: 'AAPL',
          type: 'horizontal_line',
          price: 200,
          label: '<img src=x onerror=alert(1)>',
          color: '#089981',
        },
        auth
      )
    );
    expect(xssLabel.status).toBe(400);

    // Client-supplied author property rejected by .strict()
    const extraProp = await postAnnotate(
      makeJsonReq(
        'http://localhost/api/agent/annotate',
        'POST',
        {
          symbol: 'AAPL',
          type: 'horizontal_line',
          price: 200,
          label: 'Valid',
          color: '#089981',
          author: 'human',
        },
        auth
      )
    );
    expect(extraProp.status).toBe(400);

    // Oversized body (>8192 bytes)
    const oversized = await postAnnotate(
      makeJsonReq(
        'http://localhost/api/agent/annotate',
        'POST',
        '{"symbol":"AAPL","type":"horizontal_line","price":200,"label":"' +
          'A'.repeat(9000) +
          '"}',
        auth
      )
    );
    expect(oversized.status).toBe(413);
  });

  it('enforces rate limits on write endpoints and SSE concurrent connection limits', async () => {
    process.env.RATE_LIMIT_AGENT_WRITE_PER_MIN = '2';

    for (let i = 0; i < 2; i++) {
      const ok = await postAnnotate(
        makeJsonReq(
          'http://localhost/api/agent/annotate',
          'POST',
          {
            symbol: 'AAPL',
            type: 'horizontal_line',
            price: 240 + i,
            label: `L${i}`,
            color: '#089981',
          },
          { Authorization: `Bearer ${AGENT_A_KEY}` }
        )
      );
      expect(ok.status).toBe(201);
    }

    const limited = await postAnnotate(
      makeJsonReq(
        'http://localhost/api/agent/annotate',
        'POST',
        {
          symbol: 'AAPL',
          type: 'horizontal_line',
          price: 243,
          label: 'L3',
          color: '#089981',
        },
        { Authorization: `Bearer ${AGENT_A_KEY}` }
      )
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBeTruthy();

    // SSE connection cap per IP (default 5)
    process.env.TWELVEDATA_API_KEY = '';
    const controllers: AbortController[] = [];
    for (let i = 0; i < 5; i++) {
      const ac = new AbortController();
      controllers.push(ac);
      const res = await getStream(
        new NextRequest('http://localhost/api/market/stream?symbol=AAPL&sim=0', {
          headers: { 'x-forwarded-for': '203.0.113.10' },
          signal: ac.signal,
        })
      );
      expect(res.status).toBe(200);
    }

    const capped = await getStream(
      new NextRequest('http://localhost/api/market/stream?symbol=AAPL&sim=0', {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      })
    );
    expect(capped.status).toBe(429);

    for (const ac of controllers) ac.abort();
  });
});

