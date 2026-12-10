import { IonIcon } from '@ionic/react';
import {
  addOutline,
  checkmarkCircleOutline,
  checkmarkOutline,
  closeOutline,
  globeOutline,
  layersOutline,
  locateOutline,
  locationOutline,
  mapOutline,
  openOutline,
  removeOutline,
  searchOutline,
} from 'ionicons/icons';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { useAlarmStore } from '../context/useAlarmStore';
import {
  formatLocationSubtitle,
  reverseGeocodeUa,
  searchPlacesUa,
  type SearchPlaceResult,
  type SelectedLocation,
} from '../services/geocodingApi';
import './MapPickerPage.css';

type GoogleLayerType = 'm' | 'y' | 'p';

interface TileLayerSpec {
  label: string;
  primaryUrl: string;
  primarySubdomains: string[];
  primaryAttribution: string;
  fallbackUrl: string;
  fallbackSubdomains: string[];
  fallbackAttribution: string;
  maxZoom: number;
}

const LAYER_CONFIG: Record<GoogleLayerType, TileLayerSpec> = {
  m: {
    label: 'Карта',
    primaryUrl: 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=uk',
    primarySubdomains: ['0', '1', '2', '3'],
    primaryAttribution: '© Google Maps',
    fallbackUrl: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
    fallbackSubdomains: ['a', 'b', 'c', 'd'],
    fallbackAttribution: '© OpenStreetMap · CARTO',
    maxZoom: 20,
  },
  y: {
    label: 'Супутник',
    primaryUrl: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=uk',
    primarySubdomains: ['0', '1', '2', '3'],
    primaryAttribution: '© Google Satellite',
    fallbackUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    fallbackSubdomains: ['a'],
    fallbackAttribution: '© Esri World Imagery',
    maxZoom: 19,
  },
  p: {
    label: 'Рельєф',
    primaryUrl: 'https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}&hl=uk',
    primarySubdomains: ['0', '1', '2', '3'],
    primaryAttribution: '© Google Terrain',
    fallbackUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    fallbackSubdomains: ['a'],
    fallbackAttribution: '© OpenStreetMap',
    maxZoom: 19,
  },
};

const TRANSPARENT_TILE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// Спеціальний шар Leaflet із referrerPolicy='no-referrer', щоб Google mt0..3 ніколи не відхиляв тайли через Referer
class FastGoogleTileLayer extends L.TileLayer {
  override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = document.createElement('img');
    tile.alt = '';
    tile.setAttribute('role', 'presentation');
    tile.referrerPolicy = 'no-referrer';
    tile.decoding = 'async';

    let settled = false;
    tile.addEventListener(
      'load',
      () => {
        if (settled) return;
        settled = true;
        done(undefined, tile);
      },
      { once: true },
    );
    tile.addEventListener(
      'error',
      () => {
        if (settled) return;
        settled = true;
        tile.src = TRANSPARENT_TILE;
        done(new Error('Tile failed to load'), tile);
      },
      { once: true },
    );

    tile.src = this.getTileUrl(coords);
    return tile;
  }
}

function createFastTileLayer(url: string, subdomains: string[], maxZoom: number): L.TileLayer {
  return new FastGoogleTileLayer(url, {
    subdomains,
    maxZoom,
    keepBuffer: 8,
    updateWhenIdle: false,
    updateWhenZooming: true,
    updateInterval: 80,
    errorTileUrl: TRANSPARENT_TILE,
  });
}

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'aa-leaflet-pin-wrap',
    html: `<div class="aa-leaflet-pin" aria-hidden="true">
      <div class="aa-leaflet-pin-head"><span class="aa-leaflet-pin-core"></span></div>
      <div class="aa-leaflet-pin-shadow"></div>
    </div>`,
    iconSize: [34, 44],
    iconAnchor: [17, 42],
  });
}

const MapPickerPage: React.FC = () => {
  const { selectedLocation, setSelectedLocation } = useAlarmStore();

  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const geocodeSeqRef = useRef<number>(0);
  const searchSeqRef = useRef<number>(0);
  const initialCoordsRef = useRef<{ lat: number; lon: number }>({
    lat: selectedLocation.lat,
    lon: selectedLocation.lon,
  });

  const [layerType, setLayerType] = useState<GoogleLayerType>('m');
  const [usingFallback, setUsingFallback] = useState(false);
  const [isTilesLoading, setIsTilesLoading] = useState(true);
  const [pin, setPin] = useState({ lat: selectedLocation.lat, lon: selectedLocation.lon });
  const [pickedLoc, setPickedLoc] = useState<SelectedLocation>(selectedLocation);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchPlaceResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    document.title = 'Карта локації — AlarmAlert';
  }, []);

  const applyCoordinates = useCallback(
    async (lat: number, lon: number, flyZoom?: number) => {
      const clampedLat = Math.max(-85, Math.min(85, lat));
      const normalizedLon = ((((lon + 180) % 360) + 360) % 360) - 180;

      setPin({ lat: clampedLat, lon: normalizedLon });
      setGeoNotice(null);

      if (markerRef.current) {
        markerRef.current.setLatLng([clampedLat, normalizedLon]);
      }
      if (mapRef.current && typeof flyZoom === 'number') {
        mapRef.current.flyTo([clampedLat, normalizedLon], flyZoom, {
          animate: true,
          duration: 0.65,
        });
      }

      const seq = ++geocodeSeqRef.current;
      setIsGeocoding(true);
      try {
        const resolved = await reverseGeocodeUa(clampedLat, normalizedLon);
        if (seq !== geocodeSeqRef.current) return;
        setPickedLoc(resolved);
        setSelectedLocation(resolved);
      } finally {
        if (seq === geocodeSeqRef.current) {
          setIsGeocoding(false);
        }
      }
    },
    [setSelectedLocation],
  );

  const applyCoordinatesRef = useRef(applyCoordinates);
  useEffect(() => {
    applyCoordinatesRef.current = applyCoordinates;
  }, [applyCoordinates]);

  // Одноразова ініціалізація Leaflet-карти (ніколи не перестворюється при змінах стану)
  useEffect(() => {
    const host = mapHostRef.current;
    if (!host || mapRef.current) return undefined;

    let map: L.Map;
    try {
      const start = initialCoordsRef.current;
      map = L.map(host, {
        center: [start.lat, start.lon],
        zoom: 12,
        minZoom: 4,
        maxZoom: 20,
        zoomControl: false,
        attributionControl: false,
        zoomSnap: 1,
        zoomDelta: 1,
        wheelPxPerZoomLevel: 100,
        wheelDebounceTime: 50,
        scrollWheelZoom: true,
        doubleClickZoom: true,
        dragging: true,
        inertia: true,
        inertiaDeceleration: 3000,
        inertiaMaxSpeed: 1800,
        zoomAnimation: true,
        fadeAnimation: true,
        markerZoomAnimation: true,
        keyboard: true,
      });

      const marker = L.marker([start.lat, start.lon], {
        draggable: true,
        icon: createPinIcon(),
        autoPan: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        void applyCoordinatesRef.current(pos.lat, pos.lng);
      });

      // Одиночний клік ставить пін, подвійний клік плавно наближає (як у Google Картах)
      map.on('click', (ev: L.LeafletMouseEvent) => {
        if (clickTimerRef.current !== null) {
          window.clearTimeout(clickTimerRef.current);
        }
        clickTimerRef.current = window.setTimeout(() => {
          clickTimerRef.current = null;
          void applyCoordinatesRef.current(ev.latlng.lat, ev.latlng.lng);
        }, 180);
      });

      map.on('dblclick', () => {
        if (clickTimerRef.current !== null) {
          window.clearTimeout(clickTimerRef.current);
          clickTimerRef.current = null;
        }
      });

      mapRef.current = map;
      markerRef.current = marker;

      const invalidate = () => {
        map.invalidateSize({ animate: false, pan: false });
      };

      const rafId = window.requestAnimationFrame(invalidate);
      const t1 = window.setTimeout(invalidate, 250);
      const t2 = window.setTimeout(invalidate, 800);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(invalidate);
        ro.observe(host);
      }
      window.addEventListener('resize', invalidate);

      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        if (ro) ro.disconnect();
        window.removeEventListener('resize', invalidate);
        if (clickTimerRef.current !== null) {
          window.clearTimeout(clickTimerRef.current);
          clickTimerRef.current = null;
        }
        map.remove();
        mapRef.current = null;
        tileLayerRef.current = null;
        markerRef.current = null;
      };
    } catch {
      return undefined;
    }
  }, []);

  // Єдиний менеджер шару тайлів: плавна зміна без миготіння + автоперемикання на швидкий резервний CDN при збої Google
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;

    const spec = LAYER_CONFIG[layerType];
    let cancelled = false;
    let loadedTilesCount = 0;
    let errorTilesCount = 0;
    let fallbackActive = false;

    const previousLayer = tileLayerRef.current;
    const primaryLayer = createFastTileLayer(spec.primaryUrl, spec.primarySubdomains, spec.maxZoom);
    let activeLayer: L.TileLayer = primaryLayer;

    const removePrevious = () => {
      if (previousLayer && map.hasLayer(previousLayer)) {
        previousLayer.remove();
      }
    };

    const activateFallback = () => {
      if (cancelled || fallbackActive) return;
      fallbackActive = true;
      setUsingFallback(true);
      const fbLayer = createFastTileLayer(spec.fallbackUrl, spec.fallbackSubdomains, spec.maxZoom);
      fbLayer.on('loading', () => {
        if (!cancelled) setIsTilesLoading(true);
      });
      fbLayer.on('load', () => {
        if (!cancelled) {
          setIsTilesLoading(false);
          removePrevious();
        }
      });
      fbLayer.addTo(map);
      if (map.hasLayer(primaryLayer)) {
        primaryLayer.remove();
      }
      activeLayer = fbLayer;
      tileLayerRef.current = fbLayer;
    };

    const cleanupTimer = window.setTimeout(removePrevious, 1400);
    const stallTimer = window.setTimeout(() => {
      if (!cancelled && loadedTilesCount === 0) {
        activateFallback();
      }
    }, 3500);

    primaryLayer.on('loading', () => {
      if (!cancelled) setIsTilesLoading(true);
    });
    primaryLayer.on('tileload', () => {
      loadedTilesCount += 1;
      if (!cancelled && loadedTilesCount === 1) {
        setUsingFallback(false);
      }
    });
    primaryLayer.on('load', () => {
      if (!cancelled) {
        setIsTilesLoading(false);
        removePrevious();
      }
    });
    primaryLayer.on('tileerror', () => {
      errorTilesCount += 1;
      if (loadedTilesCount === 0 && errorTilesCount >= 4) {
        activateFallback();
      }
    });

    primaryLayer.addTo(map);
    tileLayerRef.current = primaryLayer;

    return () => {
      cancelled = true;
      window.clearTimeout(cleanupTimer);
      window.clearTimeout(stallTimer);
      // Якщо компонент розмонтовується, прибираємо поточний шар; при зміні layerType його плавно замінить новий ефект
      if (!mapRef.current && map.hasLayer(activeLayer)) {
        activeLayer.remove();
      }
    };
  }, [layerType]);

  // Живий автопошук із затримкою 350 мс під час введення
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return undefined;
    }

    const seq = ++searchSeqRef.current;
    const timer = window.setTimeout(() => {
      setIsSearching(true);
      void searchPlacesUa(trimmed)
        .then((found) => {
          if (seq === searchSeqRef.current) {
            setResults(found);
          }
        })
        .finally(() => {
          if (seq === searchSeqRef.current) {
            setIsSearching(false);
          }
        });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [query]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    const seq = ++searchSeqRef.current;
    setIsSearching(true);
    try {
      const found = await searchPlacesUa(trimmed);
      if (seq !== searchSeqRef.current) return;
      if (found.length > 0) {
        setResults([]);
        setQuery(found[0].displayName);
        await applyCoordinates(found[0].lat, found[0].lon, 13);
      } else {
        setResults([]);
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setIsSearching(false);
      }
    }
  };

  const handleSelectSearchResult = async (item: SearchPlaceResult) => {
    searchSeqRef.current += 1;
    setResults([]);
    setQuery(item.displayName);
    await applyCoordinates(item.lat, item.lon, 13);
  };

  const handleZoomIn = () => {
    mapRef.current?.zoomIn(1, { animate: true });
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut(1, { animate: true });
  };

  const handleCenterOnPin = () => {
    mapRef.current?.flyTo([pin.lat, pin.lon], Math.max(mapRef.current.getZoom(), 13), {
      animate: true,
      duration: 0.55,
    });
  };

  const handleMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoNotice('Геолокація не підтримується вашим браузером');
      return;
    }
    setGeoNotice('Визначаємо ваше розташування...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoNotice(null);
        void applyCoordinates(pos.coords.latitude, pos.coords.longitude, 14);
      },
      () => {
        setGeoNotice('Доступ до геолокації заборонено — клікніть по карті вручну');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleConfirmAndClose = () => {
    setSelectedLocation(pickedLoc);
    window.close();
    setTimeout(() => {
      if (!window.closed) {
        window.location.href = '/settings';
      }
    }, 150);
  };

  const attributionText = usingFallback
    ? LAYER_CONFIG[layerType].fallbackAttribution
    : LAYER_CONFIG[layerType].primaryAttribution;

  return (
    <div className="aa-gmap-page" data-testid="map-picker-page">
      {isTilesLoading && <div aria-hidden="true" className="aa-gmap-loading-bar" />}

      <div
        aria-label="Інтерактивна карта вибору локації"
        className="aa-gmap-canvas"
        data-testid="map-picker-canvas"
        ref={mapHostRef}
      />

      {/* Top Search & Layer Controls */}
      <div className="aa-gmap-topbar">
        <div className="aa-gmap-search-wrap">
          <form className="aa-gmap-search-form" onSubmit={(e) => void handleSearchSubmit(e)}>
            <IonIcon aria-hidden="true" className="aa-gmap-search-lead-icon" icon={searchOutline} />
            <input
              className="aa-gmap-search-input"
              data-testid="map-search-input"
              onChange={(e) => {
                const nextVal = e.target.value;
                setQuery(nextVal);
                if (nextVal.trim().length < 2) {
                  searchSeqRef.current += 1;
                  setResults([]);
                  setIsSearching(false);
                }
              }}
              placeholder="Пошук міста, вулиці або клік по карті..."
              type="text"
              value={query}
            />
            {query && (
              <button
                aria-label="Очистити пошук"
                className="aa-gmap-clear-btn"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                }}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={closeOutline} />
              </button>
            )}
            <button className="aa-gmap-search-btn" disabled={isSearching} type="submit">
              {isSearching ? '...' : 'Знайти'}
            </button>
          </form>

          {results.length > 0 && (
            <div className="aa-gmap-results">
              {results.map((item, idx) => (
                <button
                  className="aa-gmap-result-item"
                  key={`${item.lat}-${item.lon}-${idx}`}
                  onClick={() => void handleSelectSearchResult(item)}
                  type="button"
                >
                  <IonIcon aria-hidden="true" className="aa-gmap-result-icon" icon={locationOutline} />
                  <span className="aa-gmap-result-text">{item.displayName}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="aa-gmap-layer-controls">
          <button
            className={`aa-gmap-pill-btn ${layerType === 'm' ? 'aa-gmap-pill-btn--active' : ''}`}
            onClick={() => setLayerType('m')}
            type="button"
          >
            <IonIcon aria-hidden="true" className="aa-gmap-btn-icon" icon={mapOutline} />
            <span>Карта</span>
          </button>
          <button
            className={`aa-gmap-pill-btn ${layerType === 'y' ? 'aa-gmap-pill-btn--active' : ''}`}
            onClick={() => setLayerType('y')}
            type="button"
          >
            <IonIcon aria-hidden="true" className="aa-gmap-btn-icon" icon={globeOutline} />
            <span>Супутник</span>
          </button>
          <button
            className={`aa-gmap-pill-btn ${layerType === 'p' ? 'aa-gmap-pill-btn--active' : ''}`}
            onClick={() => setLayerType('p')}
            type="button"
          >
            <IonIcon aria-hidden="true" className="aa-gmap-btn-icon" icon={layersOutline} />
            <span>Рельєф</span>
          </button>
          <button className="aa-gmap-pill-btn" onClick={handleMyLocation} type="button">
            <IonIcon aria-hidden="true" className="aa-gmap-btn-icon" icon={locateOutline} />
            <span>Моя точка</span>
          </button>
          <a
            className="aa-gmap-pill-btn"
            href={`https://www.google.com/maps/@${pin.lat},${pin.lon},14z`}
            rel="noreferrer"
            target="_blank"
          >
            <span>Google Maps</span>
            <IonIcon aria-hidden="true" className="aa-gmap-btn-icon" icon={openOutline} />
          </a>
        </div>
      </div>

      {/* Right-side Zoom & Locate Controls (Google Maps layout) */}
      <div className="aa-gmap-zoom-stack">
        <button
          aria-label="Моє розташування"
          className="aa-gmap-locate-fab"
          onClick={handleMyLocation}
          title="Перейти до мого розташування"
          type="button"
        >
          <IonIcon aria-hidden="true" icon={locateOutline} />
        </button>

        <div className="aa-gmap-zoom-box">
          <button aria-label="Наблизити" className="aa-gmap-zoom-btn" onClick={handleZoomIn} type="button">
            <IonIcon aria-hidden="true" icon={addOutline} />
          </button>
          <button aria-label="Віддалити" className="aa-gmap-zoom-btn" onClick={handleZoomOut} type="button">
            <IonIcon aria-hidden="true" icon={removeOutline} />
          </button>
        </div>
      </div>

      {/* Subtle Attribution */}
      <div className="aa-gmap-attrib">{attributionText} · Leaflet</div>

      {/* Bottom Selected Point Card */}
      <div className="aa-gmap-bottom-card" data-testid="map-selected-card">
        <button
          className="aa-gmap-info aa-gmap-info-btn"
          onClick={handleCenterOnPin}
          title="Повернути карту до вибраної точки"
          type="button"
        >
          <span className="aa-gmap-status-tag">
            <IonIcon aria-hidden="true" className="aa-gmap-status-icon" icon={checkmarkCircleOutline} />
            <span>
              {geoNotice ??
                (isGeocoding
                  ? 'Визначення області та району...'
                  : 'Передано в AlarmAlert · перетягніть пін або клікніть')}
            </span>
          </span>
          <p className="aa-gmap-address-main" data-testid="map-selected-subtitle">
            {formatLocationSubtitle(pickedLoc)}
          </p>
          <p className="aa-gmap-address-sub">
            {pickedLoc.oblast} · {pickedLoc.raion} ({pin.lat.toFixed(4)}, {pin.lon.toFixed(4)})
          </p>
        </button>

        <button
          className="aa-gmap-confirm-btn"
          data-testid="map-confirm-btn"
          onClick={handleConfirmAndClose}
          type="button"
        >
          <IonIcon aria-hidden="true" className="aa-gmap-confirm-icon" icon={checkmarkOutline} />
          <span>Вибрати точку</span>
        </button>
      </div>
    </div>
  );
};

export default MapPickerPage;
