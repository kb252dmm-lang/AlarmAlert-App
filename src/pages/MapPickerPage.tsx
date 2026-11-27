import React, { useEffect, useMemo, useRef, useState } from 'react';

import { useAlarmStore } from '../context/useAlarmStore';
import {
  formatLocationSubtitle,
  reverseGeocodeUa,
  searchPlacesUa,
  type SearchPlaceResult,
  type SelectedLocation,
} from '../services/geocodingApi';
import './MapPickerPage.css';

const MIN_ZOOM = 5;
const MAX_ZOOM = 18;

function lonToWorldX(lon: number, zoom: number): number {
  const worldSize = 256 * Math.pow(2, zoom);
  return ((lon + 180) / 360) * worldSize;
}

function latToWorldY(lat: number, zoom: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const sinLat = Math.sin((clamped * Math.PI) / 180);
  const worldSize = 256 * Math.pow(2, zoom);
  return (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
}

function worldXToLon(wx: number, zoom: number): number {
  const worldSize = 256 * Math.pow(2, zoom);
  const wrapped = ((wx % worldSize) + worldSize) % worldSize;
  return (wrapped / worldSize) * 360 - 180;
}

function worldYToLat(wy: number, zoom: number): number {
  const worldSize = 256 * Math.pow(2, zoom);
  const clampedWy = Math.max(0, Math.min(worldSize, wy));
  const n = Math.PI - (2 * Math.PI * clampedWy) / worldSize;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

const MapPickerPage: React.FC = () => {
  const { selectedLocation, setSelectedLocation } = useAlarmStore();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 1200, height: 800 });
  const [zoom, setZoom] = useState(11);
  const [layerType, setLayerType] = useState<'m' | 'y'>('m');
  const [center, setCenter] = useState({ lat: selectedLocation.lat, lon: selectedLocation.lon });
  const [pin, setPin] = useState({ lat: selectedLocation.lat, lon: selectedLocation.lon });
  const [pickedLoc, setPickedLoc] = useState<SelectedLocation>(selectedLocation);
  const [isGeocoding, setIsGeocoding] = useState(false);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchPlaceResult[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startCenterWx: number;
    startCenterWy: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startCenterWx: 0,
    startCenterWy: 0,
    moved: false,
  });

  useEffect(() => {
    document.title = 'Google Карти — Вибір точки локації';
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const applyCoordinates = async (lat: number, lon: number, recenter = false) => {
    setPin({ lat, lon });
    if (recenter) {
      setCenter({ lat, lon });
    }
    setIsGeocoding(true);
    try {
      const resolved = await reverseGeocodeUa(lat, lon);
      setPickedLoc(resolved);
      setSelectedLocation(resolved);
    } finally {
      setIsGeocoding(false);
    }
  };

  const centerWx = lonToWorldX(center.lon, zoom);
  const centerWy = latToWorldY(center.lat, zoom);
  const topLeftWx = centerWx - viewport.width / 2;
  const topLeftWy = centerWy - viewport.height / 2;

  const tiles = useMemo(() => {
    const maxTile = Math.pow(2, zoom);
    const startX = Math.floor(topLeftWx / 256);
    const endX = Math.floor((topLeftWx + viewport.width) / 256);
    const startY = Math.floor(topLeftWy / 256);
    const endY = Math.floor((topLeftWy + viewport.height) / 256);

    const list: { key: string; url: string; left: number; top: number }[] = [];
    for (let tx = startX; tx <= endX; tx += 1) {
      for (let ty = startY; ty <= endY; ty += 1) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrappedTx = ((tx % maxTile) + maxTile) % maxTile;
        const hostIdx = Math.abs(tx + ty) % 4;
        list.push({
          key: `${zoom}-${tx}-${ty}-${layerType}`,
          url: `https://mt${hostIdx}.google.com/vt/lyrs=${layerType}&x=${wrappedTx}&y=${ty}&z=${zoom}&hl=uk`,
          left: Math.round(tx * 256 - topLeftWx),
          top: Math.round(ty * 256 - topLeftWy),
        });
      }
    }
    return list;
  }, [layerType, topLeftWx, topLeftWy, viewport.height, viewport.width, zoom]);

  const pinLeft = lonToWorldX(pin.lon, zoom) - topLeftWx;
  const pinTop = latToWorldY(pin.lat, zoom) - topLeftWy;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startCenterWx: centerWx,
      startCenterWy: centerWy,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (Math.hypot(dx, dy) > 5) {
      st.moved = true;
      setIsDragging(true);
      const nextWx = st.startCenterWx - dx;
      const nextWy = st.startCenterWy - dy;
      setCenter({
        lat: worldYToLat(nextWy, zoom),
        lon: worldXToLon(nextWx, zoom),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    st.active = false;
    setIsDragging(false);

    if (!st.moved && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;
      const clickedLat = worldYToLat(topLeftWy + offsetY, zoom);
      const clickedLon = worldXToLon(topLeftWx + offsetX, zoom);
      void applyCoordinates(clickedLat, clickedLon, false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1 : -1;
    setZoom((prev) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev + delta)));
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = await searchPlacesUa(query);
    setResults(found);
    if (found.length === 1) {
      setResults([]);
      setZoom(12);
      await applyCoordinates(found[0].lat, found[0].lon, true);
    }
  };

  const handleSelectSearchResult = async (item: SearchPlaceResult) => {
    setResults([]);
    setQuery(item.displayName);
    setZoom(12);
    await applyCoordinates(item.lat, item.lon, true);
  };

  const handleMyLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setZoom(13);
      void applyCoordinates(pos.coords.latitude, pos.coords.longitude, true);
    });
  };

  const handleConfirmAndClose = () => {
    setSelectedLocation(pickedLoc);
    window.close();
    // Якщо вкладка була відкрита напряму, повертаємо у Налаштування
    setTimeout(() => {
      if (!window.closed) {
        window.location.href = '/settings';
      }
    }, 150);
  };

  return (
    <div className="aa-gmap-page" data-testid="map-picker-page">
      <div
        aria-label="Інтерактивна карта Google"
        className={`aa-gmap-canvas ${isDragging ? 'aa-gmap-canvas--dragging' : ''}`}
        data-testid="map-picker-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        ref={containerRef}
      >
        {tiles.map((tile) => (
          <img
            alt=""
            className="aa-gmap-tile"
            draggable={false}
            key={tile.key}
            src={tile.url}
            style={{ left: `${tile.left}px`, top: `${tile.top}px` }}
          />
        ))}

        {/* Red Google Maps Pin */}
        <div className="aa-gmap-pin" style={{ left: `${pinLeft}px`, top: `${pinTop}px` }}>
          <svg fill="none" height="42" viewBox="0 0 32 42" width="32" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M16 0C7.163 0 0 7.163 0 16C0 27.2 16 42 16 42C16 42 32 27.2 32 16C32 7.163 24.837 0 16 0Z"
              fill="#EA4335"
            />
            <circle cx="16" cy="15.5" fill="#B31412" r="6" />
          </svg>
        </div>
      </div>

      {/* Top Search & Layer Controls */}
      <div className="aa-gmap-topbar">
        <div className="aa-gmap-search-wrap">
          <form className="aa-gmap-search-form" onSubmit={(e) => void handleSearchSubmit(e)}>
            <span className="aa-gmap-brand">Google Карти</span>
            <input
              className="aa-gmap-search-input"
              data-testid="map-search-input"
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Клікніть по карті або введіть місто / район..."
              type="text"
              value={query}
            />
            <button className="aa-gmap-search-btn" type="submit">
              Знайти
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
                  📍 {item.displayName}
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
            Карта
          </button>
          <button
            className={`aa-gmap-pill-btn ${layerType === 'y' ? 'aa-gmap-pill-btn--active' : ''}`}
            onClick={() => setLayerType('y')}
            type="button"
          >
            Супутник
          </button>
          <button className="aa-gmap-pill-btn" onClick={handleMyLocation} type="button">
            📍 Моя точка
          </button>
          <a
            className="aa-gmap-pill-btn"
            href={`https://www.google.com/maps/@${pin.lat},${pin.lon},13z`}
            rel="noreferrer"
            target="_blank"
          >
            google.com/maps ↗
          </a>
        </div>
      </div>

      {/* Zoom Controls */}
      <div className="aa-gmap-zoom-box">
        <button
          aria-label="Наблизити"
          className="aa-gmap-zoom-btn"
          onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}
          type="button"
        >
          +
        </button>
        <button
          aria-label="Віддалити"
          className="aa-gmap-zoom-btn"
          onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}
          type="button"
        >
          −
        </button>
      </div>

      {/* Bottom Selected Point Card */}
      <div className="aa-gmap-bottom-card" data-testid="map-selected-card">
        <div className="aa-gmap-info">
          <span className="aa-gmap-status-tag">
            {isGeocoding ? 'Визначення області та району...' : '✓ Передано в AlarmAlert (Область · Район)'}
          </span>
          <p className="aa-gmap-address-main" data-testid="map-selected-subtitle">
            {formatLocationSubtitle(pickedLoc)}
          </p>
          <p className="aa-gmap-address-sub">
            {pickedLoc.oblast} · {pickedLoc.raion} ({pin.lat.toFixed(4)}, {pin.lon.toFixed(4)})
          </p>
        </div>

        <button
          className="aa-gmap-confirm-btn"
          data-testid="map-confirm-btn"
          onClick={handleConfirmAndClose}
          type="button"
        >
          Вибрати точку ✓
        </button>
      </div>
    </div>
  );
};

export default MapPickerPage;
