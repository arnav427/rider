import { useEffect, useRef } from 'react';
import { REGIONS } from '../game/data/world';
import type { HudSnapshot } from '../game/types';

interface MinimapCanvasProps {
  hud: HudSnapshot;
  size?: number;
}

export function MinimapCanvas({ hud, size = 148 }: MinimapCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const r = size / 2;
    const scale = 0.28; // pixels per world meter

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Circular radar clip
    ctx.beginPath();
    ctx.arc(r, r, r - 3, 0, Math.PI * 2);
    ctx.fillStyle = '#0c1118';
    ctx.fill();
    ctx.clip();

    // Transform into player-centered heading-up coordinates
    ctx.translate(r, r);
    ctx.rotate(hud.playerHeading);

    const toLocal = (wx: number, wz: number): [number, number] => [
      (wx - hud.playerX) * scale,
      (wz - hud.playerZ) * scale,
    ];

    // Region ground blobs
    for (const reg of Object.values(REGIONS)) {
      const [rx, rz] = toLocal(reg.center.x, reg.center.z);
      ctx.beginPath();
      ctx.arc(rx, rz, reg.radius * scale, 0, Math.PI * 2);
      ctx.fillStyle = `${reg.color}18`;
      ctx.fill();
    }

    // Major road lines
    ctx.strokeStyle = '#3c4657';
    ctx.lineCap = 'round';
    const drawLine = (x1: number, z1: number, x2: number, z2: number, w: number, col = '#475569') => {
      const [a1, b1] = toLocal(x1, z1);
      const [a2, b2] = toLocal(x2, z2);
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a1, b1);
      ctx.lineTo(a2, b2);
      ctx.stroke();
    };

    // NH-44 Highway
    drawLine(0, -620, 0, 420, 6.5, '#64748b');
    // City grid
    drawLine(-110, -140, -110, 140, 4, '#525e70');
    drawLine(110, -140, 110, 140, 4, '#525e70');
    drawLine(-140, -110, 140, -110, 4, '#525e70');
    drawLine(-140, 0, 520, 0, 4, '#525e70');
    drawLine(-140, 110, 140, 110, 4, '#525e70');
    // Desert highway
    drawLine(0, 0, 460, 460, 4.5, '#a17c4c');
    // Mountain pass ring
    const [mx, mz] = toLocal(-350, -320);
    ctx.strokeStyle = '#6c6885';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(mx, mz, 125 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Entities (traffic, petrol, garage, rivals, police, checkpoint)
    for (const e of hud.radarEntities) {
      const [ex, ez] = toLocal(e.x, e.z);
      const d = Math.hypot(ex, ez);
      const maxD = r - 10;
      const cx = d > maxD ? (ex / d) * maxD : ex;
      const cz = d > maxD ? (ez / d) * maxD : ez;

      if (e.type === 'traffic') {
        if (d > maxD) continue;
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(cx - 1.5, cz - 1.5, 3, 3);
      } else if (e.type === 'petrol') {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(cx - 2.5, cz - 2.5, 5, 5);
      } else if (e.type === 'garage') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cx - 3, cz - 3, 6, 6);
      } else if (e.type === 'ramp') {
        if (d > maxD) continue;
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(cx, cz, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'rival') {
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(cx, cz, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'police') {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(cx, cz, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'checkpoint' || e.type === 'delivery' || e.type === 'safezone') {
        ctx.fillStyle = e.type === 'safezone' ? '#38bdf8' : e.type === 'delivery' ? '#22c55e' : '#f59e0b';
        ctx.beginPath();
        ctx.arc(cx, cz, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    ctx.restore();

    // Player arrow at center (pointing up)
    ctx.save();
    ctx.translate(r, r);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Crisp outer ring border
    ctx.beginPath();
    ctx.arc(r, r, r - 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // N marker hint
    const nx = r + Math.sin(-hud.playerHeading) * (r - 12);
    const ny = r - Math.cos(-hud.playerHeading) * (r - 12);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny);
  }, [hud, size]);

  return <canvas ref={ref} width={size} height={size} className="block" />;
}
