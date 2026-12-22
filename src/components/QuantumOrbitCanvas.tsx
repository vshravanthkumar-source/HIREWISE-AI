import { useEffect, useRef } from 'react';

interface GlobeDot {
  bx: number;
  by: number;
  bz: number;
  color: string;
  rgb: string;
  size: number;
  phase: number;
}

interface OrbitConfig {
  radiusFactor: number;
  tiltX: number;
  tiltZ: number;
  speed: number;
  startAngle: number;
  dotColor: string;
  dotRgb: string;
}

const DOT_PALETTE = [
  { color: '#f5cf7a', rgb: '245, 207, 122' }, // champagne gold
  { color: '#7ff3e1', rgb: '127, 243, 225' }, // aqua
  { color: '#b25cff', rgb: '178, 92, 255' },  // violet
] as const;

const ORBIT_RINGS: OrbitConfig[] = [
  {
    radiusFactor: 1.24,
    tiltX: 1.18,
    tiltZ: -0.34,
    speed: 0.72,
    startAngle: 0.4,
    dotColor: '#f5cf7a',
    dotRgb: '245, 207, 122',
  },
  {
    radiusFactor: 1.38,
    tiltX: 0.92,
    tiltZ: 0.56,
    speed: -0.54,
    startAngle: 2.2,
    dotColor: '#7ff3e1',
    dotRgb: '127, 243, 225',
  },
  {
    radiusFactor: 1.50,
    tiltX: 1.32,
    tiltZ: 1.14,
    speed: 0.44,
    startAngle: 4.1,
    dotColor: '#b25cff',
    dotRgb: '178, 92, 255',
  },
];

function createGlobeDots(count: number): GlobeDot[] {
  const dots: GlobeDot[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const pick = DOT_PALETTE[i % 3];
    dots.push({
      bx: Math.cos(theta) * r,
      by: y,
      bz: Math.sin(theta) * r,
      color: pick.color,
      rgb: pick.rgb,
      size: i % 11 === 0 ? 2.5 : i % 4 === 0 ? 1.9 : 1.35,
      phase: (i * 0.37) % (Math.PI * 2),
    });
  }
  return dots;
}

function rotatePoint(x: number, y: number, z: number, rx: number, ry: number) {
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y2 = y * cx - z1 * sx;
  const z2 = y * sx + z1 * cx;
  return { x: x1, y: y2, z: z2 };
}

function projectOrbitPoint(angle: number, r: number, tiltX: number, tiltZ: number, mouseX: number, mouseY: number) {
  // Local circle in XY plane
  const lx = Math.cos(angle) * r;
  const ly = Math.sin(angle) * r;
  // Tilt X
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const y1 = ly * cx;
  const z1 = ly * sx;
  // Tilt Z
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);
  const x2 = lx * cz - y1 * sz;
  const y2 = lx * sz + y1 * cz;
  return rotatePoint(x2, y2, z1, mouseY * 0.25, mouseX * 0.28);
}

export function QuantumOrbitCanvas({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let isMobile = false;
    let dots: GlobeDot[] = [];

    const mouse = { tx: 0, ty: 0, x: 0, y: 0 };

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      isMobile = width < 768;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const targetCount = isMobile ? 180 : 420;
      if (dots.length !== targetCount) {
        dots = createGlobeDots(targetCount);
      }
    }

    function onMouseMove(e: MouseEvent) {
      if (isMobile) return;
      mouse.tx = (e.clientX / Math.max(1, width) - 0.5) * 2;
      mouse.ty = (e.clientY / Math.max(1, height) - 0.5) * 2;
    }

    function onMouseLeave() {
      mouse.tx = 0;
      mouse.ty = 0;
    }

    resize();

    function drawFrame(timeSec: number) {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      // Ease mouse response smoothly
      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;

      // Position globe: slightly left of center on desktop so card & globe harmonize
      const cx = isMobile ? width * 0.5 : width * 0.34;
      const cy = isMobile ? height * 0.30 : height * 0.50;
      const baseRadius = isMobile
        ? Math.min(width, height) * 0.30
        : Math.min(width * 0.22, height * 0.31);
      const perspective = baseRadius * 3.8;

      // Soft inner core aura
      const aura = ctx.createRadialGradient(cx, cy, baseRadius * 0.1, cx, cy, baseRadius * 1.48);
      aura.addColorStop(0, 'rgba(178, 92, 255, 0.14)');
      aura.addColorStop(0.5, 'rgba(11, 74, 87, 0.10)');
      aura.addColorStop(1, 'rgba(16, 6, 31, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.48, 0, Math.PI * 2);
      ctx.fill();

      // Back half of gold orbit rings
      const segments = isMobile ? 64 : 96;
      for (const ring of ORBIT_RINGS) {
        const rr = baseRadius * ring.radiusFactor;
        ctx.beginPath();
        for (let s = 0; s <= segments; s++) {
          const a = (s / segments) * Math.PI * 2;
          const p = projectOrbitPoint(a, rr, ring.tiltX, ring.tiltZ, mouse.x, mouse.y);
          const scale = perspective / (perspective + p.z);
          const sx = cx + p.x * scale;
          const sy = cy + p.y * scale;
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.strokeStyle = 'rgba(245, 207, 122, 0.22)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Compute & depth-sort globe dots
      const ry = timeSec * 0.24 + mouse.x * 0.55;
      const rx = 0.24 + Math.sin(timeSec * 0.16) * 0.12 + mouse.y * 0.42;

      const projected = dots.map((d) => {
        const r = rotatePoint(d.bx * baseRadius, d.by * baseRadius, d.bz * baseRadius, rx, ry);
        const scale = perspective / (perspective + r.z);
        return {
          x: cx + r.x * scale,
          y: cy + r.y * scale,
          z: r.z,
          scale,
          dot: d,
        };
      });

      projected.sort((a, b) => b.z - a.z);

      for (const pt of projected) {
        const depthNorm = (baseRadius - pt.z) / (baseRadius * 2); // 0 = far, 1 = near
        const twinkle = 0.78 + 0.22 * Math.sin(timeSec * 2.1 + pt.dot.phase);
        const alpha = Math.max(0.14, Math.min(0.95, (0.16 + depthNorm * 0.82) * twinkle));
        const r = Math.max(0.8, pt.dot.size * pt.scale * (0.72 + depthNorm * 0.48));

        if (depthNorm > 0.62) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${pt.dot.rgb}, ${alpha * 0.18})`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${pt.dot.rgb}, ${alpha})`;
        ctx.fill();
      }

      // Front highlight + travelling glowing dots on the three gold orbit rings
      for (const ring of ORBIT_RINGS) {
        const rr = baseRadius * ring.radiusFactor;

        // Subtle brighter front arc pass
        ctx.beginPath();
        let drawing = false;
        for (let s = 0; s <= segments; s++) {
          const a = (s / segments) * Math.PI * 2;
          const p = projectOrbitPoint(a, rr, ring.tiltX, ring.tiltZ, mouse.x, mouse.y);
          if (p.z < 0) {
            const scale = perspective / (perspective + p.z);
            const sx = cx + p.x * scale;
            const sy = cy + p.y * scale;
            if (!drawing) {
              ctx.moveTo(sx, sy);
              drawing = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            drawing = false;
          }
        }
        ctx.strokeStyle = 'rgba(245, 207, 122, 0.46)';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Travelling glowing orb on this ring
        const orbAngle = ring.startAngle + timeSec * ring.speed;
        const op = projectOrbitPoint(orbAngle, rr, ring.tiltX, ring.tiltZ, mouse.x, mouse.y);
        const oScale = perspective / (perspective + op.z);
        const ox = cx + op.x * oScale;
        const oy = cy + op.y * oScale;
        const frontBoost = op.z < 0 ? 1 : 0.55;

        const og = ctx.createRadialGradient(ox, oy, 0, ox, oy, 14 * oScale);
        og.addColorStop(0, `rgba(${ring.dotRgb}, ${0.95 * frontBoost})`);
        og.addColorStop(0.35, `rgba(${ring.dotRgb}, ${0.42 * frontBoost})`);
        og.addColorStop(1, `rgba(${ring.dotRgb}, 0)`);
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(ox, oy, 14 * oScale, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(ox, oy, 3.2 * oScale, 0, Math.PI * 2);
        ctx.fillStyle = '#fff8ea';
        ctx.fill();
      }
    }

    let rafId = 0;
    const start = performance.now();

    if (prefersReduced) {
      drawFrame(1.2);
    } else {
      const loop = (now: number) => {
        drawFrame((now - start) / 1000);
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseleave', onMouseLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseleave', onMouseLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 ${className}`}
    />
  );
}
