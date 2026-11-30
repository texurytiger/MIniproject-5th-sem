/**
 * Offline route sketch: warehouse + stops plotted from their coordinates, joined in visiting order.
 * No map tiles or API key, so it works without internet; the "Open in Google Maps" link gives real roads.
 */
const W = 520; const H = 300; const PAD = 28;
/** White outline behind labels so a route line under them never hides the words. */
const HALO = { stroke: '#FAF7F3', strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' };
const COLOR = { PENDING: '#B4561F', DELIVERED: '#2F6B3F', FAILED: '#A62822' };

/** Google Maps directions link (no API key): warehouse -> stops (max 9 waypoints in a URL) -> last stop. */
export function googleMapsLink(warehouse, stops) {
  const pts = stops.filter((s) => s.lat != null).slice(0, 10);
  if (!pts.length) return null;
  const ll = (p) => `${p.lat},${p.lng}`;
  const dest = pts[pts.length - 1];
  const way = pts.slice(0, -1).map(ll).join('|');
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${ll(warehouse)}&destination=${ll(dest)}${way ? `&waypoints=${encodeURIComponent(way)}` : ''}`;
}

export default function RouteMap({ warehouse, stops }) {
  const pts = [warehouse, ...stops.filter((s) => s.lat != null)];
  if (pts.length < 2) return <div className="route-map empty muted small">Pick orders to see the route.</div>;
  const lats = pts.map((p) => p.lat); const lngs = pts.map((p) => p.lng);
  const minLat = Math.min(...lats); const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs); const maxLng = Math.max(...lngs);
  const spanLat = Math.max(maxLat - minLat, 0.01); const spanLng = Math.max(maxLng - minLng, 0.01);
  const scale = Math.min((W - 2 * PAD) / spanLng, (H - 2 * PAD) / spanLat);
  const x = (p) => PAD + (p.lng - minLng) * scale + ((W - 2 * PAD) - spanLng * scale) / 2;
  const y = (p) => H - PAD - (p.lat - minLat) * scale - ((H - 2 * PAD) - spanLat * scale) / 2;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  // Two lines leave the warehouse: to the first stop and (dashed) back from the last one.
  // Put the "Warehouse" label on the side (above / below / left / right) furthest from both, so neither line crosses it.
  const wx = x(warehouse); const wy = y(warehouse);
  const dirs = [pts[1], last].map((p) => { const dx = x(p) - wx; const dy = y(p) - wy; const n = Math.hypot(dx, dy) || 1; return [dx / n, dy / n]; });
  const sides = [
    { v: [0, -1], label: { x: wx, y: wy - 14, textAnchor: 'middle' } },
    { v: [0, 1], label: { x: wx, y: wy + 24, textAnchor: 'middle' } },
    { v: [-1, 0], label: { x: wx - 14, y: wy + 4, textAnchor: 'end' } },
    { v: [1, 0], label: { x: wx + 14, y: wy + 4, textAnchor: 'start' } },
  ].filter((s) => (s.v[0] >= 0 || wx > 80) && (s.v[0] <= 0 || wx < W - 80) && (s.v[1] >= 0 || wy > 24) && (s.v[1] <= 0 || wy < H - 28));
  const closeness = (s) => Math.max(...dirs.map(([dx, dy]) => s.v[0] * dx + s.v[1] * dy));
  const wLabel = sides.reduce((best, s) => (closeness(s) < closeness(best) ? s : best)).label;
  return (
    <svg className="route-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Delivery route">
      <rect x="0" y="0" width={W} height={H} rx="10" fill="#FAF7F3" />
      <path d={path} fill="none" stroke="#5B4636" strokeWidth="2" />
      <line x1={x(last)} y1={y(last)} x2={x(warehouse)} y2={y(warehouse)} stroke="#5B4636" strokeWidth="1.5" strokeDasharray="5 5" opacity="0.6" />
      <rect x={x(warehouse) - 9} y={y(warehouse) - 9} width="18" height="18" rx="3" fill="#312219" />
      <text {...wLabel} fontSize="11" fill="#312219" fontWeight="700" {...HALO}>Warehouse</text>
      {stops.filter((s) => s.lat != null).map((s, i) => {
        const right = x(s) < W - 110;            // label on the side with room
        return (
          <g key={s.orderId || s.id}>
            <circle cx={x(s)} cy={y(s)} r="11" fill={COLOR[s.stopStatus] || COLOR.PENDING} stroke="#fff" strokeWidth="2" />
            <text x={x(s)} y={y(s) + 4} fontSize="11" textAnchor="middle" fill="#fff" fontWeight="700">{s.stopNo || i + 1}</text>
            <text x={x(s) + (right ? 15 : -15)} y={y(s) + 4} textAnchor={right ? 'start' : 'end'} fontSize="10.5" fill="#3b3229" fontWeight="600" {...HALO}>{s.area}</text>
          </g>
        );
      })}
    </svg>
  );
}
