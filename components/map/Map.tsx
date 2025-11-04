'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import maplibregl, { Map as MLMap } from 'maplibre-gl';
import styles from './Map.module.css';

type MapProps = {
  featureCollection?: any; // GeoJSON FeatureCollection
  initialCenter?: [number, number];
  initialZoom?: number;
  styleUrl?: string;
  className?: string;
};

function extendBoundsWithGeometry(bounds: maplibregl.LngLatBounds, geometry: any): boolean {
  if (!geometry) return false;
  const { type, coordinates, geometries } = geometry;

  let extended = false;

  const extendCoordsRecursively = (coords: any): void => {
    if (!Array.isArray(coords)) return;
    const [lng, lat] = coords as [number, number];
    if (typeof lng === 'number' && typeof lat === 'number') {
      if (Number.isFinite(lng) && Number.isFinite(lat)) {
        bounds.extend([lng, lat]);
        extended = true;
      }
      return;
    }
    for (const child of coords) {
      extendCoordsRecursively(child);
    }
  };

  switch (type) {
    case 'Point':
      extendCoordsRecursively(coordinates);
      break;
    case 'MultiPoint':
    case 'LineString':
      extendCoordsRecursively(coordinates);
      break;
    case 'MultiLineString':
    case 'Polygon':
    case 'MultiPolygon':
      extendCoordsRecursively(coordinates);
      break;
    case 'GeometryCollection':
      if (Array.isArray(geometries)) {
        for (const geom of geometries) {
          extended = extendBoundsWithGeometry(bounds, geom) || extended;
        }
      }
      break;
    default:
      break;
  }

  return extended;
}

function computeFeatureCollectionBounds(featureCollection: any) {
  if (!featureCollection || featureCollection.type !== 'FeatureCollection') return null;
  const features = Array.isArray(featureCollection.features) ? featureCollection.features : [];
  if (!features.length) return null;

  const bounds = new maplibregl.LngLatBounds();
  let hasValidCoordinate = false;

  const extendWithCoordinate = (lng: number, lat: number) => {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    bounds.extend([lng, lat]);
    hasValidCoordinate = true;
  };

  for (const feature of features) {
    const bbox = feature?.properties?.bbox;
    if (Array.isArray(bbox) && bbox.length === 4) {
      extendWithCoordinate(bbox[0], bbox[1]);
      extendWithCoordinate(bbox[2], bbox[3]);
    }

    const center = feature?.properties?.center;
    if (Array.isArray(center) && center.length === 2) {
      extendWithCoordinate(center[0], center[1]);
    }

    if (extendBoundsWithGeometry(bounds, feature?.geometry)) {
      hasValidCoordinate = true;
    }
  }

  if (!hasValidCoordinate) {
    return null;
  }
  return bounds;
}

function focusOnFeatureCollection(map: MLMap, featureCollection: any) {
  const bounds = computeFeatureCollectionBounds(featureCollection);
  if (!bounds) return;

  const northEast = bounds.getNorthEast();
  const southWest = bounds.getSouthWest();
  if (
    northEast.lng === southWest.lng &&
    northEast.lat === southWest.lat
  ) {
    map.easeTo({
      center: [northEast.lng, northEast.lat],
      zoom: Math.max(map.getZoom(), 10),
      duration: 1000,
      essential: true,
    });
    return;
  }

  map.fitBounds(bounds, {
    padding: 48,
    maxZoom: 13,
    duration: 1000,
    essential: true,
  });
}

export default function Map({
  featureCollection,
  initialCenter = [77.5946, 12.9716],
  initialZoom = 4,
  styleUrl = 'https://demotiles.maplibre.org/style.json',
  className,
}: MapProps) {
  const mapRef = useRef<MLMap | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapLoadedRef = useRef<boolean>(false);
  const lastFcKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: initialCenter,
      zoom: initialZoom,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('load', () => {
      mapLoadedRef.current = true;
      if (!map.getSource('places')) {
        map.addSource('places', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }

      if (!map.getLayer('places-fill')) {
        map.addLayer({
          id: 'places-fill',
          type: 'fill',
          source: 'places',
          filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
          paint: {
            'fill-color': '#3b82f6',
            'fill-opacity': 0.45,
            'fill-outline-color': '#1d4ed8',
          },
        });
      }

      if (!map.getLayer('places-outline')) {
        map.addLayer({
          id: 'places-outline',
          type: 'line',
          source: 'places',
          filter: [
            'match',
            ['geometry-type'],
            ['Polygon', 'MultiPolygon', 'LineString', 'MultiLineString'],
            true,
            false,
          ],
          paint: { 'line-color': '#1d4ed8', 'line-width': 2 },
        });
      }

      if (!map.getLayer('places-points')) {
        map.addLayer({
          id: 'places-points',
          type: 'circle',
          source: 'places',
          filter: ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false],
          paint: {
            'circle-radius': 6,
            'circle-color': '#10b981',
            'circle-stroke-color': '#065f46',
            'circle-stroke-width': 2,
          },
        });
      }

      if (featureCollection) {
        const src = map.getSource('places') as maplibregl.GeoJSONSource;
        src.setData(featureCollection);
        focusOnFeatureCollection(map, featureCollection);
      }
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
  }, [initialCenter, initialZoom, styleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current || !featureCollection) return;
    const src = map.getSource('places') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    try {
      const newKey = JSON.stringify(featureCollection);
      if (lastFcKeyRef.current === newKey) return;
      src.setData(featureCollection);
      lastFcKeyRef.current = newKey;
      focusOnFeatureCollection(map, featureCollection);
    } catch {
      // ignore serialization issues; proceed with direct update
      src.setData(featureCollection as any);
      focusOnFeatureCollection(map, featureCollection);
    }
  }, [featureCollection]);

  const containerClassName = className
    ? `${styles.mapContainer} ${className}`
    : styles.mapContainer;

  return <div ref={containerRef} className={containerClassName} />;
}


