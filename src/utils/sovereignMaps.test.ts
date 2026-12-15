import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CURATED_REPOSITORIES } from '../data/repositories';
import {
  DEVELOPER_HUB_GAZETTEER,
  SOVEREIGN_MAPS_DEFAULT_URL,
  buildGeoUri,
  formatCoordinates,
  isValidCoordinates,
  normalizePlaceQuery,
  resolveHubOffline,
  resolveRepoHub,
  searchHubsOffline,
  searchPlacesLive,
  sovereignMapsBaseUrl,
  type RepoHubInput,
} from './sovereignMaps';

// ---------------------------------------------------------------------------
// Offline hub resolution: every tracked maintainer hub must resolve cleanly
// without any API key, network call, or hosted map SDK.
// ---------------------------------------------------------------------------

test('every curated repository hubSearchQuery resolves offline to a real gazetteer hub', () => {
  assert.ok(CURATED_REPOSITORIES.length > 0);
  for (const repo of CURATED_REPOSITORIES) {
    const resolution = resolveHubOffline(repo.hubSearchQuery);
    assert.ok(resolution.hub, `no hub for ${repo.id}`);
    assert.notEqual(
      resolution.matchKind,
      'fallback',
      `${repo.id} (${repo.hubSearchQuery}) should match the gazetteer, not the hash fallback`
    );
    assert.ok(
      isValidCoordinates(resolution.hub.coordinates),
      `${repo.id} resolved to invalid coordinates`
    );
  }
});

test('offline hub resolution is deterministic for the same query', () => {
  const query = 'Linux Foundation San Francisco California';
  const a = resolveHubOffline(query);
  const b = resolveHubOffline(query);
  assert.deepEqual(a, b);
});

test('known developer hubs resolve to their real coordinates', () => {
  const berlin = resolveHubOffline('Berlin Germany');
  assert.equal(berlin.hub.id, 'hub-berlin');
  assert.ok(Math.abs(berlin.hub.coordinates.lat - 52.52) < 0.01);

  const singapore = resolveHubOffline('Singapore tech hub');
  assert.equal(singapore.hub.id, 'hub-singapore');

  const amsterdam = resolveHubOffline('Centrum Wiskunde & Informatica Amsterdam');
  assert.equal(amsterdam.hub.id, 'hub-amsterdam');

  const wakefield = resolveHubOffline('Apache Software Foundation Wakefield Massachusetts');
  assert.equal(wakefield.hub.id, 'hub-wakefield');
});

test('diacritics and case are normalized for matching', () => {
  assert.equal(normalizePlaceQuery('Düsseldorf  GERMANY'), 'dusseldorf germany');
  const resolution = resolveHubOffline('dusseldorf germany');
  assert.equal(resolution.hub.id, 'hub-dusseldorf');
});

test('unknown queries still resolve deterministically via the hash fallback', () => {
  const query = 'zzzz nonexistent place 987654';
  const a = resolveHubOffline(query);
  const b = resolveHubOffline(query);
  assert.equal(a.matchKind, 'fallback');
  assert.deepEqual(a, b);
  assert.ok(isValidCoordinates(a.hub.coordinates));
});

// ---------------------------------------------------------------------------
// Search filtering.
// ---------------------------------------------------------------------------

test('search ranks the best matching hub first', () => {
  const results = searchHubsOffline('san francisco');
  assert.ok(results.length > 0);
  assert.equal(results[0].id, 'hub-san-francisco');
});

test('search respects the result limit and returns a default directory for empty input', () => {
  assert.equal(searchHubsOffline('', 3).length, 3);
  assert.equal(searchHubsOffline('berlin', 1).length, 1);
  assert.equal(searchHubsOffline('berlin', 1)[0].id, 'hub-berlin');
});

test('search with no lexical match still yields a selectable deterministic result', () => {
  const results = searchHubsOffline('qqqq unknown hub 424242');
  assert.ok(results.length >= 1);
  assert.ok(isValidCoordinates(results[0].coordinates));
});

test('search results are unique and valid', () => {
  const results = searchHubsOffline('california', 8);
  const ids = results.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const hub of results) {
    assert.ok(isValidCoordinates(hub.coordinates));
  }
});

// ---------------------------------------------------------------------------
// Repository hub resolution + geo URI + coordinate formatting.
// ---------------------------------------------------------------------------

test('resolveRepoHub builds a fully offline resolved hub with a geo URI', () => {
  const input: RepoHubInput = {
    id: 'vitejs/vite',
    fullName: 'vitejs/vite',
    maintainerOrg: 'VoidZero & Vite Core',
    licenseSpdx: 'MIT',
    hubSearchQuery: 'VoidZero Singapore software',
  };
  const resolved = resolveRepoHub(input, 'adopt');
  assert.equal(resolved.id, 'vitejs/vite');
  assert.equal(resolved.repoId, 'vitejs/vite');
  assert.equal(resolved.title, 'vitejs/vite');
  assert.equal(resolved.source, 'offline');
  assert.equal(resolved.verdict, 'adopt');
  assert.notEqual(resolved.matchKind, 'fallback');
  assert.ok(resolved.subtitle.includes('VoidZero & Vite Core'));
  assert.ok(resolved.subtitle.includes('MIT'));
  assert.ok(resolved.geoUri.startsWith('geo:'));
  assert.ok(isValidCoordinates(resolved.position));
});

test('buildGeoUri produces a valid RFC 5870 coordinate link', () => {
  assert.equal(buildGeoUri({ lat: 37.7749, lng: -122.4194 }), 'geo:37.7749,-122.4194');
  const labeled = buildGeoUri({ lat: 52.52, lng: 13.405 }, 'Berlin');
  assert.ok(labeled.startsWith('geo:52.52,13.405'));
  assert.ok(labeled.includes('?q=Berlin'));
});

test('formatCoordinates renders hemispheres', () => {
  const text = formatCoordinates({ lat: -33.8688, lng: 151.2093 });
  assert.ok(text.includes('S'));
  assert.ok(text.includes('E'));
});

// ---------------------------------------------------------------------------
// Sovereign Maps base URL + optional live enrichment with offline fallback.
// ---------------------------------------------------------------------------

test('sovereignMapsBaseUrl defaults to loopback and strips trailing slashes', () => {
  assert.equal(sovereignMapsBaseUrl(), SOVEREIGN_MAPS_DEFAULT_URL);
  assert.equal(sovereignMapsBaseUrl('http://127.0.0.1:8182///'), 'http://127.0.0.1:8182');
  assert.equal(sovereignMapsBaseUrl('https://maps.example.com/'), 'https://maps.example.com');
});

test('searchPlacesLive parses a valid sovereign payload', async () => {
  const fetchImpl = (async () =>
    new Response(
      JSON.stringify({
        places: [
          { id: 'p1', name: 'Berlin', address: 'Berlin, Germany', lat: 52.52, lng: 13.405 },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const places = await searchPlacesLive({ query: 'berlin', fetchImpl });
  assert.ok(places);
  assert.equal(places.length, 1);
  assert.equal(places[0].name, 'Berlin');
  assert.ok(isValidCoordinates(places[0].coordinates));
});

test('searchPlacesLive accepts a bare array payload', async () => {
  const fetchImpl = (async () =>
    new Response(
      JSON.stringify([{ name: 'Tokyo', coordinates: { lat: 35.6762, lng: 139.6503 } }]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const places = await searchPlacesLive({ query: 'tokyo', fetchImpl });
  assert.ok(places);
  assert.equal(places[0].name, 'Tokyo');
});

test('searchPlacesLive returns null on network failure so callers fall back offline', async () => {
  const fetchImpl = (async () => {
    throw new Error('offline');
  }) as typeof fetch;
  const places = await searchPlacesLive({ query: 'berlin', fetchImpl });
  assert.equal(places, null);
});

test('searchPlacesLive returns null on a non-ok response', async () => {
  const fetchImpl = (async () => new Response('error', { status: 500 })) as typeof fetch;
  const places = await searchPlacesLive({ query: 'berlin', fetchImpl });
  assert.equal(places, null);
});

test('searchPlacesLive filters out invalid coordinates', async () => {
  const fetchImpl = (async () =>
    new Response(
      JSON.stringify({
        places: [
          { name: 'Bad', lat: 999, lng: 0 },
          { name: 'Also Bad', coordinates: { lat: 0, lng: 999 } },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;
  const places = await searchPlacesLive({ query: 'bad', fetchImpl });
  assert.equal(places, null);
});

// ---------------------------------------------------------------------------
// Static guarantee: the map view and package manifest carry no hosted map SDK,
// hosted-maps API key, or hosted AI dependency. Forbidden tokens are assembled
// from fragments so this guard file itself contains no forbidden substring.
// ---------------------------------------------------------------------------

const MAPS_VENDOR = 'goo' + 'gle';
const FORBIDDEN_TOKENS = [
  'react-' + MAPS_VENDOR + '-maps',
  MAPS_VENDOR + '.maps',
  'VITE_' + MAPS_VENDOR.toUpperCase() + '_MAPS',
  '@' + MAPS_VENDOR + '/genai',
  'gem' + 'ini',
  'GEM' + 'INI_API_KEY',
  'API' + 'Provider',
];

test('EcosystemMapView source contains no hosted map SDK or API key references', () => {
  const componentPath = fileURLToPath(new URL('../components/EcosystemMapView.tsx', import.meta.url));
  const source = readFileSync(componentPath, 'utf8').toLowerCase();
  for (const token of FORBIDDEN_TOKENS) {
    assert.ok(!source.includes(token.toLowerCase()), 'EcosystemMapView still references a hosted map token');
  }
  assert.ok(source.includes('vite_sovereign_maps_url'), 'map should read the sovereign maps URL');
  assert.ok(source.includes('resolverepohub'), 'map should use the offline sovereign resolver');
  assert.ok(source.includes('odbl-1.0'), 'map must show OpenStreetMap ODbL attribution');
});

test('package.json declares no hosted map or hosted AI dependencies', () => {
  const manifestPath = fileURLToPath(new URL('../../package.json', import.meta.url));
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const all = { ...manifest.dependencies, ...manifest.devDependencies };
  for (const name of Object.keys(all)) {
    const lower = name.toLowerCase();
    for (const token of FORBIDDEN_TOKENS) {
      assert.ok(!lower.includes(token.toLowerCase()), `forbidden dep ${name}`);
    }
  }
});

test('gazetteer is non-trivial and every entry has valid coordinates', () => {
  assert.ok(DEVELOPER_HUB_GAZETTEER.length >= 40);
  for (const hub of DEVELOPER_HUB_GAZETTEER) {
    assert.ok(isValidCoordinates(hub.coordinates), `${hub.id} has invalid coordinates`);
    assert.ok(hub.keywords.length > 0, `${hub.id} has no keywords`);
  }
});
