export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get('q');
  const limitParam = url.searchParams.get('limit');
  const bounded = url.searchParams.get('bounded');
  const viewbox = url.searchParams.get('viewbox');

  if (!q || q.trim().length === 0) {
    return new Response(JSON.stringify({ error: 'Missing required query parameter `q`' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  const limitRaw = Number.parseInt(limitParam || '5', 10);
  const limit = Number.isNaN(limitRaw) ? 5 : Math.min(Math.max(limitRaw, 1), 10);

  const nominatim = new URL('https://nominatim.openstreetmap.org/search');
  nominatim.searchParams.set('format', 'jsonv2');
  nominatim.searchParams.set('polygon_geojson', '1');
  // Normalize key:value -> key=value to support tag-style searches, e.g. leisure:park -> leisure=park
  const normalizedQ = /\w+:\w+/.test(q) && !/\w+=\w+/.test(q)
    ? q.replace(/(\w+):(\w+)/g, '$1=$2')
    : q;
  nominatim.searchParams.set('q', normalizedQ);
  nominatim.searchParams.set('limit', String(limit));
  if (bounded) nominatim.searchParams.set('bounded', bounded);
  if (viewbox) nominatim.searchParams.set('viewbox', viewbox);

  const res = await fetch(nominatim.toString(), {
    headers: {
      'User-Agent': 'nika-map-bot/1.0 (contact@example.com)',
      'Accept': 'application/json',
    },
    // Nominatim requires respectful usage; no caching here to keep it simple
  });

  if (!res.ok) {
    return new Response(JSON.stringify({ error: 'Nominatim request failed', status: res.status }), {
      status: 502,
      headers: { 'content-type': 'application/json' },
    });
  }

  const data = (await res.json()) as any[];
  const features = (data || []).flatMap((d: any) => {
    if (!d) return [] as any[];

    // Prefer polygon/multipolygon geometry if available; otherwise fall back to point from lon/lat
    const hasGeojson = !!d.geojson;
    const lon = typeof d.lon === 'string' ? Number.parseFloat(d.lon) : d.lon;
    const lat = typeof d.lat === 'string' ? Number.parseFloat(d.lat) : d.lat;

    const geometry = hasGeojson
      ? d.geojson
      : (typeof lon === 'number' && typeof lat === 'number'
          ? { type: 'Point', coordinates: [lon, lat] }
          : undefined);

    if (!geometry) return [] as any[];

    // Convert boundingbox [south, north, west, east] (strings) -> [west, south, east, north] (numbers)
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

    return [
      {
        type: 'Feature',
        properties: {
          display_name: d.display_name,
          category: d.category,
          type: d.type,
          importance: d.importance,
          class: d.class,
          center: (typeof lon === 'number' && typeof lat === 'number') ? [lon, lat] : undefined,
          bbox,
        },
        geometry,
      },
    ];
  });

  const fc = { type: 'FeatureCollection', features };
  return new Response(JSON.stringify(fc), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}


