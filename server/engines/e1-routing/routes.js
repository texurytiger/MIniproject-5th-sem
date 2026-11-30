/**
 * E1 · Delivery runs (own fleet, warehouse city only).
 *   Warehouse manager / Admin (delivery:read, delivery:assign): sees PACKED orders in our zones, picks a driver and
 *     orders; the server plans the visiting order (route.js: nearest neighbour + 2-opt) and saves the run.
 *   DELIVERY_DRIVER (delivery:read_own, delivery:update_own): sees their runs, starts one at pickup
 *     (orders -> OUT_FOR_DELIVERY), marks each stop delivered (-> DELIVERED) or failed (-> back to PACKED).
 * Orders outside delivery_zones keep using the courier Dispatch (SHIPPED) flow on the warehouse Orders tab.
 */
const express = require('express');
const data = require('../e3-data');
const config = require('../../config');
const { requireUser, guard } = require('../e1-access/session');
const { HttpError, wrap, validator, toInt } = require('../../core/http');
const { planRoute } = require('./route');

const r = express.Router();
const warehouse = () => ({ ...config.warehouse });

const ERRORS = {
  DRIVER_BUSY: [409, 'This driver already has an open run. Finish or cancel it first.'],
  NOT_READY: [409, 'Some orders are no longer packed and waiting.'],
  ALREADY_ASSIGNED: [409, 'Some orders are already in another run.'],
  NOT_FOUND: [404, 'Not found.'],
  NOT_YOURS: [403, 'This run belongs to another driver.'],
  NOT_PLANNED: [409, 'This run has already started.'],
  NOT_ON_ROUTE: [409, 'Start the run (pick up the parcels) first.'],
  ALREADY_DONE: [409, 'This stop is already finished.'],
  ORDER_CHANGED: [409, 'This order was changed by someone else. Refresh.'],
};
const throwCode = (result) => { const [status, message] = ERRORS[result.code]; throw new HttpError(status, result.code, message, result.details); };

/** Validates the orders for a run and plans the visiting order. Shared by preview and create. */
async function plan(orderIdsRaw) {
  const orderIds = Array.isArray(orderIdsRaw) ? [...new Set(orderIdsRaw.map(toInt).filter((n) => Number.isInteger(n) && n > 0))] : [];
  validator()
    .check(orderIds.length >= 1 && orderIds.length <= config.maxStopsPerRun, 'orderIds', `pick 1 to ${config.maxStopsPerRun} orders`)
    .throwIfAny();
  const rows = await data.delivery.forPlanning(orderIds);
  const problems = {};
  for (const id of orderIds) {
    const o = rows.find((x) => x.id === id);
    if (!o) problems[id] = 'does not exist';
    else if (o.status !== 'PACKED') problems[id] = `is ${o.status}, not PACKED`;
    else if (o.lat == null) problems[id] = `pincode ${o.shippingPincode} is outside our delivery zones (send it by courier)`;
    else if (!o.free) problems[id] = 'is already in another run';
  }
  if (Object.keys(problems).length) {
    throw new HttpError(409, 'CANNOT_PLAN', 'Some orders cannot go in this run.', Object.fromEntries(Object.entries(problems).map(([k, v]) => [`order ${k}`, v])));
  }
  const route = planRoute(warehouse(), rows.map((o) => ({ id: o.id, lat: o.lat, lng: o.lng })));
  const byId = new Map(rows.map((o) => [o.id, o]));
  return { route, stops: route.order.map((id, i) => ({ ...byId.get(id), stopNo: i + 1 })) };
}

/* ---------- warehouse manager / admin ---------- */
r.get('/ops/delivery/board', requireUser, guard('delivery', 'read'), wrap(async (_req, res) => {
  const [drivers, ready, runs, zones] = await Promise.all([
    data.delivery.drivers(), data.delivery.readyOrders(), data.delivery.runs({ limit: 30 }), data.delivery.zones()]);
  res.json({ warehouse: warehouse(), maxStops: config.maxStopsPerRun, drivers, ready, runs, zones });
}));

/** Plan without saving, so the manager sees the visiting order and distance before assigning. */
r.post('/ops/delivery/preview', requireUser, guard('delivery', 'assign'), wrap(async (req, res) => {
  const { route, stops } = await plan(req.body.orderIds);
  res.json({ warehouse: warehouse(), totalKm: route.totalKm, naiveKm: route.nearestNeighbourKm, legs: route.legs, stops });
}));

r.post('/ops/delivery/runs', requireUser, guard('delivery', 'assign'), wrap(async (req, res) => {
  const driverId = toInt(req.body.driverId);
  const pickupAt = req.body.pickupAt ? new Date(req.body.pickupAt) : new Date(Date.now() + 30 * 60 * 1000);
  validator()
    .check(Number.isInteger(driverId) && driverId > 0, 'driverId', 'pick a driver')
    .check(!Number.isNaN(pickupAt.getTime()), 'pickupAt', 'must be a valid date and time')
    .throwIfAny();
  const driver = (await data.delivery.drivers()).find((d) => d.id === driverId);
  if (!driver) throw new HttpError(409, 'NOT_A_DRIVER', 'That account is not an active delivery driver.');
  const { route, stops } = await plan(req.body.orderIds);
  const result = await data.delivery.createRun({
    driverId, pickupAt, totalKm: route.totalKm, naiveKm: route.nearestNeighbourKm, createdBy: req.user.id,
    stops: stops.map((s) => ({ orderId: s.id, stopNo: s.stopNo })),
  });
  if (!result.ok) throwCode(result);
  res.status(201).json({ run: result.run, legs: route.legs });
}));

r.delete('/ops/delivery/runs/:id', requireUser, guard('delivery', 'assign'), wrap(async (req, res) => {
  const id = toInt(req.params.id);
  if (!(await data.delivery.cancelRun(id))) {
    const run = await data.delivery.runById(id);
    throw run ? new HttpError(409, 'NOT_PLANNED', 'Only a run that has not started can be cancelled.') : new HttpError(404, 'NOT_FOUND', 'Run not found.');
  }
  res.status(204).end();
}));

/* ---------- driver (own runs only) ---------- */
const ownerOfRun = async (req) => {
  const run = await data.delivery.runById(toInt(req.params.id));
  if (!run) throw new HttpError(404, 'NOT_FOUND', 'Run not found.');
  req.run = run;
  return run.driverId;
};

/** The driver's open runs first, then the last finished ones. */
r.get('/driver/runs', requireUser, guard('delivery', 'read_own', (req) => req.user.id), wrap(async (req, res) => {
  res.json({ warehouse: warehouse(), runs: await data.delivery.runs({ driverId: req.user.id, limit: 10 }) });
}));

r.get('/driver/runs/:id', requireUser, guard('delivery', 'read', ownerOfRun), (req, res) => res.json({ warehouse: warehouse(), run: req.run }));

r.post('/driver/runs/:id/start', requireUser, guard('delivery', 'update', ownerOfRun), wrap(async (req, res) => {
  const result = await data.delivery.startRun(req.run.id, req.user.id);
  if (!result.ok) throwCode(result);
  res.json({ run: result.run, dropped: result.dropped });
}));

r.post('/driver/runs/:id/stops/:orderId/delivered', requireUser, guard('delivery', 'update', ownerOfRun), wrap(async (req, res) => {
  const note = String(req.body.note || '').trim().slice(0, 200);
  const result = await data.delivery.finishStop(req.run.id, toInt(req.params.orderId), req.user.id, { delivered: true, note });
  if (!result.ok) throwCode(result);
  res.json({ run: result.run });
}));

r.post('/driver/runs/:id/stops/:orderId/failed', requireUser, guard('delivery', 'update', ownerOfRun), wrap(async (req, res) => {
  const reason = String(req.body.reason || '').trim();
  validator().check(reason.length >= 3 && reason.length <= 200, 'reason', 'say what happened (3 to 200 characters)').throwIfAny();
  const result = await data.delivery.finishStop(req.run.id, toInt(req.params.orderId), req.user.id, { delivered: false, note: reason });
  if (!result.ok) throwCode(result);
  res.json({ run: result.run });
}));

module.exports = r;
