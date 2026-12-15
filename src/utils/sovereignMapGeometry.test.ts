import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTINENT_SHAPES,
  MAX_ZOOM,
  WORLD_HEIGHT,
  WORLD_VIEWBOX,
  WORLD_WIDTH,
  buildGraticule,
  clampViewBox,
  clientToWorld,
  panViewBox,
  projectCoordinates,
  viewBoxForCoordinates,
  viewBoxToString,
  zoomViewBox,
} from './sovereignMapGeometry';

test('equirectangular projection maps the world bounds correctly', () => {
  assert.deepEqual(projectCoordinates({ lat: 0, lng: 0 }), {
    x: WORLD_WIDTH / 2,
    y: WORLD_HEIGHT / 2,
  });
  assert.deepEqual(projectCoordinates({ lat: 90, lng: -180 }), { x: 0, y: 0 });
  const bottomRight = projectCoordinates({ lat: -90, lng: 180 });
  assert.equal(bottomRight.x, WORLD_WIDTH);
  assert.equal(bottomRight.y, WORLD_HEIGHT);
});

test('clampViewBox keeps the viewport inside the world canvas', () => {
  const clamped = clampViewBox({ x: -500, y: -500, w: WORLD_WIDTH * 2, h: WORLD_HEIGHT * 2 });
  assert.equal(clamped.x, 0);
  assert.equal(clamped.y, 0);
  assert.equal(clamped.w, WORLD_WIDTH);
  assert.equal(clamped.h, WORLD_HEIGHT);

  const overPan = clampViewBox({ x: WORLD_WIDTH, y: WORLD_HEIGHT, w: 200, h: 100 });
  assert.equal(overPan.x, WORLD_WIDTH - 200);
  assert.equal(overPan.y, WORLD_HEIGHT - 100);
});

test('zoomViewBox respects the maximum zoom and stays in bounds', () => {
  let vb = WORLD_VIEWBOX;
  for (let i = 0; i < 40; i += 1) {
    vb = zoomViewBox(vb, 1.5);
  }
  assert.ok(vb.w >= WORLD_WIDTH / MAX_ZOOM);
  assert.ok(vb.h >= WORLD_HEIGHT / MAX_ZOOM);
  assert.ok(vb.x >= 0);
  assert.ok(vb.y >= 0);
  assert.ok(vb.x + vb.w <= WORLD_WIDTH);
  assert.ok(vb.y + vb.h <= WORLD_HEIGHT);
});

test('zoomViewBox toward a focus point keeps that point stable', () => {
  const focus = { x: 300, y: 150 };
  const zoomed = zoomViewBox(WORLD_VIEWBOX, 2, focus);
  const ratioBeforeX = (focus.x - WORLD_VIEWBOX.x) / WORLD_VIEWBOX.w;
  const ratioAfterX = (focus.x - zoomed.x) / zoomed.w;
  assert.ok(Math.abs(ratioBeforeX - ratioAfterX) < 1e-6);
});

test('panViewBox translates and clamps', () => {
  const panned = panViewBox({ x: 100, y: 100, w: 200, h: 100 }, 50, -25);
  assert.equal(panned.x, 150);
  assert.equal(panned.y, 75);
});

test('viewBoxForCoordinates centers on the target hub', () => {
  const coords = { lat: 52.52, lng: 13.405 };
  const vb = viewBoxForCoordinates(coords, 6);
  const center = projectCoordinates(coords);
  assert.ok(Math.abs(vb.x + vb.w / 2 - center.x) < 1e-6);
  assert.ok(Math.abs(vb.y + vb.h / 2 - center.y) < 1e-6);
});

test('clientToWorld converts pointer pixels into world coordinates', () => {
  const rect = { left: 0, top: 0, width: 1000, height: 500 };
  const world = clientToWorld(500, 250, rect, WORLD_VIEWBOX);
  assert.equal(world.x, WORLD_WIDTH / 2);
  assert.equal(world.y, WORLD_HEIGHT / 2);
});

test('viewBoxToString serializes four numbers', () => {
  assert.equal(viewBoxToString({ x: 1, y: 2, w: 3, h: 4 }), '1 2 3 4');
});

test('continent shapes and graticule are present for the offline viewport', () => {
  assert.ok(CONTINENT_SHAPES.length >= 6);
  for (const shape of CONTINENT_SHAPES) {
    assert.ok(shape.path.startsWith('M'));
    assert.ok(shape.path.endsWith('Z'));
  }
  const graticule = buildGraticule(30);
  assert.ok(graticule.length > 0);
});
