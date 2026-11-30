/**
 * E1 · DAA — delivery route planning (pure functions, no database, unit-tested in tests/route.test.js).
 *
 * Problem: a driver leaves the warehouse, visits N stops and comes back. Finding the shortest such tour is the
 * Travelling Salesman Problem (NP-hard: N! orders). We use the classic two-step heuristic:
 *   1. Nearest neighbour   O(N^2)   — always drive to the closest unvisited stop. Fast, usually within ~25% of optimal.
 *   2. 2-opt improvement   O(N^2) per pass — if reversing a segment of the tour makes it shorter, do it; repeat until
 *      no reversal helps. This removes the "crossing" paths nearest neighbour leaves behind.
 * Distances are great-circle (haversine) kilometres between pincode centres: no map API is needed, so planning works
 * offline. Real road distance is longer; the driver's navigation app (Google Maps link) handles turn-by-turn.
 */

const EARTH_KM = 6371;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in km between two { lat, lng } points. */
function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/** Length of a closed tour: depot -> stops in order -> depot. `points[0]` is the depot. */
function tourKm(points, order) {
  let km = 0;
  let prev = points[0];
  for (const i of order) { km += haversineKm(prev, points[i]); prev = points[i]; }
  return km + haversineKm(prev, points[0]);
}

/** Step 1: nearest neighbour from the depot. Returns indexes into points (1..N). */
function nearestNeighbour(points) {
  const left = new Set(points.map((_, i) => i).slice(1));
  const order = [];
  let at = 0;
  while (left.size) {
    let best = null; let bestKm = Infinity;
    for (const i of left) {
      const km = haversineKm(points[at], points[i]);
      if (km < bestKm || (km === bestKm && i < best)) { best = i; bestKm = km; }   // tie -> lower index: deterministic
    }
    order.push(best); left.delete(best); at = best;
  }
  return order;
}

/** Step 2: 2-opt. Reverse order[i..j] whenever that shortens the closed tour; stop when no move helps. */
function twoOpt(points, order) {
  let best = order.slice();
  let bestKm = tourKm(points, best);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < best.length - 1; i += 1) {
      for (let j = i + 1; j < best.length; j += 1) {
        const candidate = best.slice(0, i).concat(best.slice(i, j + 1).reverse(), best.slice(j + 1));
        const km = tourKm(points, candidate);
        if (km + 1e-9 < bestKm) { best = candidate; bestKm = km; improved = true; }
      }
    }
  }
  return best;
}

/**
 * Plan a delivery run.
 * @param depot { lat, lng }                  the warehouse
 * @param stops [{ id, lat, lng }]            one per order
 * @returns { order: [ids in visiting order], legs: [{ from, to, km }], totalKm, nearestNeighbourKm }
 */
function planRoute(depot, stops) {
  if (!stops.length) return { order: [], legs: [], totalKm: 0, nearestNeighbourKm: 0 };
  const points = [depot, ...stops];
  const nn = nearestNeighbour(points);
  const opt = twoOpt(points, nn);
  const legs = [];
  let prev = 0;
  for (const i of opt) {
    legs.push({ from: prev === 0 ? 'WAREHOUSE' : stops[prev - 1].id, to: stops[i - 1].id, km: round(haversineKm(points[prev], points[i])) });
    prev = i;
  }
  legs.push({ from: stops[prev - 1].id, to: 'WAREHOUSE', km: round(haversineKm(points[prev], depot)) });
  return {
    order: opt.map((i) => stops[i - 1].id),
    legs,
    totalKm: round(tourKm(points, opt)),
    nearestNeighbourKm: round(tourKm(points, nn)),          // shown so the 2-opt improvement is visible in a demo
  };
}

const round = (n) => Math.round(n * 100) / 100;

module.exports = { haversineKm, planRoute, nearestNeighbour, twoOpt, tourKm };
