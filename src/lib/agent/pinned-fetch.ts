import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

export interface PinnedFetchResponse {
  status: number;
  headers: Headers;
  body: Buffer;
}

/**
 * Performs an HTTP(S) GET request pinned directly to a pre-validated IP address
 * via a custom `lookup` callback, eliminating DNS Rebinding (TOCTOU) between
 * SSRF validation and socket connection while preserving Host header and TLS SNI.
 */
export function fetchWithPinnedIp(
  targetUrl: URL,
  pinnedIp: string,
  options: {
    headers?: Record<string, string>;
    maxBytes: number;
    signal?: AbortSignal;
    rejectIfExceedsMax?: boolean;
  }
): Promise<PinnedFetchResponse> {
  return new Promise((resolve, reject) => {
    const isHttps = targetUrl.protocol === 'https:';
    const family = net.isIPv6(pinnedIp) ? 6 : 4;
    const transport = isHttps ? https : http;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const req = transport.request(
      targetUrl,
      {
        method: 'GET',
        headers: options.headers,
        signal: options.signal,
        ...(isHttps ? { servername: targetUrl.hostname } : {}),
        lookup: (_hostname, lookupOpts, cb) => {
          const callback = typeof lookupOpts === 'function' ? lookupOpts : cb;
          const all = typeof lookupOpts === 'object' && lookupOpts?.all;
          if (all) {
            (callback as (err: null, addresses: Array<{ address: string; family: number }>) => void)(
              null,
              [{ address: pinnedIp, family }]
            );
          } else {
            (callback as (err: null, address: string, family: number) => void)(null, pinnedIp, family);
          }
        },
      },
      (res) => {
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else if (typeof v === 'string') {
            headers.set(k, v);
          }
        }

        const status = res.statusCode || 0;
        if (status >= 300 && status < 400) {
          res.resume();
          if (!settled) {
            settled = true;
            resolve({ status, headers, body: Buffer.alloc(0) });
          }
          return;
        }

        const declaredLen = Number(headers.get('content-length') || '0');
        if (options.rejectIfExceedsMax && Number.isFinite(declaredLen) && declaredLen > options.maxBytes) {
          res.destroy();
          fail(new Error(`MAX_BYTES_EXCEEDED:${options.maxBytes}`));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        let truncated = false;

        res.on('data', (chunk: Buffer) => {
          if (settled || truncated) return;
          const remaining = options.maxBytes - total;
          if (options.rejectIfExceedsMax && total + chunk.byteLength > options.maxBytes) {
            res.destroy();
            fail(new Error(`MAX_BYTES_EXCEEDED:${options.maxBytes}`));
            return;
          }
          if (chunk.byteLength >= remaining) {
            if (remaining > 0) {
              chunks.push(chunk.subarray(0, remaining));
              total += remaining;
            }
            truncated = true;
            res.destroy();
            if (!settled) {
              settled = true;
              resolve({ status, headers, body: Buffer.concat(chunks) });
            }
            return;
          }
          chunks.push(chunk);
          total += chunk.byteLength;
        });

        res.on('end', () => {
          if (!settled) {
            settled = true;
            resolve({ status, headers, body: Buffer.concat(chunks) });
          }
        });

        res.on('error', (err) => {
          if (!truncated) fail(err);
        });
      }
    );

    req.on('error', (err) => fail(err));
    req.end();
  });
}
