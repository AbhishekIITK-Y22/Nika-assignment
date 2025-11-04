# Nika Map Bot

An AI-assisted location intelligence interface for Nika employees. The single `/` route combines a streaming chat assistant (powered by the Vercel AI SDK + OpenAI) with a MapLibre map that visualises tool results in real time. Users can:

- Ask for places, regions or points of interest and immediately see them rendered as MapLibre layers.
- Request follow-up actions (e.g. nearby hotels) and keep all geometries for the active prompt on the map.
- Export the returned GeoJSON when they explicitly ask for a downloadable file.

https://github.com/user-attachments/assets/ (add screenshot/gif if desired)

---

## Features

- **Streaming chat assistant** – replies stream to the UI using `useChat` from `@ai-sdk/react`.
- **Dynamic map layers** – GeoJSON FeatureCollections from the AI tool pipeline are fed into MapLibre in real time with automatic styling and bounding-box fit.
- **Multi-output prompts** – all tool results produced within a single assistant reply (e.g. polygons + POI markers) are merged and displayed together.
- **Selective GeoJSON export** – if a user asks to download data, the assistant message exposes per-result `Download GeoJSON` buttons without dumping raw JSON into the chat.
- **Graceful fallbacks** – sanitisation trims oversize payloads, filters duplicate countries in mixed-country prompts, and supports follow-up refinement (zoom, export, specific POI categories).

---

## Tech Stack

- [Next.js 16](https://nextjs.org/) (App Router) + React 19
- [Vercel AI SDK](https://ai-sdk.dev/) with `@ai-sdk/openai`
- [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/)
- [Nominatim](https://nominatim.org/) public geocoding API for place search
- Type safety and validation with [Zod](https://zod.dev/)

---

## Directory Highlights

```
app/
  page.tsx                  → main integrated experience (map + chat)
  page.module.css           → layout & responsive styling
  layout.tsx                → root layout (fonts, metadata, providers)
api/
  chat/route.ts             → AI pipeline (OpenAI + Nominatim tool)
components/
  chat/ChatPane.tsx         → chat UI, streaming, GeoJSON export controls
  map/Map.tsx               → MapLibre wrapper + layer management
```

---

## Prerequisites

- **Node.js** 18.18+ (Next.js 16 requirement).
- **npm** 9+ (or any compatible package manager).
- An **OpenAI API key** (project key recommended). The code expects `process.env.OPENAI_API_KEY`.
- Respect Nominatim’s usage policy when running the app or deploying it publicly.

---

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Create `.env.local` and set:
   ```bash
   OPENAI_API_KEY=sk-...
   ```

3. **Run the development server**
   ```bash
   npm run dev
   ```
   Visit http://localhost:3000

---

## Build & Production

| Command            | Purpose                                   |
| ------------------ | ----------------------------------------- |
| `npm run dev`      | Start Next.js dev server with hot reload. |
| `npm run build`    | Create an optimized production build.     |
| `npm run start`    | Serve the production build.               |
| `npm run lint`     | Run ESLint.                               |

---

## Usage Tips

- Start at `/` — the map occupies the left column, chat sits on the right.
- Ask location-based questions: e.g. “Show me Bihar and Madhya Pradesh”, “Find hotels near Patna”.
- Follow-up prompts (same assistant reply) show cumulative map layers; a new prompt starts fresh.
- To export data, include keywords like “download”, “export”, “GeoJSON”, or “KML” in your request. The assistant will then display contextual download buttons.
- Standard MapLibre controls (zoom / pan) are available in the top-right corner.

---

## API Notes

- The backend tool calls Nominatim with a descriptive user agent; if you deploy this publicly, set a contact email/domain in the header.
- Mixed-country prompts automatically drop generic country polygons to avoid overlapping results.
- Geometry is simplified before being passed to the model to keep token usage reasonable, but the map still receives rich GeoJSON for display/export.

---

## Deployment

Deploy with your preferred Next.js hosting (Vercel, etc.). Remember to configure the `OPENAI_API_KEY` environment variable in production, and consider proxying or rate-limiting Nominatim requests if usage grows.

---

