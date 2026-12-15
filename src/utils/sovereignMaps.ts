// ---------------------------------------------------------------------------
// Sovereign Ecosystem Hub Map: offline-first, keyless place resolution.
//
// Every tracked maintainer hub and every free-text search query resolves to a
// deterministic coordinate without any API key, network call, or third-party
// map SDK. A curated global developer-hub gazetteer provides real coordinates;
// a stable hash fallback guarantees that even unknown queries resolve cleanly.
//
// When a self-hosted Sovereign Maps service is reachable (VITE_SOVEREIGN_MAPS_URL,
// default http://127.0.0.1:8182) its /v1/places/search endpoint can enrich the
// free-text search, but the offline gazetteer always remains the fallback.
// ---------------------------------------------------------------------------

export interface HubCoordinates {
  lat: number;
  lng: number;
}

export interface SovereignHub {
  id: string;
  name: string;
  region: string;
  address: string;
  coordinates: HubCoordinates;
  keywords: string[];
}

export type HubMatchKind = 'exact' | 'fuzzy' | 'fallback';

export interface HubResolution {
  hub: SovereignHub;
  matchKind: HubMatchKind;
  score: number;
}

export interface ResolvedHub {
  id: string;
  title: string;
  subtitle: string;
  address: string;
  position: HubCoordinates;
  repoId?: string;
  licenseSpdx?: string;
  verdict?: string;
  source: 'offline' | 'live';
  matchKind: HubMatchKind;
  geoUri: string;
}

export interface RepoHubInput {
  id: string;
  fullName: string;
  maintainerOrg: string;
  licenseSpdx: string;
  hubSearchQuery: string;
}

export interface LivePlace {
  id: string;
  name: string;
  address: string;
  coordinates: HubCoordinates;
}

export const SOVEREIGN_MAPS_DEFAULT_URL = 'http://127.0.0.1:8182';
export const SOVEREIGN_MAPS_SEARCH_PATH = '/v1/places/search';

// Deterministic global developer-hub gazetteer. Coordinates are real city /
// foundation locations. Keywords drive offline matching; organization aliases
// are attached to their host city so catalog hub queries resolve precisely.
export const DEVELOPER_HUB_GAZETTEER: SovereignHub[] = [
  {
    id: 'hub-singapore',
    name: 'Singapore',
    region: 'Southeast Asia',
    address: 'Singapore',
    coordinates: { lat: 1.3521, lng: 103.8198 },
    keywords: ['singapore', 'voidzero', 'southeast asia', 'tech hub'],
  },
  {
    id: 'hub-menlo-park',
    name: 'Menlo Park',
    region: 'California, United States',
    address: 'Menlo Park, California, United States',
    coordinates: { lat: 37.453, lng: -122.1817 },
    keywords: ['menlo park', 'meta', 'meta headquarters', 'california'],
  },
  {
    id: 'hub-cambridge-ontario',
    name: 'Cambridge (Ontario)',
    region: 'Ontario, Canada',
    address: 'Cambridge, Ontario, Canada',
    coordinates: { lat: 43.3616, lng: -80.3144 },
    keywords: ['cambridge', 'ontario', 'canada'],
  },
  {
    id: 'hub-san-francisco',
    name: 'San Francisco',
    region: 'California, United States',
    address: 'San Francisco, California, United States',
    coordinates: { lat: 37.7749, lng: -122.4194 },
    keywords: [
      'san francisco',
      'california',
      'linux foundation',
      'gitlab',
      'hashicorp',
      'vercel',
      'mozilla',
      'wikimedia',
      'tech hub',
    ],
  },
  {
    id: 'hub-berlin',
    name: 'Berlin',
    region: 'Germany',
    address: 'Berlin, Germany',
    coordinates: { lat: 52.52, lng: 13.405 },
    keywords: ['berlin', 'germany'],
  },
  {
    id: 'hub-seattle',
    name: 'Seattle',
    region: 'Washington, United States',
    address: 'Seattle, Washington, United States',
    coordinates: { lat: 47.6062, lng: -122.3321 },
    keywords: ['seattle', 'washington', 'rust foundation'],
  },
  {
    id: 'hub-amsterdam',
    name: 'Amsterdam',
    region: 'Netherlands',
    address: 'Amsterdam, Netherlands',
    coordinates: { lat: 52.3676, lng: 4.9041 },
    keywords: ['amsterdam', 'netherlands', 'centrum wiskunde', 'informatica', 'cwi'],
  },
  {
    id: 'hub-palo-alto',
    name: 'Palo Alto',
    region: 'California, United States',
    address: 'Palo Alto, California, United States',
    coordinates: { lat: 37.4419, lng: -122.143 },
    keywords: ['palo alto', 'california'],
  },
  {
    id: 'hub-new-york',
    name: 'New York City',
    region: 'New York, United States',
    address: 'New York City, New York, United States',
    coordinates: { lat: 40.7128, lng: -74.006 },
    keywords: ['new york', 'new york city', 'nyc', 'grafana', 'grafana labs'],
  },
  {
    id: 'hub-mountain-view',
    name: 'Mountain View',
    region: 'California, United States',
    address: 'Mountain View, California, United States',
    coordinates: { lat: 37.3861, lng: -122.0839 },
    keywords: ['mountain view', 'california'],
  },
  {
    id: 'hub-lawrence',
    name: 'Lawrence',
    region: 'Kansas, United States',
    address: 'Lawrence, Kansas, United States',
    coordinates: { lat: 38.9717, lng: -95.2353 },
    keywords: ['lawrence', 'kansas'],
  },
  {
    id: 'hub-wakefield',
    name: 'Wakefield',
    region: 'Massachusetts, United States',
    address: 'Wakefield, Massachusetts, United States',
    coordinates: { lat: 42.5065, lng: -71.0728 },
    keywords: ['wakefield', 'massachusetts', 'apache software foundation', 'apache'],
  },
  {
    id: 'hub-boulder',
    name: 'Boulder',
    region: 'Colorado, United States',
    address: 'Boulder, Colorado, United States',
    coordinates: { lat: 40.015, lng: -105.2705 },
    keywords: ['boulder', 'colorado'],
  },
  {
    id: 'hub-berkeley',
    name: 'Berkeley',
    region: 'California, United States',
    address: 'Berkeley, California, United States',
    coordinates: { lat: 37.8715, lng: -122.273 },
    keywords: ['berkeley', 'university of california', 'california'],
  },
  {
    id: 'hub-charlotte',
    name: 'Charlotte',
    region: 'North Carolina, United States',
    address: 'Charlotte, North Carolina, United States',
    coordinates: { lat: 35.2271, lng: -80.8431 },
    keywords: ['charlotte', 'north carolina'],
  },
  {
    id: 'hub-portland',
    name: 'Portland',
    region: 'Oregon, United States',
    address: 'Portland, Oregon, United States',
    coordinates: { lat: 45.5152, lng: -122.6784 },
    keywords: ['portland', 'oregon'],
  },
  {
    id: 'hub-brooklyn',
    name: 'Brooklyn',
    region: 'New York, United States',
    address: 'Brooklyn, New York, United States',
    coordinates: { lat: 40.6782, lng: -73.9442 },
    keywords: ['brooklyn', 'new york'],
  },
  {
    id: 'hub-sydney',
    name: 'Sydney',
    region: 'Australia',
    address: 'Sydney, Australia',
    coordinates: { lat: -33.8688, lng: 151.2093 },
    keywords: ['sydney', 'australia', 'atlassian'],
  },
  {
    id: 'hub-dusseldorf',
    name: 'Düsseldorf',
    region: 'Germany',
    address: 'Düsseldorf, Germany',
    coordinates: { lat: 51.2277, lng: 6.7735 },
    keywords: ['dusseldorf', 'düsseldorf', 'germany'],
  },
  {
    id: 'hub-london',
    name: 'London',
    region: 'United Kingdom',
    address: 'London, United Kingdom',
    coordinates: { lat: 51.5074, lng: -0.1278 },
    keywords: ['london', 'united kingdom', 'uk', 'england'],
  },
  {
    id: 'hub-paris',
    name: 'Paris',
    region: 'France',
    address: 'Paris, France',
    coordinates: { lat: 48.8566, lng: 2.3522 },
    keywords: ['paris', 'france'],
  },
  {
    id: 'hub-tokyo',
    name: 'Tokyo',
    region: 'Japan',
    address: 'Tokyo, Japan',
    coordinates: { lat: 35.6762, lng: 139.6503 },
    keywords: ['tokyo', 'japan'],
  },
  {
    id: 'hub-beijing',
    name: 'Beijing',
    region: 'China',
    address: 'Beijing, China',
    coordinates: { lat: 39.9042, lng: 116.4074 },
    keywords: ['beijing', 'china'],
  },
  {
    id: 'hub-shanghai',
    name: 'Shanghai',
    region: 'China',
    address: 'Shanghai, China',
    coordinates: { lat: 31.2304, lng: 121.4737 },
    keywords: ['shanghai', 'china'],
  },
  {
    id: 'hub-bangalore',
    name: 'Bengaluru',
    region: 'India',
    address: 'Bengaluru, India',
    coordinates: { lat: 12.9716, lng: 77.5946 },
    keywords: ['bengaluru', 'bangalore', 'india'],
  },
  {
    id: 'hub-mumbai',
    name: 'Mumbai',
    region: 'India',
    address: 'Mumbai, India',
    coordinates: { lat: 19.076, lng: 72.8777 },
    keywords: ['mumbai', 'bombay', 'india'],
  },
  {
    id: 'hub-tel-aviv',
    name: 'Tel Aviv',
    region: 'Israel',
    address: 'Tel Aviv, Israel',
    coordinates: { lat: 32.0853, lng: 34.7818 },
    keywords: ['tel aviv', 'israel'],
  },
  {
    id: 'hub-toronto',
    name: 'Toronto',
    region: 'Ontario, Canada',
    address: 'Toronto, Ontario, Canada',
    coordinates: { lat: 43.6532, lng: -79.3832 },
    keywords: ['toronto', 'ontario', 'canada'],
  },
  {
    id: 'hub-vancouver',
    name: 'Vancouver',
    region: 'British Columbia, Canada',
    address: 'Vancouver, British Columbia, Canada',
    coordinates: { lat: 49.2827, lng: -123.1207 },
    keywords: ['vancouver', 'british columbia', 'canada'],
  },
  {
    id: 'hub-austin',
    name: 'Austin',
    region: 'Texas, United States',
    address: 'Austin, Texas, United States',
    coordinates: { lat: 30.2672, lng: -97.7431 },
    keywords: ['austin', 'texas'],
  },
  {
    id: 'hub-denver',
    name: 'Denver',
    region: 'Colorado, United States',
    address: 'Denver, Colorado, United States',
    coordinates: { lat: 39.7392, lng: -104.9903 },
    keywords: ['denver', 'colorado'],
  },
  {
    id: 'hub-chicago',
    name: 'Chicago',
    region: 'Illinois, United States',
    address: 'Chicago, Illinois, United States',
    coordinates: { lat: 41.8781, lng: -87.6298 },
    keywords: ['chicago', 'illinois'],
  },
  {
    id: 'hub-boston',
    name: 'Boston',
    region: 'Massachusetts, United States',
    address: 'Boston, Massachusetts, United States',
    coordinates: { lat: 42.3601, lng: -71.0589 },
    keywords: ['boston', 'massachusetts'],
  },
  {
    id: 'hub-los-angeles',
    name: 'Los Angeles',
    region: 'California, United States',
    address: 'Los Angeles, California, United States',
    coordinates: { lat: 34.0522, lng: -118.2437 },
    keywords: ['los angeles', 'california'],
  },
  {
    id: 'hub-san-diego',
    name: 'San Diego',
    region: 'California, United States',
    address: 'San Diego, California, United States',
    coordinates: { lat: 32.7157, lng: -117.1611 },
    keywords: ['san diego', 'california'],
  },
  {
    id: 'hub-miami',
    name: 'Miami',
    region: 'Florida, United States',
    address: 'Miami, Florida, United States',
    coordinates: { lat: 25.7617, lng: -80.1918 },
    keywords: ['miami', 'florida'],
  },
  {
    id: 'hub-atlanta',
    name: 'Atlanta',
    region: 'Georgia, United States',
    address: 'Atlanta, Georgia, United States',
    coordinates: { lat: 33.749, lng: -84.388 },
    keywords: ['atlanta', 'georgia'],
  },
  {
    id: 'hub-sao-paulo',
    name: 'São Paulo',
    region: 'Brazil',
    address: 'São Paulo, Brazil',
    coordinates: { lat: -23.5505, lng: -46.6333 },
    keywords: ['sao paulo', 'são paulo', 'brazil'],
  },
  {
    id: 'hub-buenos-aires',
    name: 'Buenos Aires',
    region: 'Argentina',
    address: 'Buenos Aires, Argentina',
    coordinates: { lat: -34.6037, lng: -58.3816 },
    keywords: ['buenos aires', 'argentina'],
  },
  {
    id: 'hub-mexico-city',
    name: 'Mexico City',
    region: 'Mexico',
    address: 'Mexico City, Mexico',
    coordinates: { lat: 19.4326, lng: -99.1332 },
    keywords: ['mexico city', 'mexico'],
  },
  {
    id: 'hub-cairo',
    name: 'Cairo',
    region: 'Egypt',
    address: 'Cairo, Egypt',
    coordinates: { lat: 30.0444, lng: 31.2357 },
    keywords: ['cairo', 'egypt'],
  },
  {
    id: 'hub-lagos',
    name: 'Lagos',
    region: 'Nigeria',
    address: 'Lagos, Nigeria',
    coordinates: { lat: 6.5244, lng: 3.3792 },
    keywords: ['lagos', 'nigeria'],
  },
  {
    id: 'hub-nairobi',
    name: 'Nairobi',
    region: 'Kenya',
    address: 'Nairobi, Kenya',
    coordinates: { lat: -1.2921, lng: 36.8219 },
    keywords: ['nairobi', 'kenya'],
  },
  {
    id: 'hub-cape-town',
    name: 'Cape Town',
    region: 'South Africa',
    address: 'Cape Town, South Africa',
    coordinates: { lat: -33.9249, lng: 18.4241 },
    keywords: ['cape town', 'south africa'],
  },
  {
    id: 'hub-johannesburg',
    name: 'Johannesburg',
    region: 'South Africa',
    address: 'Johannesburg, South Africa',
    coordinates: { lat: -26.2041, lng: 28.0473 },
    keywords: ['johannesburg', 'south africa'],
  },
  {
    id: 'hub-moscow',
    name: 'Moscow',
    region: 'Russia',
    address: 'Moscow, Russia',
    coordinates: { lat: 55.7558, lng: 37.6173 },
    keywords: ['moscow', 'russia'],
  },
  {
    id: 'hub-istanbul',
    name: 'Istanbul',
    region: 'Turkey',
    address: 'Istanbul, Turkey',
    coordinates: { lat: 41.0082, lng: 28.9784 },
    keywords: ['istanbul', 'turkey', 'turkiye'],
  },
  {
    id: 'hub-dubai',
    name: 'Dubai',
    region: 'United Arab Emirates',
    address: 'Dubai, United Arab Emirates',
    coordinates: { lat: 25.2048, lng: 55.2708 },
    keywords: ['dubai', 'united arab emirates', 'uae'],
  },
  {
    id: 'hub-seoul',
    name: 'Seoul',
    region: 'South Korea',
    address: 'Seoul, South Korea',
    coordinates: { lat: 37.5665, lng: 126.978 },
    keywords: ['seoul', 'south korea', 'korea'],
  },
  {
    id: 'hub-osaka',
    name: 'Osaka',
    region: 'Japan',
    address: 'Osaka, Japan',
    coordinates: { lat: 34.6937, lng: 135.5023 },
    keywords: ['osaka', 'japan'],
  },
  {
    id: 'hub-taipei',
    name: 'Taipei',
    region: 'Taiwan',
    address: 'Taipei',
    coordinates: { lat: 25.033, lng: 121.5654 },
    keywords: ['taipei', 'taiwan'],
  },
  {
    id: 'hub-bangkok',
    name: 'Bangkok',
    region: 'Thailand',
    address: 'Bangkok, Thailand',
    coordinates: { lat: 13.7563, lng: 100.5018 },
    keywords: ['bangkok', 'thailand'],
  },
  {
    id: 'hub-jakarta',
    name: 'Jakarta',
    region: 'Indonesia',
    address: 'Jakarta, Indonesia',
    coordinates: { lat: -6.2088, lng: 106.8456 },
    keywords: ['jakarta', 'indonesia'],
  },
  {
    id: 'hub-manila',
    name: 'Manila',
    region: 'Philippines',
    address: 'Manila, Philippines',
    coordinates: { lat: 14.5995, lng: 120.9842 },
    keywords: ['manila', 'philippines'],
  },
  {
    id: 'hub-ho-chi-minh',
    name: 'Ho Chi Minh City',
    region: 'Vietnam',
    address: 'Ho Chi Minh City, Vietnam',
    coordinates: { lat: 10.8231, lng: 106.6297 },
    keywords: ['ho chi minh', 'vietnam', 'saigon'],
  },
  {
    id: 'hub-kuala-lumpur',
    name: 'Kuala Lumpur',
    region: 'Malaysia',
    address: 'Kuala Lumpur, Malaysia',
    coordinates: { lat: 3.139, lng: 101.6869 },
    keywords: ['kuala lumpur', 'malaysia'],
  },
  {
    id: 'hub-auckland',
    name: 'Auckland',
    region: 'New Zealand',
    address: 'Auckland, New Zealand',
    coordinates: { lat: -36.8509, lng: 174.7645 },
    keywords: ['auckland', 'new zealand'],
  },
  {
    id: 'hub-helsinki',
    name: 'Helsinki',
    region: 'Finland',
    address: 'Helsinki, Finland',
    coordinates: { lat: 60.1699, lng: 24.9384 },
    keywords: ['helsinki', 'finland'],
  },
  {
    id: 'hub-stockholm',
    name: 'Stockholm',
    region: 'Sweden',
    address: 'Stockholm, Sweden',
    coordinates: { lat: 59.3293, lng: 18.0686 },
    keywords: ['stockholm', 'sweden'],
  },
  {
    id: 'hub-oslo',
    name: 'Oslo',
    region: 'Norway',
    address: 'Oslo, Norway',
    coordinates: { lat: 59.9139, lng: 10.7522 },
    keywords: ['oslo', 'norway'],
  },
  {
    id: 'hub-copenhagen',
    name: 'Copenhagen',
    region: 'Denmark',
    address: 'Copenhagen, Denmark',
    coordinates: { lat: 55.6761, lng: 12.5683 },
    keywords: ['copenhagen', 'denmark'],
  },
  {
    id: 'hub-zurich',
    name: 'Zurich',
    region: 'Switzerland',
    address: 'Zurich, Switzerland',
    coordinates: { lat: 47.3769, lng: 8.5417 },
    keywords: ['zurich', 'switzerland'],
  },
  {
    id: 'hub-munich',
    name: 'Munich',
    region: 'Germany',
    address: 'Munich, Germany',
    coordinates: { lat: 48.1351, lng: 11.582 },
    keywords: ['munich', 'münchen', 'germany'],
  },
  {
    id: 'hub-hamburg',
    name: 'Hamburg',
    region: 'Germany',
    address: 'Hamburg, Germany',
    coordinates: { lat: 53.5511, lng: 9.9937 },
    keywords: ['hamburg', 'germany'],
  },
  {
    id: 'hub-madrid',
    name: 'Madrid',
    region: 'Spain',
    address: 'Madrid, Spain',
    coordinates: { lat: 40.4168, lng: -3.7038 },
    keywords: ['madrid', 'spain'],
  },
  {
    id: 'hub-barcelona',
    name: 'Barcelona',
    region: 'Spain',
    address: 'Barcelona, Spain',
    coordinates: { lat: 41.3874, lng: 2.1686 },
    keywords: ['barcelona', 'spain'],
  },
  {
    id: 'hub-lisbon',
    name: 'Lisbon',
    region: 'Portugal',
    address: 'Lisbon, Portugal',
    coordinates: { lat: 38.7223, lng: -9.1393 },
    keywords: ['lisbon', 'portugal'],
  },
  {
    id: 'hub-dublin',
    name: 'Dublin',
    region: 'Ireland',
    address: 'Dublin, Ireland',
    coordinates: { lat: 53.3498, lng: -6.2603 },
    keywords: ['dublin', 'ireland'],
  },
  {
    id: 'hub-edinburgh',
    name: 'Edinburgh',
    region: 'United Kingdom',
    address: 'Edinburgh, United Kingdom',
    coordinates: { lat: 55.9533, lng: -3.1883 },
    keywords: ['edinburgh', 'scotland', 'united kingdom'],
  },
  {
    id: 'hub-warsaw',
    name: 'Warsaw',
    region: 'Poland',
    address: 'Warsaw, Poland',
    coordinates: { lat: 52.2297, lng: 21.0122 },
    keywords: ['warsaw', 'poland'],
  },
  {
    id: 'hub-prague',
    name: 'Prague',
    region: 'Czechia',
    address: 'Prague, Czechia',
    coordinates: { lat: 50.0755, lng: 14.4378 },
    keywords: ['prague', 'czechia', 'czech republic'],
  },
  {
    id: 'hub-vienna',
    name: 'Vienna',
    region: 'Austria',
    address: 'Vienna, Austria',
    coordinates: { lat: 48.2082, lng: 16.3738 },
    keywords: ['vienna', 'austria'],
  },
  {
    id: 'hub-budapest',
    name: 'Budapest',
    region: 'Hungary',
    address: 'Budapest, Hungary',
    coordinates: { lat: 47.4979, lng: 19.0402 },
    keywords: ['budapest', 'hungary'],
  },
  {
    id: 'hub-athens',
    name: 'Athens',
    region: 'Greece',
    address: 'Athens, Greece',
    coordinates: { lat: 37.9838, lng: 23.7275 },
    keywords: ['athens', 'greece'],
  },
  {
    id: 'hub-rome',
    name: 'Rome',
    region: 'Italy',
    address: 'Rome, Italy',
    coordinates: { lat: 41.9028, lng: 12.4964 },
    keywords: ['rome', 'italy'],
  },
  {
    id: 'hub-milan',
    name: 'Milan',
    region: 'Italy',
    address: 'Milan, Italy',
    coordinates: { lat: 45.4642, lng: 9.19 },
    keywords: ['milan', 'italy'],
  },
  {
    id: 'hub-brussels',
    name: 'Brussels',
    region: 'Belgium',
    address: 'Brussels, Belgium',
    coordinates: { lat: 50.8503, lng: 4.3517 },
    keywords: ['brussels', 'belgium'],
  },
  {
    id: 'hub-tallinn',
    name: 'Tallinn',
    region: 'Estonia',
    address: 'Tallinn, Estonia',
    coordinates: { lat: 59.437, lng: 24.7536 },
    keywords: ['tallinn', 'estonia'],
  },
  {
    id: 'hub-reykjavik',
    name: 'Reykjavik',
    region: 'Iceland',
    address: 'Reykjavik, Iceland',
    coordinates: { lat: 64.1466, lng: -21.9426 },
    keywords: ['reykjavik', 'iceland'],
  },
];

// Normalize a query for deterministic matching: lowercase, strip diacritics,
// collapse whitespace, and drop punctuation that does not help place matching.
export function normalizePlaceQuery(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(normalized: string): string[] {
  return normalized.split(' ').filter((t) => t.length > 0);
}

// Stable non-cryptographic hash (FNV-1a) used only for the deterministic
// fallback coordinate pick. It never leaves the client.
function stableHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function scoreHub(hub: SovereignHub, normalizedQuery: string, tokens: string[]): number {
  if (!normalizedQuery) return 0;
  let score = 0;
  const nameNorm = normalizePlaceQuery(hub.name);
  const regionNorm = normalizePlaceQuery(hub.region);

  if (normalizedQuery === nameNorm) score += 120;
  if (normalizedQuery.includes(nameNorm)) score += 40;
  if (nameNorm.includes(normalizedQuery) && normalizedQuery.length >= 3) score += 25;

  for (const keyword of hub.keywords) {
    const kwNorm = normalizePlaceQuery(keyword);
    if (!kwNorm) continue;
    if (normalizedQuery === kwNorm) {
      score += 60 + kwNorm.length;
    } else if (normalizedQuery.includes(kwNorm)) {
      score += 10 + kwNorm.length;
    }
  }

  for (const token of tokens) {
    if (token.length < 3) continue;
    if (regionNorm.includes(token)) score += 3;
  }

  return score;
}

export function isValidCoordinates(value: unknown): value is HubCoordinates {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { lat?: unknown; lng?: unknown };
  return (
    typeof candidate.lat === 'number' &&
    typeof candidate.lng === 'number' &&
    Number.isFinite(candidate.lat) &&
    Number.isFinite(candidate.lng) &&
    candidate.lat >= -90 &&
    candidate.lat <= 90 &&
    candidate.lng >= -180 &&
    candidate.lng <= 180
  );
}

// Resolve any query to a real gazetteer hub deterministically. When nothing
// matches, a stable hash picks a hub so the result is always valid and repeatable.
export function resolveHubOffline(query: string): HubResolution {
  const normalized = normalizePlaceQuery(query);
  const tokens = tokenize(normalized);

  let best: SovereignHub | null = null;
  let bestScore = 0;
  for (const hub of DEVELOPER_HUB_GAZETTEER) {
    const score = scoreHub(hub, normalized, tokens);
    if (score > bestScore) {
      bestScore = score;
      best = hub;
    }
  }

  if (best && bestScore > 0) {
    const nameNorm = normalizePlaceQuery(best.name);
    const exact =
      normalized === nameNorm ||
      best.keywords.some((k) => normalizePlaceQuery(k) === normalized);
    return { hub: best, matchKind: exact ? 'exact' : 'fuzzy', score: bestScore };
  }

  const index = stableHash(normalized || 'sovereign-hub') % DEVELOPER_HUB_GAZETTEER.length;
  return { hub: DEVELOPER_HUB_GAZETTEER[index], matchKind: 'fallback', score: 0 };
}

// Rank gazetteer hubs for the search box. Empty query returns a default
// directory; a non-empty query with no lexical match still yields the
// deterministic resolution so selection always works offline.
export function searchHubsOffline(query: string, limit = 8): SovereignHub[] {
  const normalized = normalizePlaceQuery(query);
  const safeLimit = Math.max(1, Math.floor(limit));

  if (!normalized) {
    return DEVELOPER_HUB_GAZETTEER.slice(0, safeLimit);
  }

  const tokens = tokenize(normalized);
  const scored = DEVELOPER_HUB_GAZETTEER.map((hub) => ({
    hub,
    score: scoreHub(hub, normalized, tokens),
  }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.hub.name.localeCompare(b.hub.name));

  const results = scored.slice(0, safeLimit).map((entry) => entry.hub);
  if (results.length === 0) {
    results.push(resolveHubOffline(query).hub);
  }
  return results;
}

export function roundCoordinate(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

// RFC 5870 geo URI. Replaces external hosted-map links with an offline-friendly
// coordinate link that native map handlers can open.
export function buildGeoUri(coordinates: HubCoordinates, label?: string): string {
  const lat = roundCoordinate(coordinates.lat);
  const lng = roundCoordinate(coordinates.lng);
  const base = `geo:${lat},${lng}`;
  if (!label) return base;
  return `${base}?q=${encodeURIComponent(label)}`;
}

export function formatCoordinates(coordinates: HubCoordinates): string {
  const lat = roundCoordinate(coordinates.lat);
  const lng = roundCoordinate(coordinates.lng);
  const latHemisphere = lat >= 0 ? 'N' : 'S';
  const lngHemisphere = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latHemisphere}, ${Math.abs(lng).toFixed(4)}° ${lngHemisphere}`;
}

// Resolve a tracked repository's maintainer hub fully offline and deterministically.
export function resolveRepoHub(repo: RepoHubInput, verdict?: string): ResolvedHub {
  const resolution = resolveHubOffline(repo.hubSearchQuery);
  const verdictLabel = verdict ? verdict.toUpperCase() : 'TRACKED';
  return {
    id: repo.id,
    title: repo.fullName,
    subtitle: `${repo.maintainerOrg} · ${repo.licenseSpdx} · ${verdictLabel}`,
    address: resolution.hub.address,
    position: resolution.hub.coordinates,
    repoId: repo.id,
    licenseSpdx: repo.licenseSpdx,
    verdict,
    source: 'offline',
    matchKind: resolution.matchKind,
    geoUri: buildGeoUri(resolution.hub.coordinates, resolution.hub.name),
  };
}

// Resolve the Sovereign Maps base URL from an optional env override, stripping
// trailing slashes. Defaults to loopback so no external host is ever required.
export function sovereignMapsBaseUrl(rawUrl?: string): string {
  const trimmed = (rawUrl ?? '').trim();
  const base = trimmed || SOVEREIGN_MAPS_DEFAULT_URL;
  return base.replace(/\/+$/, '');
}

export interface LiveSearchOptions {
  baseUrl?: string;
  query: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function parseLivePlaces(payload: unknown): LivePlace[] {
  const list: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { places?: unknown }).places)
    ? ((payload as { places: unknown[] }).places)
    : [];

  const places: LivePlace[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const coordinatesCandidate =
      record.coordinates ?? record.location ?? { lat: record.lat, lng: record.lng };
    if (!isValidCoordinates(coordinatesCandidate)) continue;
    const name =
      typeof record.name === 'string' && record.name
        ? record.name
        : typeof record.displayName === 'string'
        ? record.displayName
        : '';
    if (!name) continue;
    places.push({
      id: typeof record.id === 'string' && record.id ? record.id : `live-${places.length}`,
      name,
      address:
        typeof record.address === 'string'
          ? record.address
          : typeof record.formattedAddress === 'string'
          ? record.formattedAddress
          : name,
      coordinates: coordinatesCandidate,
    });
  }
  return places;
}

// Optional live enrichment against the self-hosted Sovereign Maps service.
// Returns null on any failure so callers always fall back to the offline
// gazetteer. No API key is sent or required.
export async function searchPlacesLive(options: LiveSearchOptions): Promise<LivePlace[] | null> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') return null;

  const base = sovereignMapsBaseUrl(options.baseUrl);
  const url = `${base}${SOVEREIGN_MAPS_SEARCH_PATH}?q=${encodeURIComponent(options.query)}`;
  const timeoutMs = options.timeoutMs ?? 1500;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      return null;
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as unknown;
    const places = parseLivePlaces(payload);
    return places.length > 0 ? places : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
