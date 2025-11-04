'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';

import ChatPane from '@/components/chat/ChatPane';
import styles from './page.module.css';

const MapComponent = dynamic(() => import('@/components/map/Map'), { ssr: false });

function mergeFeatureCollections(collections: any[]) {
  const featureMap = new Map<string, any>();

  const addFeature = (feature: any) => {
    if (!feature || feature.type !== 'Feature') return;
    const keyCandidate = feature?.properties?.display_name ?? feature?.id;
    const geometryKey = feature?.geometry ? JSON.stringify(feature.geometry) : undefined;
    const key = typeof keyCandidate === 'string' && keyCandidate.length > 0 ? keyCandidate : geometryKey ?? Math.random().toString(36);
    if (!featureMap.has(key)) {
      featureMap.set(key, feature);
    }
  };

  for (const collection of collections) {
    if (!collection || collection.type !== 'FeatureCollection') continue;
    const features = Array.isArray(collection.features) ? collection.features : [];
    features.forEach(addFeature);
  }

  return {
    type: 'FeatureCollection',
    features: Array.from(featureMap.values()),
  };
}

export default function HomePage() {
  const [featureCollection, setFeatureCollection] = useState<any>();

  const handleFeatureCollection = useCallback((payload: Array<{ featureCollection: any }> | undefined) => {
    if (!payload || payload.length === 0) {
      setFeatureCollection(undefined);
      return;
    }

    const collections = payload
      .map((entry) => entry?.featureCollection)
      .filter((fc) => fc && fc.type === 'FeatureCollection');

    if (!collections.length) {
      setFeatureCollection(undefined);
      return;
    }

    setFeatureCollection(mergeFeatureCollections(collections));
  }, []);

  return (
    <div className={styles.integratedLayout}>
      <div className={styles.mapColumn}>
        <MapComponent className={styles.mapInstance} featureCollection={featureCollection} />
      </div>
      <ChatPane className={styles.chatPane} onFeatureCollection={handleFeatureCollection} />
    </div>
  );
}
