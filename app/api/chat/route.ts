import { streamText, tool, convertToModelMessages, stepCountIs } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { z } from 'zod';

type GeoJSONGeometry = {
  type: string;
  coordinates?: any;
  geometries?: GeoJSONGeometry[];
};

type GeoJSONFeature = {
  type: 'Feature';
  properties?: Record<string, unknown>;
  geometry?: GeoJSONGeometry | null;
};

type FeatureCollection = {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
};

function simplifyRing(ring: any[], maxPoints: number): any[] {
  if (!Array.isArray(ring)) return [];
  if (ring.length <= maxPoints) {
    return ring;
  }

  const step = Math.ceil(ring.length / maxPoints);
  const simplified: any[] = [];
  for (let i = 0; i < ring.length; i += step) {
    simplified.push(ring[i]);
  }

  const last = simplified[simplified.length - 1];
  const first = simplified[0];
  if (!last || !first) {
    return ring.slice(0, Math.min(maxPoints, ring.length));
  }

  if (last[0] !== first[0] || last[1] !== first[1]) {
    simplified.push(first);
  }

  return simplified;
}

function simplifyCoordinates(coordinates: any, maxPoints: number): any {
  if (!Array.isArray(coordinates)) {
    return coordinates;
  }

  if (typeof coordinates[0] === 'number') {
    return coordinates;
  }

  if (Array.isArray(coordinates[0]) && typeof coordinates[0][0] === 'number') {
    return simplifyRing(coordinates, maxPoints);
  }

  return coordinates.map((coord) => simplifyCoordinates(coord, maxPoints));
}

function simplifyGeometry(geometry: GeoJSONGeometry | null | undefined, maxPoints = 150): GeoJSONGeometry | null {
  if (!geometry) return geometry ?? null;
  const { type } = geometry;

  if (type === 'Point' || type === 'MultiPoint') {
    return geometry;
  }

  if (type === 'LineString') {
    return {
      ...geometry,
      coordinates: simplifyCoordinates(geometry.coordinates, maxPoints),
    };
  }

  if (type === 'MultiLineString' || type === 'Polygon') {
    return {
      ...geometry,
      coordinates: simplifyCoordinates(geometry.coordinates, maxPoints),
    };
  }

  if (type === 'MultiPolygon') {
    return {
      ...geometry,
      coordinates: simplifyCoordinates(geometry.coordinates, maxPoints),
    };
  }

  if (type === 'GeometryCollection') {
    return {
      ...geometry,
      geometries: Array.isArray(geometry.geometries)
        ? (geometry.geometries
            .map((geom) => simplifyGeometry(geom, maxPoints))
            .filter((geom): geom is GeoJSONGeometry => !!geom))
        : geometry.geometries,
    };
  }

  return geometry;
}

function simplifyFeatureCollection(collection: FeatureCollection | undefined | null): FeatureCollection | null {
  if (!collection || collection.type !== 'FeatureCollection') {
    return null;
  }

  const features = Array.isArray(collection.features) ? collection.features : [];

  return {
    type: 'FeatureCollection',
    features: features.map((feature) => {
      if (!feature || feature.type !== 'Feature') {
        return feature as GeoJSONFeature;
      }
      return {
        ...feature,
        geometry: simplifyGeometry(feature.geometry, 200),
      };
    }),
  };
}

function sanitizeMessages(messages: any[]): any[] {
  return messages.map((message) => {
    if (!message || !Array.isArray(message.parts)) return message;
    const parts = message.parts.map((part: any) => {
      if (!part || typeof part !== 'object') return part;
      const isToolResult = typeof part.type === 'string' && part.type.startsWith('tool-');
      if (!isToolResult) return part;
      if (!part.output?.featureCollection) return part;

      return {
        ...part,
        output: {
          ...part.output,
          featureCollection: simplifyFeatureCollection(part.output.featureCollection) ?? part.output.featureCollection,
        },
      };
    });
    return { ...message, parts };
  });
}

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(req: Request) {
  const body = await req.json();
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const sanitizedMessages = sanitizeMessages(messages);

  const tools = {
    searchPlaces: tool({
        description: 'Search places using Nominatim and return a GeoJSON FeatureCollection of polygons when available.',
        inputSchema: z.object({
          query: z.string().min(1, 'Query required'),
          limit: z.number().int().min(1).max(10).default(5),
        }),
        execute: async ({ query, limit }: { query: string; limit: number }) => {
          const url = new URL('https://nominatim.openstreetmap.org/search');
          url.searchParams.set('format', 'jsonv2');
          url.searchParams.set('polygon_geojson', '1');
          url.searchParams.set('q', query);
          url.searchParams.set('limit', String(limit));

          const res = await fetch(url.toString(), {
            headers: {
              'User-Agent': 'nika-map-bot/1.0 (contact@example.com)',
              'Accept': 'application/json',
            },
          });
          const data = (await res.json()) as any[];

          const maybeFilterByCountry = (features: any[]): any[] => {
            const countryCodes = new Set<string>();
            const result: any[] = [];

            for (const feature of features) {
              if (!feature || feature.type !== 'Feature') continue;
              const iso = feature?.properties?.address?.country_code;
              if (typeof iso === 'string' && iso.length > 0) {
                if (!countryCodes.has(iso)) {
                  countryCodes.add(iso);
                }
              }
              result.push(feature);
            }

            if (countryCodes.size > 1) {
              return result.filter((feature) => feature?.properties?.type !== 'country');
            }

            return result;
          };

          const features = maybeFilterByCountry((data || []).flatMap((d: any) => {
            if (!d) return [] as any[];
            const hasGeojson = !!d.geojson;
            const lon = typeof d.lon === 'string' ? Number.parseFloat(d.lon) : d.lon;
            const lat = typeof d.lat === 'string' ? Number.parseFloat(d.lat) : d.lat;
            const geometry = hasGeojson
              ? d.geojson
              : (typeof lon === 'number' && typeof lat === 'number'
                  ? { type: 'Point', coordinates: [lon, lat] }
                  : undefined);
            if (!geometry) return [] as any[];

            let bbox: [number, number, number, number] | undefined = undefined;
            if (Array.isArray(d.boundingbox) && d.boundingbox.length === 4) {
              const south = Number.parseFloat(d.boundingbox[0]);
              const north = Number.parseFloat(d.boundingbox[1]);
              const west = Number.parseFloat(d.boundingbox[2]);
              const east = Number.parseFloat(d.boundingbox[3]);
              if ([south, north, west, east].every((v) => Number.isFinite(v))) {
                bbox = [west, south, east, north];
              }
            }

            const feature: GeoJSONFeature = {
              type: 'Feature',
              properties: {
                display_name: d.display_name,
                category: d.category,
                type: d.type,
                class: d.class,
                center: (typeof lon === 'number' && typeof lat === 'number') ? [lon, lat] : undefined,
                bbox,
              },
              geometry,
            };

            const simplifiedFeature: GeoJSONFeature = {
              ...feature,
              geometry: simplifyGeometry(feature.geometry, 200),
            };

            return [simplifiedFeature];
          }));

          return { featureCollection: { type: 'FeatureCollection', features } };
        },
      }),
  } as const;

  try {
    const result = await streamText({
      model: openai('gpt-5-mini'),
      messages: convertToModelMessages(sanitizedMessages, { tools }),
      system:
        'You are a helpful location assistant for Nika employees. When the user asks for places, call the searchPlaces tool with a concise query and suitable limit. After receiving tool results, ALWAYS write a brief, 1-2 sentence summary for the user, mentioning that the map has been updated as needed. NEVER paste raw GeoJSON or large coordinate dumps into your reply unless the user explicitly asks for the raw data. Offer to share files or links instead of dumping JSON. Do not invent coordinates.',
      tools,
      stopWhen: stepCountIs(2),
    });
    // Return a UI message stream so clients (and curl) can see tool-call/tool-result events as JSON chunks
    return result.toUIMessageStreamResponse();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}


