/**
 * E1 DAA: delivery route planner (pure functions, no server or database needed).
 *   node --test tests/route.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const { haversineKm, planRoute, nearestNeighbour, twoOpt, tourKm } = require('../server/engines/e1-routing/route');

const WAREHOUSE = { lat: 12.9352, lng: 77.6245 };            // Koramangala
const Z = {
  indiranagar: { id: 1, lat: 12.9784, lng: 77.6408 },
  whitefield: { id: 2, lat: 12.9698, lng: 77.7500 },
  hsr: { id: 3, lat: 12.9116, lng: 77.6474 },
  marathahalli: { id: 4, lat: 12.9569, lng: 77.7011 },
  jayanagar: { id: 5, lat: 12.9299, lng: 77.5826 },
  yelahanka: { id: 6, lat: 13.1007, lng: 77.5963 },
};

test('RT-01 haversine: real Bengaluru distances, symmetric, zero to itself', () => {
  const km = haversineKm(WAREHOUSE, Z.whitefield);
  assert.ok(km > 13 && km < 15, `Koramangala -> Whitefield is about 14 km, got ${km}`);
  assert.equal(haversineKm(Z.hsr, Z.indiranagar).toFixed(6), haversineKm(Z.indiranagar, Z.hsr).toFixed(6));
  assert.equal(haversineKm(Z.hsr, Z.hsr), 0);
});

test('RT-02 every stop is visited exactly once, and legs add up to the total', () => {
  const stops = Object.values(Z);
  const r = planRoute(WAREHOUSE, stops);
  assert.deepEqual([...r.order].sort(), stops.map((s) => s.id).sort());
  assert.equal(r.legs.length, stops.length + 1, 'warehouse -> N stops -> warehouse');
  assert.equal(r.legs[0].from, 'WAREHOUSE'); assert.equal(r.legs[r.legs.length - 1].to, 'WAREHOUSE');
  const sum = r.legs.reduce((s, l) => s + l.km, 0);
  assert.ok(Math.abs(sum - r.totalKm) < 0.05, `legs ${sum} vs total ${r.totalKm}`);
});

test('RT-03 2-opt never makes the route longer than nearest neighbour, and fixes a crossing', () => {
  const stops = Object.values(Z);
  const r = planRoute(WAREHOUSE, stops);
  assert.ok(r.totalKm <= r.nearestNeighbourKm + 1e-9);
  // A square visited in a crossing order (0,2,1,3) is longer than going round it; 2-opt must uncross it.
  const pts = [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 1, lng: 1 }, { lat: 1, lng: 0 }];
  const crossing = [2, 1, 3];
  const fixed = twoOpt(pts, crossing);
  assert.ok(tourKm(pts, fixed) < tourKm(pts, crossing));
});

test('RT-04 edge cases: no stops, one stop, deterministic output', () => {
  assert.deepEqual(planRoute(WAREHOUSE, []), { order: [], legs: [], totalKm: 0, nearestNeighbourKm: 0 });
  const one = planRoute(WAREHOUSE, [Z.hsr]);
  assert.deepEqual(one.order, [3]);
  assert.ok(Math.abs(one.totalKm - 2 * haversineKm(WAREHOUSE, Z.hsr)) < 0.02);
  const a = planRoute(WAREHOUSE, Object.values(Z)); const b = planRoute(WAREHOUSE, Object.values(Z));
  assert.deepEqual(a, b);
  assert.deepEqual(nearestNeighbour([WAREHOUSE, Z.hsr, Z.indiranagar]).length, 2);
});
