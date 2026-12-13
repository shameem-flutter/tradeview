import { NextResponse } from 'next/server';
import { getStoreStats, isDemoModeAllowed } from '@/lib/market-store';
import { getTotalActiveSseConnections } from '@/lib/security';
import { getWsHubStatus, isUpstreamWsEnabled } from '@/lib/ws-hub';

export async function GET() {
  const ws = getWsHubStatus();
  const store = getStoreStats();

  const ingestionMode = process.env.MARKET_WORKER_URL
    ? 'worker_proxy'
    : isUpstreamWsEnabled()
      ? 'persistent_ws'
      : 'serverless_rest';

  return NextResponse.json(
    {
      status: 'ok',
      uptimeSec: Math.round(process.uptime()),
      ingestionMode,
      demoModeAllowed: isDemoModeAllowed(),
      ws,
      store,
      sseActiveConnections: getTotalActiveSseConnections(),
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

