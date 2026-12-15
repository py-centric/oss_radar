// ---------------------------------------------------------------------------
// Sovereign Ecosystem Hub Map geometry: a fully offline, stylized equirectangular
// world viewport. Continent outlines are low-poly approximations rendered as SVG
// paths; no tile server, map SDK, or API key is involved. Projection and viewBox
// helpers are pure functions so pan/zoom math is unit-testable.
// ---------------------------------------------------------------------------

import type { HubCoordinates } from './sovereignMaps';

export interface MapPoint {
  x: number;
  y: number;
}

export interface MapViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Base world canvas is 2:1 (equirectangular). Longitude -180..180 maps to
// x 0..WORLD_WIDTH; latitude 90..-90 maps to y 0..WORLD_HEIGHT.
export const WORLD_WIDTH = 1000;
export const WORLD_HEIGHT = 500;
export const WORLD_VIEWBOX: MapViewBox = { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 16;

export function projectCoordinates(coordinates: HubCoordinates): MapPoint {
  const x = ((coordinates.lng + 180) / 360) * WORLD_WIDTH;
  const y = ((90 - coordinates.lat) / 180) * WORLD_HEIGHT;
  return { x, y };
}

export function clampViewBox(viewBox: MapViewBox): MapViewBox {
  const w = Math.min(Math.max(viewBox.w, WORLD_WIDTH / MAX_ZOOM), WORLD_WIDTH);
  const h = Math.min(Math.max(viewBox.h, WORLD_HEIGHT / MAX_ZOOM), WORLD_HEIGHT);
  const x = Math.min(Math.max(viewBox.x, 0), WORLD_WIDTH - w);
  const y = Math.min(Math.max(viewBox.y, 0), WORLD_HEIGHT - h);
  return { x, y, w, h };
}

export function zoomViewBox(
  viewBox: MapViewBox,
  factor: number,
  focus?: MapPoint
): MapViewBox {
  const targetW = viewBox.w / factor;
  const targetH = viewBox.h / factor;
  const w = Math.min(Math.max(targetW, WORLD_WIDTH / MAX_ZOOM), WORLD_WIDTH);
  const h = Math.min(Math.max(targetH, WORLD_HEIGHT / MAX_ZOOM), WORLD_HEIGHT);

  const fx = focus ? focus.x : viewBox.x + viewBox.w / 2;
  const fy = focus ? focus.y : viewBox.y + viewBox.h / 2;
  const ratioX = (fx - viewBox.x) / viewBox.w;
  const ratioY = (fy - viewBox.y) / viewBox.h;

  return clampViewBox({
    x: fx - ratioX * w,
    y: fy - ratioY * h,
    w,
    h,
  });
}

export function panViewBox(viewBox: MapViewBox, dx: number, dy: number): MapViewBox {
  return clampViewBox({ ...viewBox, x: viewBox.x + dx, y: viewBox.y + dy });
}

export function viewBoxForCoordinates(
  coordinates: HubCoordinates,
  zoom = 6
): MapViewBox {
  const point = projectCoordinates(coordinates);
  const w = WORLD_WIDTH / zoom;
  const h = WORLD_HEIGHT / zoom;
  return clampViewBox({ x: point.x - w / 2, y: point.y - h / 2, w, h });
}

export function viewBoxToString(viewBox: MapViewBox): string {
  return `${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`;
}

// Convert a pointer position (client pixels) into world coordinates given the
// rendered element size and current viewBox. Used for zoom-toward-cursor.
export function clientToWorld(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  viewBox: MapViewBox
): MapPoint {
  const px = rect.width === 0 ? 0 : (clientX - rect.left) / rect.width;
  const py = rect.height === 0 ? 0 : (clientY - rect.top) / rect.height;
  return { x: viewBox.x + px * viewBox.w, y: viewBox.y + py * viewBox.h };
}

type LngLat = [number, number];

function polygonPath(points: LngLat[]): string {
  return (
    points
      .map(([lng, lat], index) => {
        const { x, y } = projectCoordinates({ lat, lng });
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ') + ' Z'
  );
}

// Stylized low-poly continent outlines (lng, lat). These are intentionally
// simplified; they read as a world map and keep the bundle fully offline.
const NORTH_AMERICA: LngLat[] = [
  [-168, 68], [-160, 70], [-140, 70], [-125, 72], [-110, 73], [-95, 74],
  [-80, 73], [-70, 68], [-65, 60], [-55, 52], [-60, 46], [-70, 44],
  [-75, 38], [-80, 32], [-81, 26], [-90, 29], [-97, 26], [-97, 22],
  [-94, 18], [-90, 15], [-85, 12], [-82, 9], [-80, 8], [-85, 10],
  [-92, 15], [-105, 20], [-110, 24], [-117, 32], [-122, 37], [-124, 43],
  [-124, 48], [-130, 55], [-136, 58], [-146, 60], [-152, 58], [-160, 56],
  [-166, 60], [-168, 68],
];

const GREENLAND: LngLat[] = [
  [-58, 76], [-40, 83], [-25, 82], [-20, 76], [-25, 70], [-40, 60],
  [-48, 60], [-55, 66], [-58, 76],
];

const SOUTH_AMERICA: LngLat[] = [
  [-80, 9], [-75, 10], [-70, 12], [-62, 10], [-55, 5], [-50, 0],
  [-44, -3], [-38, -6], [-35, -9], [-38, -14], [-40, -20], [-45, -24],
  [-48, -28], [-53, -34], [-58, -39], [-65, -42], [-66, -48], [-68, -53],
  [-72, -54], [-74, -48], [-73, -40], [-71, -32], [-70, -24], [-70, -16],
  [-75, -14], [-79, -8], [-81, -4], [-80, 2], [-80, 9],
];

const EURASIA: LngLat[] = [
  [-10, 36], [-9, 43], [-2, 48], [1, 51], [5, 53], [8, 55], [10, 59],
  [12, 65], [16, 68], [22, 70], [28, 71], [35, 69], [45, 68], [55, 69],
  [65, 70], [75, 72], [85, 74], [95, 76], [105, 77], [115, 76], [125, 73],
  [135, 72], [145, 70], [155, 68], [162, 66], [170, 66], [178, 65],
  [180, 64], [178, 62], [170, 60], [162, 58], [158, 52], [150, 59],
  [142, 54], [140, 48], [135, 44], [130, 42], [127, 40], [122, 37],
  [120, 32], [121, 28], [117, 23], [110, 20], [108, 15], [105, 10],
  [103, 2], [100, 6], [98, 10], [95, 16], [92, 20], [88, 22], [85, 20],
  [80, 15], [77, 8], [74, 12], [70, 20], [66, 24], [60, 25], [56, 26],
  [52, 28], [48, 29], [44, 32], [40, 36], [36, 36], [32, 36], [28, 36],
  [24, 38], [20, 40], [16, 42], [12, 44], [8, 44], [3, 43], [-2, 40],
  [-6, 36], [-10, 36],
];

const AFRICA: LngLat[] = [
  [-17, 15], [-16, 22], [-10, 30], [-6, 35], [0, 37], [10, 37], [11, 33],
  [20, 32], [25, 32], [32, 31], [35, 28], [37, 22], [40, 15], [43, 11],
  [48, 11], [51, 12], [46, 5], [42, 0], [40, -5], [39, -12], [36, -18],
  [33, -24], [28, -30], [22, -34], [18, -34], [15, -30], [12, -24],
  [13, -18], [12, -10], [9, -2], [9, 4], [4, 6], [-2, 5], [-8, 4],
  [-13, 8], [-17, 15],
];

const AUSTRALIA: LngLat[] = [
  [113, -22], [114, -26], [115, -32], [118, -34], [124, -33], [129, -32],
  [132, -32], [135, -35], [138, -35], [141, -38], [146, -39], [150, -37],
  [153, -32], [153, -27], [150, -22], [146, -19], [142, -14], [138, -12],
  [135, -12], [132, -11], [128, -15], [124, -16], [120, -19], [116, -20],
  [113, -22],
];

const ANTARCTICA: LngLat[] = [
  [-180, -72], [-150, -74], [-120, -73], [-90, -72], [-60, -74], [-30, -70],
  [0, -69], [30, -68], [60, -67], [90, -66], [120, -66], [150, -68],
  [180, -72], [180, -85], [-180, -85], [-180, -72],
];

export interface ContinentShape {
  id: string;
  path: string;
}

export const CONTINENT_SHAPES: ContinentShape[] = [
  { id: 'north-america', path: polygonPath(NORTH_AMERICA) },
  { id: 'greenland', path: polygonPath(GREENLAND) },
  { id: 'south-america', path: polygonPath(SOUTH_AMERICA) },
  { id: 'eurasia', path: polygonPath(EURASIA) },
  { id: 'africa', path: polygonPath(AFRICA) },
  { id: 'australia', path: polygonPath(AUSTRALIA) },
  { id: 'antarctica', path: polygonPath(ANTARCTICA) },
];

export interface GraticuleLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function buildGraticule(step = 30): GraticuleLine[] {
  const lines: GraticuleLine[] = [];
  for (let lng = -180; lng <= 180; lng += step) {
    const { x } = projectCoordinates({ lat: 0, lng });
    lines.push({ id: `meridian-${lng}`, x1: x, y1: 0, x2: x, y2: WORLD_HEIGHT });
  }
  for (let lat = -90; lat <= 90; lat += step) {
    const { y } = projectCoordinates({ lat, lng: 0 });
    lines.push({ id: `parallel-${lat}`, x1: 0, y1: y, x2: WORLD_WIDTH, y2: y });
  }
  return lines;
}
