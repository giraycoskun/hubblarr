export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: unknown
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export class UpstreamError extends Error {
  constructor(
    readonly serviceName: string,
    readonly status: number | undefined,
    message: string,
    readonly kind: 'network' | 'timeout' | 'auth' | 'http' | 'invalid' = 'http'
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
