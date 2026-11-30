import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { UpstreamError } from '../errors';

const BLOCKED_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  '169.254.169.254',
  '100.100.100.200',
  'fd00:ec2::254',
  '0.0.0.0'
]);

const DEFAULT_TIMEOUT = 8_000;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

export interface UpstreamRequest {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string | URLSearchParams | Uint8Array;
  timeoutMs?: number;
  maxRedirects?: number;
}

export interface UpstreamResponse {
  status: number;
  ok: boolean;
  headers: Headers;
  buffer: Uint8Array;
  text: string;
  json?: unknown;
}

async function assertSafeDestination(url: URL): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UpstreamError('Service', undefined, 'Only http and https URLs are supported', 'invalid');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (BLOCKED_HOSTS.has(host)) throw new UpstreamError('Service', undefined, 'That destination is blocked', 'invalid');
  if (isIP(host)) return;
  try {
    const addresses = await dnsLookup(host, { all: true, verbatim: true });
    if (addresses.some((entry) => BLOCKED_HOSTS.has(entry.address.toLowerCase()))) {
      throw new UpstreamError('Service', undefined, 'That destination resolves to a blocked address', 'invalid');
    }
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    throw new UpstreamError('Service', undefined, `Could not resolve ${host}`, 'network');
  }
}

function timeoutSignal(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

function friendlyNetworkMessage(error: unknown): string {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return 'The server did not respond in time';
  }
  return 'Could not reach the server';
}

export async function upstreamRequest(serviceName: string, request: UpstreamRequest): Promise<UpstreamResponse> {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    throw new UpstreamError(serviceName, undefined, 'Invalid server URL', 'invalid');
  }
  const maxRedirects = request.maxRedirects ?? 3;
  for (let redirects = 0; ; redirects++) {
    await assertSafeDestination(url);
    let response: Response;
    try {
      response = await fetch(url, {
        method: request.method ?? 'GET',
        headers: request.headers,
        body: request.body,
        redirect: 'manual',
        signal: timeoutSignal(request.timeoutMs ?? DEFAULT_TIMEOUT)
      });
    } catch (error) {
      throw new UpstreamError(serviceName, undefined, friendlyNetworkMessage(error), 'network');
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (location && redirects < maxRedirects) {
        const next = new URL(location, url);
        if (next.hostname !== url.hostname) {
          throw new UpstreamError(serviceName, response.status, 'The server redirected to another host', 'invalid');
        }
        url = next;
        continue;
      }
    }
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > MAX_RESPONSE_BYTES) {
      throw new UpstreamError(serviceName, response.status, 'The server response was too large', 'invalid');
    }
    const text = new TextDecoder().decode(buffer);
    let json: unknown;
    if ((response.headers.get('content-type') ?? '').includes('json') || looksLikeJson(text)) {
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
    }
    return {
      status: response.status,
      ok: response.ok,
      headers: response.headers,
      buffer,
      text,
      ...(json !== undefined ? { json } : {})
    };
  }
}

function looksLikeJson(text: string): boolean {
  const first = text.trimStart()[0];
  return first === '{' || first === '[';
}

export function upstreamHttpError(serviceName: string, status: number): UpstreamError {
  if (status === 401 || status === 403) {
    return new UpstreamError(serviceName, status, 'Authentication failed. Check the API key or login.', 'auth');
  }
  if (status === 404) {
    return new UpstreamError(serviceName, status, 'The server does not expose the expected API. Check the URL and version.', 'http');
  }
  if (status === 429) {
    return new UpstreamError(serviceName, status, 'The server is rate limiting requests. Try again shortly.', 'http');
  }
  if (status >= 500) {
    return new UpstreamError(serviceName, status, `The server returned an error (HTTP ${status}).`, 'http');
  }
  return new UpstreamError(serviceName, status, `The request was rejected (HTTP ${status}).`, 'http');
}

export async function requestJson<T>(serviceName: string, request: UpstreamRequest): Promise<T> {
  const response = await upstreamRequest(serviceName, request);
  if (response.status === 401 || response.status === 403) {
    throw upstreamHttpError(serviceName, response.status);
  }
  if (!response.ok) throw upstreamHttpError(serviceName, response.status);
  if (response.json === undefined) {
    throw new UpstreamError(serviceName, response.status, 'The server returned an unexpected response', 'invalid');
  }
  return response.json as T;
}

export function withQuery(url: string, params: Record<string, string | number | boolean | undefined>): string {
  const target = new URL(url);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) target.searchParams.set(key, String(value));
  }
  return target.toString();
}

export async function fetchUpstreamImage(
  serviceName: string,
  url: string,
  headers: Record<string, string>
): Promise<{ buffer: Uint8Array; contentType: string }> {
  const response = await upstreamRequest(serviceName, {
    url,
    headers,
    timeoutMs: 10_000,
    maxRedirects: 2
  });
  if (!response.ok) throw upstreamHttpError(serviceName, response.status);
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/')) {
    throw new UpstreamError(serviceName, response.status, 'The server did not return an image', 'invalid');
  }
  return { buffer: response.buffer, contentType };
}
