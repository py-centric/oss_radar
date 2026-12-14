/// <reference types="google.maps" />
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
} from 'lucide-react';
import type { Repository } from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';

interface ResolvedHub {
  id: string;
  title: string;
  subtitle: string;
  address: string;
  position: google.maps.LatLngLiteral;
  googleMapsUri?: string;
  repoId?: string;
  licenseSpdx?: string;
  verdict?: string;
}

interface EcosystemMapViewProps {
  evaluatedRepos: EvaluatedRepository[];
  focusedRepo: Repository | null;
  onInspectRepo: (repo: Repository) => void;
  onClearFocusedRepo: () => void;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

const DEFAULT_CENTER: google.maps.LatLngLiteral = { lat: 28, lng: -20 };
const DEFAULT_ZOOM = 2.4;

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '').toUpperCase();
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QUOTA') ||
    msg.includes('429')
  );
}

function HubMarker({
  hub,
  isSelected,
  onSelect,
  onClose,
  onInspectRepo,
}: {
  hub: ResolvedHub;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onInspectRepo?: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinBg =
    hub.verdict === 'adopt'
      ? '#15803d'
      : hub.verdict === 'review'
      ? '#b45309'
      : hub.verdict === 'restricted'
      ? '#b91c1c'
      : '#2563eb';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={hub.position}
        title={hub.title}
        onClick={onSelect}
      >
        <Pin
          background={pinBg}
          borderColor="#ffffff"
          glyphColor="#ffffff"
          scale={isSelected ? 1.2 : 1}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={280}
          onCloseClick={onClose}
          headerContent={
            <span className="font-display text-sm font-bold text-slate-900">
              {hub.title}
            </span>
          }
        >
          <div className="pt-0.5 space-y-1.5 text-slate-900">
            <p className="text-xs text-slate-600">{hub.subtitle}</p>
            {hub.address && <p className="text-xs text-slate-500">{hub.address}</p>}
            <div className="pt-1 flex items-center gap-3 text-xs font-medium">
              {onInspectRepo && (
                <button
                  type="button"
                  onClick={onInspectRepo}
                  className="text-blue-600 hover:text-blue-800 underline"
                >
                  Open Repo Audit
                </button>
              )}
              {hub.googleMapsUri && (
                <a
                  href={hub.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 underline"
                >
                  Google Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapWorkspaceInner({
  evaluatedRepos,
  focusedRepo,
  onInspectRepo,
  onClearFocusedRepo,
}: EcosystemMapViewProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const [hubs, setHubs] = useState<Record<string, ResolvedHub>>({});
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [lookupLoadingId, setLookupLoadingId] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Places API (New) Autocomplete state
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastAutocompleteKeyRef = useRef<string | null>(null);
  const lastFocusedRepoIdRef = useRef<string | null>(null);
  const hubsRef = useRef<Record<string, ResolvedHub>>(hubs);

  useEffect(() => {
    hubsRef.current = hubs;
  }, [hubs]);

  const panToPosition = useCallback(
    (pos: google.maps.LatLngLiteral, zoom = 10) => {
      if (!map) return;
      map.panTo(pos);
      map.setZoom(zoom);
    },
    [map]
  );

  // Resolve a repository maintainer hub via Places API (New) Place.searchByText
  const resolveRepoHub = useCallback(
    async (item: EvaluatedRepository) => {
      const existing = hubsRef.current[item.repo.id];
      if (existing) {
        setSelectedHubId(existing.id);
        panToPosition(existing.position, 10);
        return;
      }

      if (!placesLib) {
        setLookupError('Google Maps Places library is still initializing. Please try again in a moment.');
        return;
      }

      setLookupLoadingId(item.repo.id);
      setLookupError(null);

      try {
        const { Place } = placesLib;
        const { places } = await Place.searchByText({
          textQuery: item.repo.hubSearchQuery,
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'googleMapsURI'],
          maxResultCount: 1,
        });

        const first = places?.[0];
        if (!first?.location) {
          setLookupError(`No verified Google Maps location found for ${item.repo.maintainerOrg}.`);
          setLookupLoadingId(null);
          return;
        }

        const position: google.maps.LatLngLiteral = {
          lat: first.location.lat(),
          lng: first.location.lng(),
        };

        const resolved: ResolvedHub = {
          id: item.repo.id,
          title: item.repo.fullName,
          subtitle: `${item.repo.maintainerOrg} · ${item.repo.licenseSpdx} · ${item.evaluation.status.toUpperCase()}`,
          address: first.formattedAddress || first.displayName || '',
          position,
          googleMapsUri: first.googleMapsURI || undefined,
          repoId: item.repo.id,
          licenseSpdx: item.repo.licenseSpdx,
          verdict: item.evaluation.status,
        };

        setHubs((prev) => ({ ...prev, [resolved.id]: resolved }));
        setSelectedHubId(resolved.id);
        panToPosition(position, 10);
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setLookupError('Unable to resolve this location right now. Please try again or search directly.');
      } finally {
        setLookupLoadingId(null);
      }
    },
    [placesLib, panToPosition]
  );

  // Auto-resolve when user navigates from a repo row's "Locate Hub" button
  useEffect(() => {
    if (!focusedRepo || !placesLib) return;
    if (lastFocusedRepoIdRef.current === focusedRepo.id) return;
    const match = evaluatedRepos.find((r) => r.repo.id === focusedRepo.id);
    if (!match) return;
    lastFocusedRepoIdRef.current = focusedRepo.id;
    void resolveRepoHub(match);
    onClearFocusedRepo();
  }, [focusedRepo, placesLib, evaluatedRepos, resolveRepoHub, onClearFocusedRepo]);

  // Debounced Places API (New) AutocompleteSuggestion with session token
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!placesLib || trimmed.length < 3) {
      if (trimmed === '') {
        lastAutocompleteKeyRef.current = null;
      }
      setSuggestions([]);
      setIsSearchingPlaces(false);
      return;
    }

    if (lastAutocompleteKeyRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastAutocompleteKeyRef.current = trimmed;
      setIsSearchingPlaces(true);
      setLookupError(null);

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
          setIsSearchingPlaces(false);
        })
        .catch((err) => {
          if (cancelled) return;
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSuggestions([]);
          setIsSearchingPlaces(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchInput, placesLib]);

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;

    setSuggestions([]);
    setSearchInput(prediction.text.text);
    setLookupError(null);

    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'googleMapsURI'],
      });
      // Reset session token after place selection per billing optimization best practice
      sessionTokenRef.current = null;

      if (!place.location) {
        setLookupError('Selected place has no map coordinates.');
        return;
      }

      const position: google.maps.LatLngLiteral = {
        lat: place.location.lat(),
        lng: place.location.lng(),
      };

      const placeId = place.id || `place-${Date.now()}`;
      const resolved: ResolvedHub = {
        id: placeId,
        title: place.displayName || prediction.text.text,
        subtitle: 'Open-Source Ecosystem Hub / Tech Community',
        address: place.formattedAddress || '',
        position,
        googleMapsUri: place.googleMapsURI || undefined,
      };

      setHubs((prev) => ({ ...prev, [resolved.id]: resolved }));
      setSelectedHubId(resolved.id);
      panToPosition(position, 11);
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setLookupError('Unable to fetch place details right now.');
    }
  };

  const resolvedList = Object.values(hubs);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left Directory Panel */}
      <aside className="lg:col-span-4 liquid-glass rounded-xl flex flex-col overflow-hidden h-[560px] lg:h-[620px]">
        <div className="p-4 border-b border-slate-200/70 dark:border-white/10 space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Global Maintainer &amp; Foundation Hubs
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Search any developer hub or click a tracked repository below to resolve its real location on Google Maps.
            </p>
          </div>

          <div className="relative">
            <label htmlFor="hub-place-search" className="sr-only">
              Search open-source foundations, tech hubs, or cities
            </label>
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="hub-place-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search foundation, city, or tech hub..."
              className="w-full h-9 pl-9 pr-8 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900/90 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
            {isSearchingPlaces && (
              <Loader2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
            )}

            {suggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="Place suggestions"
                className="absolute z-20 left-0 right-0 mt-1 liquid-glass-overlay rounded-lg divide-y divide-slate-100/70 dark:divide-white/10 max-h-56 overflow-y-auto"
              >
                {suggestions.map((sug, idx) => {
                  const text = sug.placePrediction?.text?.text;
                  if (!text) return null;
                  return (
                    <li key={sug.placePrediction?.placeId || idx}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(sug)}
                        className="w-full px-3 py-2 text-left text-xs text-slate-800 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-900 dark:hover:text-blue-300 transition-colors flex items-center gap-2"
                      >
                        <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                        <span className="truncate">{text}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {lookupError && (
            <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{lookupError}</span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          {evaluatedRepos.slice(0, 14).map((item) => {
            const isPinned = Boolean(hubs[item.repo.id]);
            const isLoading = lookupLoadingId === item.repo.id;
            const isSelected = selectedHubId === item.repo.id;
            return (
              <button
                key={item.repo.id}
                type="button"
                onClick={() => void resolveRepoHub(item)}
                className={`w-full px-4 py-3 text-left transition-colors flex items-start justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                  isSelected ? 'bg-blue-50/70 dark:bg-blue-950/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.repo.fullName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                    {item.repo.maintainerOrg} · {item.repo.licenseSpdx}
                  </p>
                </div>
                <span className="text-xs font-medium shrink-0 mt-0.5">
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                  ) : isPinned ? (
                    <span className="text-emerald-700 dark:text-emerald-400">Pinned</span>
                  ) : (
                    <span className="text-blue-600 dark:text-blue-400">Locate</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200/70 dark:border-white/[0.08] bg-white/35 dark:bg-white/[0.025] text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
          <span className="tabular-nums">{resolvedList.length} pinned on map</span>
          <span>Live via Google Places</span>
        </div>
      </aside>

      {/* Interactive Google Map Viewport */}
      <div className="lg:col-span-8 liquid-glass rounded-xl overflow-hidden flex flex-col">
        <div
          data-testid="ecosystem-google-map"
          className="relative w-full h-[560px] lg:h-[620px]"
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={DEFAULT_CENTER}
            defaultZoom={DEFAULT_ZOOM}
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {resolvedList.map((hub) => {
              const matchedRepo = hub.repoId
                ? evaluatedRepos.find((r) => r.repo.id === hub.repoId)?.repo
                : undefined;
              return (
                <HubMarker
                  key={hub.id}
                  hub={hub}
                  isSelected={selectedHubId === hub.id}
                  onSelect={() => setSelectedHubId(hub.id)}
                  onClose={() => setSelectedHubId(null)}
                  onInspectRepo={matchedRepo ? () => onInspectRepo(matchedRepo) : undefined}
                />
              );
            })}
          </GoogleMap>
        </div>
      </div>
    </div>
  );
}

export function EcosystemMapView(props: EcosystemMapViewProps) {
  if (!MAPS_API_KEY) {
    return (
      <section className="liquid-glass rounded-xl p-8 text-center space-y-2">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Google Maps API key not configured
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Configure VITE_GOOGLE_MAPS_API_KEY in your environment secrets to explore open-source maintainer hubs on Google Maps.
        </p>
      </section>
    );
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['places', 'marker']}
      language="en"
      region="US"
    >
      <MapWorkspaceInner {...props} />
    </APIProvider>
  );
}
