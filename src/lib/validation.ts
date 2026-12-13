import { z } from 'zod';

export const VALID_INTERVALS = ['1min', '5min', '15min', '1h', '1day'] as const;

export const SYMBOL_REGEX = /^[A-Z0-9]{1,10}([./:-][A-Z0-9]{1,10})?$/;

export const SymbolSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'Symbol is required')
  .max(21, 'Symbol is too long')
  .regex(SYMBOL_REGEX, 'Invalid ticker symbol format');

export const IntervalSchema = z.enum(VALID_INTERVALS);

export const OutputSizeSchema = z
  .union([z.string(), z.number()])
  .transform((val) => (typeof val === 'number' ? val : Number(val)))
  .refine((n) => Number.isInteger(n) && Number.isFinite(n), {
    message: 'outputsize must be a valid integer',
  })
  .refine((n) => n >= 20 && n <= 500, {
    message: 'outputsize must be between 20 and 500',
  });

export const AgentLimitSchema = z
  .union([z.string(), z.number()])
  .transform((val) => (typeof val === 'number' ? val : Number(val)))
  .refine((n) => Number.isInteger(n) && Number.isFinite(n), {
    message: 'limit must be a valid integer',
  })
  .refine((n) => n >= 1 && n <= 100, {
    message: 'limit must be between 1 and 100',
  });

export const HistoryQuerySchema = z.object({
  symbol: SymbolSchema.default('AAPL'),
  interval: IntervalSchema.default('1min'),
  outputsize: OutputSizeSchema.default(150),
});

export const AgentChartQuerySchema = z.object({
  symbol: SymbolSchema.default('AAPL'),
  interval: IntervalSchema.default('1min'),
  limit: AgentLimitSchema.default(20),
});

export const StreamQuerySchema = z.object({
  symbol: SymbolSchema.default('AAPL'),
  interval: IntervalSchema.default('1min'),
  sim: z.enum(['0', '1']).default('0'),
});

export const HexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'color must be a 6-digit hex string like #089981');

export const AnnotationLabelSchema = z
  .string()
  .trim()
  .min(1, 'label is required')
  .max(48, 'label must be 48 characters or fewer')
  .refine((s) => !/[<>]/.test(s), {
    message: 'label cannot contain < or > characters',
  })
  .refine((s) => !/[\x00-\x1f\x7f]/.test(s), {
    message: 'label cannot contain control characters',
  });

export const AnnotationIdSchema = z
  .string()
  .trim()
  .regex(/^ann_[a-zA-Z0-9_]{6,48}$/, 'Invalid annotation id format');

const HorizontalLineAnnotationSchema = z
  .object({
    symbol: SymbolSchema,
    type: z.literal('horizontal_line'),
    price: z
      .number()
      .finite('price must be finite')
      .positive('price must be greater than 0')
      .max(10_000_000, 'price exceeds allowed maximum'),
    label: AnnotationLabelSchema,
    color: HexColorSchema.default('#089981'),
  })
  .strict();

const MarkerAnnotationSchema = z
  .object({
    symbol: SymbolSchema,
    type: z.literal('marker'),
    time: z
      .number()
      .int('time must be an integer Unix timestamp in seconds')
      .positive('time must be positive')
      .max(4_102_444_800, 'time exceeds valid range'),
    label: AnnotationLabelSchema,
    color: HexColorSchema.default('#089981'),
    side: z.enum(['aboveBar', 'belowBar']).default('aboveBar'),
    shape: z.enum(['arrowUp', 'arrowDown', 'circle']).default('circle'),
  })
  .strict();

export const CreateAnnotationSchema = z.discriminatedUnion('type', [
  HorizontalLineAnnotationSchema,
  MarkerAnnotationSchema,
]);

export const DeleteAnnotationQuerySchema = z.object({
  symbol: SymbolSchema.default('AAPL'),
  id: AnnotationIdSchema.optional(),
  scope: z.enum(['own', 'all']).default('own'),
});

export const WsStatusEventSchema = z.object({
  event: z.enum(['subscribe-status', 'unsubscribe-status', 'status', 'heartbeat']),
  status: z.string().optional(),
  message: z.string().optional(),
  fails: z.unknown().nullable().optional(),
});

export const WsPriceEventSchema = z.object({
  event: z.literal('price'),
  symbol: SymbolSchema,
  timestamp: z.number().finite().positive(),
  price: z.number().finite().positive(),
  day_volume: z.number().finite().nonnegative().optional(),
});

export const MAX_JSON_BODY_BYTES = 8192;

export class PayloadTooLargeError extends Error {
  constructor(message = 'Request payload exceeds maximum allowed size') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

export class MalformedJsonError extends Error {
  constructor(message = 'Malformed JSON request body') {
    super(message);
    this.name = 'MalformedJsonError';
  }
}

export async function readJsonBodyWithLimit(
  req: Request,
  maxBytes = MAX_JSON_BODY_BYTES
): Promise<unknown> {
  const contentLength = req.headers.get('content-length');
  if (contentLength !== null) {
    const parsedLen = Number(contentLength);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    throw new PayloadTooLargeError();
  }

  if (!rawText.trim()) {
    throw new MalformedJsonError('Request body must not be empty');
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new MalformedJsonError();
  }
}

export function formatZodError(error: z.ZodError): {
  error: string;
  issues: { path: string; message: string }[];
} {
  return {
    error: 'Validation failed',
    issues: error.issues.slice(0, 6).map((issue) => ({
      path: issue.path.join('.') || 'body',
      message: issue.message,
    })),
  };
}

