import { useEffect, useRef } from 'react';

/**
 * A campfire drawn with particles on a canvas (rest cinematic): flame tongues rising and shrinking
 * from yellow-white to deep red, sparks drifting up, a flickering glow on the ground and charred logs.
 * Fills its parent; pauses itself when the tab is hidden (rAF), honours prefers-reduced-motion.
 */

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  spark: boolean;
}

export function CampfireCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth;
      h = cv.clientHeight;
      cv.width = Math.max(1, Math.round(w * dpr));
      cv.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const ps: P[] = [];
    const spawn = (spark: boolean): P => {
      const base = h * 0.8;
      const spread = w * (spark ? 0.18 : 0.2);
      // flames start packed in the middle of the log pile (a narrow gaussian-ish spread)
      const off = ((Math.random() + Math.random() + Math.random()) / 3 - 0.5) * 2 * spread;
      const max = spark ? 1.2 + Math.random() * 1.6 : 0.45 + Math.random() * 0.45;
      return {
        x: w / 2 + off,
        y: base - Math.random() * h * 0.04,
        vx: (Math.random() - 0.5) * w * (spark ? 0.25 : 0.08) - off * 0.35,
        vy: -h * (spark ? 0.35 + Math.random() * 0.35 : 0.4 + Math.random() * 0.4),
        life: 0,
        max,
        r: spark ? 0.6 + Math.random() * 1.2 : w * (0.07 + Math.random() * 0.06),
        spark,
      };
    };

    // flame colour by age: white-yellow core → orange → red → fades out
    const flame = (t: number, a: number) => {
      const g = Math.round(235 - 190 * t);
      const b = Math.round(150 * Math.max(0, 1 - t * 3));
      return `rgba(255,${g},${b},${a})`;
    };

    function drawLogs(time: number) {
      const cx = w / 2;
      const y = h * 0.84;
      const L = w * 0.5;
      const th = Math.max(5, h * 0.06);
      ctx!.save();
      ctx!.lineCap = 'round';
      for (const [ang, dx] of [
        [-0.32, -0.02],
        [0.3, 0.02],
        [0.05, 0],
      ] as const) {
        ctx!.save();
        ctx!.translate(cx + dx * w, y);
        ctx!.rotate(ang);
        const grd = ctx!.createLinearGradient(0, -th / 2, 0, th / 2);
        grd.addColorStop(0, '#6b4424');
        grd.addColorStop(0.5, '#3b2412');
        grd.addColorStop(1, '#1a0f07');
        ctx!.strokeStyle = grd;
        ctx!.lineWidth = th;
        ctx!.beginPath();
        ctx!.moveTo(-L / 2, 0);
        ctx!.lineTo(L / 2, 0);
        ctx!.stroke();
        // glowing embers along the log
        const glow = 0.45 + 0.25 * Math.sin(time * 3.1 + dx * 50);
        ctx!.strokeStyle = `rgba(255,${90 + Math.round(40 * glow)},20,${0.35 * glow})`;
        ctx!.lineWidth = th * 0.3;
        ctx!.beginPath();
        ctx!.moveTo(-L * 0.18, -th * 0.15);
        ctx!.lineTo(L * 0.18, -th * 0.15);
        ctx!.stroke();
        ctx!.restore();
      }
      ctx!.restore();
    }

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);

      // ground glow, flickering
      const flick = 0.85 + 0.1 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23 + 1.3);
      // a flat ellipse that fades out inside the canvas (no hard edge at its border)
      ctx.save();
      ctx.translate(w / 2, h * 0.8);
      ctx.scale(1, 0.38);
      const R = w * 0.48 * flick;
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      glow.addColorStop(0, 'rgba(255,150,50,0.5)');
      glow.addColorStop(0.45, 'rgba(255,90,20,0.16)');
      glow.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // spawn: steady flames, occasional sparks
      acc += dt;
      const rate = reduced ? 50 : 200;
      while (acc > 1 / rate) {
        acc -= 1 / rate;
        ps.push(spawn(Math.random() < 0.06));
      }

      drawLogs(t);

      ctx.globalCompositeOperation = 'lighter';
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life += dt;
        const k = p.life / p.max;
        if (k >= 1 || p.y < -10) {
          ps.splice(i, 1);
          continue;
        }
        if (p.spark) {
          p.vx += Math.sin(t * 4 + p.y * 0.05) * w * 0.4 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          ctx.fillStyle = `rgba(255,${Math.round(200 - 100 * k)},80,${1 - k})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        // flames pull toward the centre line as they rise (a tongue shape) and wobble
        p.vx += (w / 2 - p.x) * 1.1 * dt + Math.sin(t * 7 + p.x * 0.1) * w * 0.15 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const r = p.r * (1 - k * 0.75);
        const a = (1 - k) * 0.5;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, flame(k, a));
        g.addColorStop(1, flame(Math.min(1, k + 0.2), 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
