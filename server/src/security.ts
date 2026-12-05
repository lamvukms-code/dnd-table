import { isDmMapFile, playerMapFileOf } from '@dnd-table/shared';
import type { IncomingMessage } from 'node:http';
import type { NextFunction, Request, Response } from 'express';

/**
 * Hardening for running the table on the open internet (e.g. behind a Cloudflare Tunnel): the real
 * client IP, simple rate limits, and security headers. Everything is in memory; a restart resets it.
 */

const LOOPBACK = /^(::1|127\.\d+\.\d+\.\d+|::ffff:127\.\d+\.\d+\.\d+)$/;

/**
 * The client's IP. A tunnel / reverse proxy (cloudflared, tailscale serve) connects from this machine,
 * so only then are its forwarding headers trusted; a direct client can't spoof them.
 */
/**
 * Map files only the DM may load: a labelled "_gm" / "_marked" copy whose players' image exists
 * (a lone DM image is all anyone has, so it stays public), and the library index (it lists them).
 * `path` is relative to /maps, e.g. "/campaign/town_gm.webp".
 */
export function isDmOnlyMapPath(path: string, exists: (rel: string) => boolean): boolean {
  let p = path;
  try {
    p = decodeURIComponent(path);
  } catch {
    /* malformed: test as is */
  }
  p = p.split('?')[0];
  // Windows serves "x_gm.webp::$DATA" (an NTFS stream) as the file itself: no map has a colon, so
  // treat any as DM-only. Trailing dots/spaces/slashes are dropped by Windows too.
  if (p.includes(':')) return true;
  p = p.replace(/[. /\\]+$/, '');
  if (/(^|\/)index[^/]*\.json$/i.test(p)) return true;
  if (!isDmMapFile(p)) return false;
  const player = playerMapFileOf(p).replace(/^\/+/, '');
  return !player.includes('..') && exists(player);
}

export function clientIp(req: IncomingMessage): string {
  const remote = req.socket.remoteAddress ?? '';
  if (!LOOPBACK.test(remote)) return remote;
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf) return cf.trim();
  const xff = req.headers['x-forwarded-for'];
  const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
  return first || remote;
}

/** "At most `max` hits per `windowMs` per key" (fixed window). */
export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  /** Count one hit; false = over the limit. */
  hit(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    if (!h || now >= h.reset) {
      this.hits.set(key, { n: 1, reset: now + this.windowMs });
      if (this.hits.size > 5000) this.sweep(now);
      return true;
    }
    h.n++;
    return h.n <= this.max;
  }

  /** Over the limit right now, without counting a hit. */
  blocked(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    return !!h && now < h.reset && h.n >= this.max;
  }

  private sweep(now: number): void {
    for (const [k, h] of this.hits) if (now >= h.reset) this.hits.delete(k);
  }
}

/** Express middleware: 429 once an IP passes `max` requests per `windowMs`. */
export function rateLimit(max: number, windowMs: number, message = 'Quá nhiều yêu cầu, thử lại sau ít phút') {
  const lim = new RateLimiter(max, windowMs);
  return (req: Request, res: Response, next: NextFunction) => {
    if (lim.hit(clientIp(req))) return next();
    res.status(429).json({ error: message });
  };
}

/**
 * Per-socket message budget (token bucket): bursts are fine (dragging a token streams previews),
 * a flood is not. `take()` false = drop the message.
 */
export class TokenBucket {
  private tokens: number;
  private last = Date.now();
  constructor(
    private capacity: number,
    private perSecond: number,
  ) {
    this.tokens = capacity;
  }

  take(now = Date.now()): boolean {
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/**
 * Security headers. The CSP allows only this site's own scripts (plus blob: for the audio worklet);
 * images, map backgrounds and dddice's API / sockets stay reachable from anywhere they live. The
 * table's own campaign pages (/campaign/*.html) carry a small inline script and Google Fonts.
 */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  const campaign = req.path.startsWith('/campaign/');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      `script-src 'self' blob:${campaign ? " 'unsafe-inline'" : ''}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      'img-src * data: blob:',
      "media-src 'self' blob: data:",
      "connect-src 'self' ws: wss: https:",
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  );
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=()');
  next();
}

/** A scenario chapter file name the DM may read: a plain "name.md" in the scenario folder, no path. */
export function isScenarioFileName(name: string): boolean {
  return /^[^/\\:*?"<>|]+\.md$/i.test(name) && !name.startsWith('.') && !name.includes('..');
}
