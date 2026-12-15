import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Globe,
  Loader2,
  Locate,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { Repository } from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';
import {
  buildGeoUri,
  formatCoordinates,
  resolveRepoHub,
  searchHubsOffline,
  searchPlacesLive,
  sovereignMapsBaseUrl,
  type HubCoordinates,
  type HubMatchKind,
  type ResolvedHub,
} from '../utils/sovereignMaps';
import {
  CONTINENT_SHAPES,
  WORLD_HEIGHT,
  WORLD_VIEWBOX,
  buildGraticule,
  clientToWorld,
  panViewBox,
  projectCoordinates,
  viewBoxForCoordinates,
  viewBoxToString,
  zoomViewBox,
  type MapViewBox,
} from '../utils/sovereignMapGeometry';

interface EcosystemMapViewProps {
  evaluatedRepos: EvaluatedRepository[];
  focusedRepo: Repository | null;
  onInspectRepo: (repo: Repository) => void;
  onClearFocusedRepo: () => void;
}

interface HubSuggestion {
  id: string;
  name: string;
  address: string;
  coordinates: HubCoordinates;
  source: 'offline' | 'live';
}

const HAS_EXPLICIT_SOVEREIGN_MAPS = Boolean(
  (import.meta.env.VITE_SOVEREIGN_MAPS_URL as string | undefined)?.trim()
);

const SOVEREIGN_MAPS_URL = sovereignMapsBaseUrl(
  import.meta.env.VITE_SOVEREIGN_MAPS_URL as string | undefined
);

const GRATICULE = buildGraticule(30);

function verdictColor(verdict?: string): string {
  if (verdict === 'adopt') return '#15803d';
  if (verdict === 'review') return '#b45309';
  if (verdict === 'restricted') return '#b91c1c';
  return '#2563eb';
}

function suggestionFromHub(hub: {
  id: string;
  name: string;
  address: string;
  coordinates: HubCoordinates;
}): HubSuggestion {
  return { ...hub, source: 'offline' };
}

function HubDetailCard({
  hub,
  onClose,
  onInspectRepo,
}: {
  hub: ResolvedHub;
  onClose: () => void;
  onInspectRepo?: () => void;
}) {
  return (
    <div
      data-testid="hub-detail-card"
      className="absolute left-3 bottom-3 z-20 w-[290px] max-w-[calc(100%-24px)] liquid-glass-overlay rounded-xl p-4 space-y-2 shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            {hub.title}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{hub.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close hub details"
          className="shrink-0 p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {hub.address && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{hub.address}</p>
      )}

      <p className="text-xs font-mono text-slate-700 dark:text-slate-300 tabular-nums">
        {formatCoordinates(hub.position)}
      </p>

      <div className="flex items-center gap-2 text-[11px]">
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-medium ${
            hub.source === 'live'
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
          }`}
        >
          <Globe className="w-3 h-3" aria-hidden="true" />
          {hub.source === 'live' ? 'Live sovereign' : 'Offline gazetteer'}
        </span>
        {hub.matchKind === 'fallback' && (
          <span className="text-amber-700 dark:text-amber-400">Best-effort match</span>
        )}
      </div>

      <div className="pt-1 flex items-center gap-3 text-xs font-medium">
        {onInspectRepo && (
          <button
            type="button"
            onClick={onInspectRepo}
            className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 underline"
          >
            Open Repo Audit
          </button>
        )}
        <a
          href={hub.geoUri}
          className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-slate-100 underline"
        >
          <Navigation className="w-3 h-3" aria-hidden="true" />
          geo: coordinates
        </a>
      </div>
    </div>
  );
}

export function EcosystemMapView({
  evaluatedRepos,
  focusedRepo,
  onInspectRepo,
  onClearFocusedRepo,
}: EcosystemMapViewProps) {
  const [hubs, setHubs] = useState<Record<string, ResolvedHub>>({});
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [liveSuggestions, setLiveSuggestions] = useState<HubSuggestion[]>([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [liveAvailable, setLiveAvailable] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [viewBox, setViewBox] = useState<MapViewBox>(WORLD_VIEWBOX);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);
  const lastFocusedRepoIdRef = useRef<string | null>(null);
  const hubsRef = useRef(hubs);

  useEffect(() => {
    hubsRef.current = hubs;
  }, [hubs]);

  const zoomScale = viewBox.w / WORLD_VIEWBOX.w;

  const focusPosition = useCallback((position: HubCoordinates, zoom = 6) => {
    setViewBox(viewBoxForCoordinates(position, zoom));
  }, []);

  const pinHub = useCallback(
    (hub: ResolvedHub, zoom = 6) => {
      setHubs((prev) => ({ ...prev, [hub.id]: hub }));
      setSelectedHubId(hub.id);
      focusPosition(hub.position, zoom);
    },
    [focusPosition]
  );

  // Tracked maintainer hubs resolve deterministically offline. No API key, no
  // network round-trip, so "Locate Hub" always succeeds.
  const resolveTrackedRepo = useCallback(
    (item: EvaluatedRepository) => {
      const existing = hubsRef.current[item.repo.id];
      if (existing) {
        setSelectedHubId(existing.id);
        focusPosition(existing.position, 6);
        return;
      }
      const resolved = resolveRepoHub(item.repo, item.evaluation.status);
      pinHub(resolved, 6);
    },
    [focusPosition, pinHub]
  );

  // Auto-resolve when navigating from a repo row's "Locate Hub" action.
  useEffect(() => {
    if (!focusedRepo) return;
    if (lastFocusedRepoIdRef.current === focusedRepo.id) return;
    const match = evaluatedRepos.find((r) => r.repo.id === focusedRepo.id);
    if (!match) return;
    lastFocusedRepoIdRef.current = focusedRepo.id;
    resolveTrackedRepo(match);
    onClearFocusedRepo();
  }, [focusedRepo, evaluatedRepos, resolveTrackedRepo, onClearFocusedRepo]);

  // Offline suggestions are instant and deterministic.
  const offlineSuggestions = useMemo<HubSuggestion[]>(() => {
    const trimmed = searchInput.trim();
    if (trimmed.length < 2) return [];
    return searchHubsOffline(trimmed, 8).map(suggestionFromHub);
  }, [searchInput]);

  // Optional live enrichment against the self-hosted Sovereign Maps service.
  // Failure is silent; the offline gazetteer remains authoritative.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!HAS_EXPLICIT_SOVEREIGN_MAPS || trimmed.length < 2) {
      setLiveSuggestions([]);
      setIsSearchingLive(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setIsSearchingLive(true);
    const timer = window.setTimeout(() => {
      void searchPlacesLive({
        baseUrl: SOVEREIGN_MAPS_URL,
        query: trimmed,
        signal: controller.signal,
        timeoutMs: 1500,
      })
        .then((places) => {
          if (cancelled) return;
          if (places && places.length > 0) {
            setLiveAvailable(true);
            setLiveSuggestions(
              places.slice(0, 5).map((place) => ({
                id: place.id,
                name: place.name,
                address: place.address,
                coordinates: place.coordinates,
                source: 'live' as const,
              }))
            );
          } else {
            setLiveSuggestions([]);
          }
        })
        .catch(() => {
          if (!cancelled) setLiveSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingLive(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [searchInput]);

  const suggestions = useMemo<HubSuggestion[]>(() => {
    const merged: HubSuggestion[] = [];
    const seen = new Set<string>();
    for (const sug of [...liveSuggestions, ...offlineSuggestions]) {
      const key = sug.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(sug);
      if (merged.length >= 8) break;
    }
    return merged;
  }, [liveSuggestions, offlineSuggestions]);

  const handleSelectSuggestion = useCallback(
    (sug: HubSuggestion) => {
      setSearchInput(sug.name);
      setLiveSuggestions([]);
      setLookupError(null);
      const matchKind: HubMatchKind = sug.source === 'live' ? 'exact' : 'fuzzy';
      const resolved: ResolvedHub = {
        id: `search-${sug.id}`,
        title: sug.name,
        subtitle:
          sug.source === 'live'
            ? 'Open-Source Ecosystem Hub / Live sovereign result'
            : 'Open-Source Ecosystem Hub / Offline gazetteer',
        address: sug.address,
        position: sug.coordinates,
        source: sug.source,
        matchKind,
        geoUri: buildGeoUri(sug.coordinates, sug.name),
      };
      pinHub(resolved, 7);
    },
    [pinHub]
  );

  // Native non-passive wheel handler so we can preventDefault and zoom toward
  // the cursor position.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      setViewBox((prev) => {
        const focus = clientToWorld(event.clientX, event.clientY, rect, prev);
        const factor = event.deltaY < 0 ? 1.25 : 1 / 1.25;
        return zoomViewBox(prev, factor, focus);
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const handlePointerDown = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    dragRef.current = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
    svg.setPointerCapture(event.pointerId);
  }, []);

  const handlePointerMove = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    const svg = svgRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dx = ((event.clientX - drag.lastX) / rect.width) * viewBox.w;
    const dy = ((event.clientY - drag.lastY) / rect.height) * viewBox.h;
    dragRef.current = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
    setViewBox((prev) => panViewBox(prev, -dx, -dy));
  }, [viewBox.w, viewBox.h]);

  const handlePointerUp = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
    if (svg?.hasPointerCapture(event.pointerId)) {
      svg.releasePointerCapture(event.pointerId);
    }
  }, []);

  const zoomBy = useCallback((factor: number) => {
    setViewBox((prev) => zoomViewBox(prev, factor));
  }, []);

  const resetView = useCallback(() => setViewBox(WORLD_VIEWBOX), []);

  const resolvedList = Object.values(hubs);
  const selectedHub = selectedHubId ? hubs[selectedHubId] : null;
  const selectedMatchedRepo = selectedHub?.repoId
    ? evaluatedRepos.find((r) => r.repo.id === selectedHub.repoId)?.repo
    : undefined;

  const markerRadius = 6 * zoomScale;
  const markerStroke = 1.5 * zoomScale;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left directory panel */}
      <aside className="lg:col-span-4 liquid-glass rounded-xl flex flex-col overflow-hidden h-[560px] lg:h-[620px]">
        <div className="p-4 border-b border-slate-200/70 dark:border-white/10 space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Global Maintainer &amp; Foundation Hubs
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Search any developer hub or select a tracked repository. Every hub resolves
              offline from the sovereign gazetteer, with optional live enrichment.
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
            {isSearchingLive && (
              <Loader2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
            )}

            {suggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="Place suggestions"
                className="absolute z-20 left-0 right-0 mt-1 liquid-glass-overlay rounded-lg divide-y divide-slate-100/70 dark:divide-white/10 max-h-56 overflow-y-auto"
              >
                {suggestions.map((sug) => (
                  <li key={`${sug.source}-${sug.id}`}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(sug)}
                      className="w-full px-3 py-2 text-left text-xs text-slate-800 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-900 dark:hover:text-blue-300 transition-colors flex items-center gap-2"
                    >
                      <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                      <span className="truncate">{sug.name}</span>
                      {sug.source === 'live' && (
                        <span className="ml-auto shrink-0 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          live
                        </span>
                      )}
                    </button>
                  </li>
                ))}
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
            const isSelected = selectedHubId === item.repo.id;
            return (
              <button
                key={item.repo.id}
                type="button"
                onClick={() => resolveTrackedRepo(item)}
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
                  {isPinned ? (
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
          <span>{liveAvailable ? 'Live sovereign enrichment' : 'Offline sovereign gazetteer'}</span>
        </div>
      </aside>

      {/* Interactive sovereign SVG map viewport */}
      <div className="lg:col-span-8 liquid-glass rounded-xl overflow-hidden flex flex-col">
        <div
          data-testid="ecosystem-sovereign-map"
          className="relative w-full h-[560px] lg:h-[620px]"
        >
          <svg
            ref={svgRef}
            role="application"
            aria-label="Sovereign ecosystem hub world map. Drag to pan, scroll or use buttons to zoom."
            viewBox={viewBoxToString(viewBox)}
            className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing bg-slate-100 dark:bg-slate-950"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            {/* Ocean backdrop */}
            <rect x={0} y={0} width={WORLD_VIEWBOX.w} height={WORLD_HEIGHT} className="fill-sky-100 dark:fill-slate-900" />

            {/* Graticule */}
            <g className="stroke-slate-300/50 dark:stroke-slate-700/40" strokeWidth={0.5 * zoomScale}>
              {GRATICULE.map((line) => (
                <line key={line.id} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
              ))}
            </g>

            {/* Landmasses */}
            <g className="fill-emerald-200/80 dark:fill-emerald-900/50 stroke-emerald-400/60 dark:stroke-emerald-700/50" strokeWidth={0.75 * zoomScale}>
              {CONTINENT_SHAPES.map((shape) => (
                <path key={shape.id} d={shape.path} />
              ))}
            </g>

            {/* Hub markers */}
            <g>
              {resolvedList.map((hub) => {
                const point = projectCoordinates(hub.position);
                const isSelected = selectedHubId === hub.id;
                const color = verdictColor(hub.verdict);
                return (
                  <g
                    key={hub.id}
                    transform={`translate(${point.x}, ${point.y})`}
                    className="cursor-pointer"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setSelectedHubId(hub.id)}
                  >
                    {isSelected && (
                      <circle r={markerRadius * 2} fill={color} opacity={0.2}>
                        <animate attributeName="r" values={`${markerRadius * 1.4};${markerRadius * 2.4};${markerRadius * 1.4}`} dur="2s" repeatCount="indefinite" />
                      </circle>
                    )}
                    <circle
                      r={isSelected ? markerRadius * 1.3 : markerRadius}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth={markerStroke}
                    />
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Zoom controls */}
          <div className="absolute right-3 top-3 z-10 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => zoomBy(1.4)}
              aria-label="Zoom in"
              className="p-2 liquid-glass-btn rounded-lg text-slate-700 dark:text-slate-200"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1 / 1.4)}
              aria-label="Zoom out"
              className="p-2 liquid-glass-btn rounded-lg text-slate-700 dark:text-slate-200"
            >
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={resetView}
              aria-label="Reset world view"
              className="p-2 liquid-glass-btn rounded-lg text-slate-700 dark:text-slate-200"
            >
              <Locate className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Selected hub detail card */}
          {selectedHub && (
            <HubDetailCard
              hub={selectedHub}
              onClose={() => setSelectedHubId(null)}
              onInspectRepo={
                selectedMatchedRepo ? () => onInspectRepo(selectedMatchedRepo) : undefined
              }
            />
          )}

          {/* Mandatory OpenStreetMap attribution */}
          <div className="absolute left-3 top-3 z-10 px-2 py-1 rounded-md bg-white/70 dark:bg-slate-900/70 text-[10px] text-slate-600 dark:text-slate-400">
            Map data ©{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-900 dark:hover:text-slate-200"
            >
              OpenStreetMap contributors
            </a>{' '}
            · ODbL-1.0
          </div>
        </div>
      </div>
    </div>
  );
}
