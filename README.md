# 3D Smart City Explorer

An interactive 3D city builder and exploration game built with Three.js. Walk a toon cat through a procedurally generated city, place and remove buildings, experience dynamic day/night cycles and weather, and snap photos of the cat with buildings.

## Features

### City Building
- **Grid-based placement** — click any grid cell to place houses, offices, shops, or trees
- **Zone-based procedural generation** — starter city with CBD, commercial, residential, park, and fringe zones, each with tuned building densities
- **Pop-in animation** — buildings spring into place with an easeOutBack bounce
- **Live city stats** — building counts update in real time

### Exploration
- **Explore mode** — third-person follow camera that stays behind the cat and avoids buildings
- **Overview mode** — free-orbit camera for a full city view
- **WASD / arrow key movement** — the cat walks, slides along walls, and plays walk/idle animations
- **Collision detection** — AABB footprint check against actual building dimensions (not grid cells), so narrow alleys between buildings are passable

### Photo Popup
- In Explore mode, **click any building** and the cat automatically walks toward it
- When the cat arrives, a **WebGL screenshot** is captured and shown in a popup alongside the building's name and description

### Environment
- **Time of day slider** — full 24-hour cycle with sunrise/sunset colour gradients, star field, sun and moon meshes
- **Live clock** — HH:MM display with period labels (Dawn, Noon, Dusk, etc.)
- **Weather system** — clear, rain (particles + storm clouds + fog), snow (particles + ground accumulation), fog
- **Animated clouds** — normal clouds always present; dark storm clouds appear during rain
- **NPC pedestrians** — 10 procedural characters roam the city with walking animations

## Tech Stack

| | |
|---|---|
| Renderer | [Three.js](https://threejs.org/) r184 |
| Bundler | [Vite](https://vitejs.dev/) 8 |
| Language | Vanilla JavaScript (ES Modules) |
| 3D Model | toon_cat_free.glb (GLTF, with fallback procedural mesh) |
| Textures | grass_color.jpg + grass_normal.jpg |

## Getting Started

**Prerequisites:** Node.js 18+

```bash
# Clone the repository
git clone <your-repo-url>
cd 3d-city-exploration-project

# Install dependencies
npm install

# Start the development server
npm run dev
```

Then open `http://localhost:5173` in your browser.

```bash
# Build for production
npm run build

# Preview the production build
npm run preview
```

## Project Structure

```
├── index.html              # App entry — UI panels, toolbar, hint overlay
├── src/
│   ├── main.js             # Boot: initialises all four modules
│   ├── scene.js            # Shared: THREE.Scene, camera, renderer, OrbitControls, animation loop
│   ├── city.js             # Grid system, building placement, raycasting, NPC pedestrians, popups
│   ├── character.js        # Cat model, WASD movement, collision, follow camera, photo auto-walk
│   └── environment.js      # Sky, day/night cycle, weather particles, clouds, sun/moon
├── public/
│   ├── models/
│   │   └── toon_cat_free.glb
│   └── textures/
│       ├── grass_color.jpg
│       └── grass_normal.jpg
└── slides_evelyn.html      # Presentation slides (open in browser)
```

## Controls

| Input | Action |
|-------|--------|
| `W A S D` / `↑ ↓ ← →` | Move the cat |
| Drag | Rotate camera |
| Scroll | Zoom in / out |
| **Explore** button | Follow-cam mode — click a building to send the cat for a photo |
| **Overview** button | Free-orbit mode — full city view |
| **House / Office / Shop / Tree** | Select building type, then click a grid cell to place |
| **Delete** | Click a placed building to remove it |
| Time slider | Scrub through the 24-hour day cycle |
| Weather dropdown | Switch between Clear / Rain / Snow / Fog |

## Team — Group 6

| Member | Module | Responsibilities |
|--------|--------|-----------------|
| **Evelyn Zhou** | `city.js` | Grid data structure, zone-based procedural generation, building geometry, raycasting & interaction, AABB collision, photo popup event architecture |
| **Hui Lu** | `character.js` | Cat model loading, WASD movement, slide-along wall collision, third-person follow camera, auto-walk to photo target |
| **Piraya Narapirapong** | `environment.js` | Day/night sky, sun/moon, weather particles, cloud systems, snow ground accumulation, live clock display |

## Architecture Notes

Modules communicate through **custom DOM events** and **exported functions** to avoid circular imports:

- `city.js` dispatches `buildingclicked` → `character.js` starts auto-walk
- `character.js` dispatches `catarrivedatbuilding` → `city.js` shows the photo popup
- `city.js` dispatches `exploremodechange` → `character.js` switches camera mode
- `environment.js` calls `setNightMode()` / `updateTreeColors()` exported from `city.js`

## License

This project was created as a university coursework submission (UTS CG, Group 6, 2026).
