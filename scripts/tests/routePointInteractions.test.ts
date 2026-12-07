import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoutePointInteractions } from '../../src/components/maps/routePointInteractions';

const waypoint = { latitude: 30, longitude: 40 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function harness(overrides: Partial<Parameters<typeof createRoutePointInteractions>[0]> = {}) {
  const events: unknown[] = [];
  const controller = createRoutePointInteractions({
    project: async ({ longitude, latitude }) => ({ x: longitude, y: latitude }),
    unproject: async (x, y) => ({ longitude: x, latitude: y }),
    onMapTap: point => events.push(['add-or-place', point]),
    showLift: id => events.push(['preview', id]),
    ...overrides,
  });
  const register = (id: string, coordinate = waypoint) => controller.register(id, {
    coordinate,
    onLift: () => events.push(['haptic', id]),
    onMove: point => events.push(['move', id, point]),
    onSelect: () => events.push(['select', id]),
  });
  return { controller, events, register };
}

test('an off-center hold lifts the nearest marker once and drop uses the marker origin', async () => {
  const { controller, events, register } = harness();
  register('near');
  register('other', { latitude: 50, longitude: 65 });
  controller.startDrag(1, 52, 30);
  await controller.drop(1, 25, -10);
  assert.deepEqual(events, [
    ['preview', null], ['preview', 'near'], ['haptic', 'near'],
    ['move', 'near', { latitude: 20, longitude: 65 }], ['preview', null],
  ]);
});

test('taps on the map add or place a point, and taps near a waypoint open its actions', async () => {
  const { controller, events, register } = harness();
  register('start');
  register('finish');
  await controller.tap(47, 32);
  await Promise.all([controller.tap(120, 130), controller.tap(150, 180)]);
  assert.deepEqual(events, [
    ['select', 'finish'],
    ['add-or-place', { latitude: 130, longitude: 120 }],
    ['add-or-place', { latitude: 180, longitude: 150 }],
  ]);
});

test('holding the background or releasing a stationary marker does not move or add waypoints', async () => {
  const { controller, events, register } = harness();
  register('start');
  controller.startDrag(1, 90, 90);
  await controller.drop(1, 20, 20);
  controller.startDrag(2, 40, 30);
  await controller.drop(2, 0, 1);
  assert.ok(events.every(event => Array.isArray(event) && event[0] === 'preview'));
});

test('camera movement, a second finger, or reusing a marker after an edit invalidates pending drops', async () => {
  for (const interruption of ['camera', 'touch', 'waypoint'] as const) {
    const destination = deferred<typeof waypoint>();
    const { controller, events, register } = harness({ unproject: () => destination.promise });
    register('original');
    controller.startDrag(1, 40, 30);
    const drop = controller.drop(1, 20, 20);
    await new Promise(resolve => setImmediate(resolve));
    if (interruption === 'camera') controller.interrupt();
    if (interruption === 'touch') controller.cancelDrag(1);
    if (interruption === 'waypoint') register('original', { latitude: 40, longitude: 50 });
    destination.resolve({ latitude: 51, longitude: 61 });
    await drop;
    assert.ok(events.some(event => Array.isArray(event) && event[0] === 'haptic'));
    assert.ok(events.every(event => Array.isArray(event) && event[0] !== 'move'));
  }
});

test('a canceled pending tap and a failed move projection leave the route unchanged', async () => {
  const destination = deferred<typeof waypoint>();
  const { controller, events, register } = harness({ unproject: () => destination.promise });
  const tap = controller.tap(120, 130);
  await new Promise(resolve => setImmediate(resolve));
  controller.interrupt();
  destination.resolve(waypoint);
  await tap;
  assert.deepEqual(events, [['preview', null]]);

  const failed = harness({ unproject: async () => { throw new Error('Projection unavailable'); } });
  failed.register('start');
  failed.controller.startDrag(2, 40, 30);
  await failed.controller.drop(2, 30, 20);
  assert.deepEqual(failed.events.at(-1), ['preview', null]);
  assert.ok(failed.events.every(event => Array.isArray(event) && event[0] !== 'move'));
});
