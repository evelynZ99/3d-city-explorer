// city.js — Evelyn Zhou: city grid, object placement, raycasting, info pop-ups
import * as THREE from 'three';
import { scene, camera, renderer, registerUpdate } from './scene.js';

const GRID_SIZE  = 5;
const GRID_CELLS = 60;
const HALF       = (GRID_CELLS * GRID_SIZE) / 2;
const MAP_HALF   = 48;

const placedObjects = new Map();
let selectedType    = 'none';
let highlightMesh   = null;

const windowMaterials = [];
const animQueue       = [];

// ------------------------------------------------------------------
// Building definitions
// ------------------------------------------------------------------
const BUILDING_DEFS = {
  house: {
    baseColor: 0xe8c06a, roofColor: 0xcc4422,
    width: 3, depth: 3, height: 4,
    name: 'Residential House',
    desc: 'A cozy residential home. Houses form the backbone of any city neighbourhood.',
    icon: '🏠',
  },
  office: {
    baseColor: 0x6ab4e8, roofColor: 0x3a6090,
    width: 4, depth: 4, height: 12,
    name: 'Office Tower',
    desc: 'A modern office building. Provides employment and drives the city economy.',
    icon: '🏢',
  },
  shop: {
    baseColor: 0xe86a6a, roofColor: 0x993333,
    width: 3, depth: 3, height: 3,
    name: 'Shop / Retail',
    desc: 'A retail store. Keeps residents happy and stimulates local commerce.',
    icon: '🏪',
  },
  tree: {
    color: 0x4caf50,
    width: 1.5, depth: 1.5, height: 5,
    name: 'Tree',
    desc: 'A green tree. Improves air quality and adds beauty to the neighbourhood.',
    icon: '🌳',
  },
  road: {
    color: 0x555555,
    width: 5, depth: 5, height: 0.12,
    name: 'Road Segment',
    desc: 'A road tile. Part of the city road network.',
    icon: '🛣️',
  },
};

// ------------------------------------------------------------------
// Material helpers
// ------------------------------------------------------------------
function stdMat(color, roughness = 0.75, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function makeWinMat() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffcc,
    emissive: new THREE.Color(0xffee88),
    emissiveIntensity: 0,
    roughness: 0.2,
    metalness: 0.1,
  });
  windowMaterials.push(mat);
  return mat;
}

function varyColor(hex) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.1);
  return c;
}

// ------------------------------------------------------------------
// Init
// ------------------------------------------------------------------
export function initCity() {
  buildGround();
  buildGridLines();
  buildHighlight();
  registerUpdate(updateCity);

  buildStarterCity();
  buildDecorativeFeatures();
  initNPCs();

  setupInteraction();
  setupToolbar();
  setupPopup();
  updateStatsDisplay();
}

// ------------------------------------------------------------------
// Starter city — no preset roads, reduced density, zone-based
// ------------------------------------------------------------------
function cityHash(col, row) {
  return ((Math.imul(col, 2654435761) ^ Math.imul(row, 2246822519)) >>> 0) % 100;
}

function getZone(col, row) {
  const dist = Math.max(Math.abs(col), Math.abs(row));
  if (dist <= 1)  return 'plaza';
  if (dist <= 4)  return 'cbd';
  if (dist <= 9) {
    if (row >= 3)  return 'park';
    if (col <= -3) return 'residential';
    return 'commercial';
  }
  if (dist <= 13) {
    if (row >= 3) return 'park';
    return 'residential';
  }
  return 'fringe';
}

function placeByZone(zone, h, col, row) {
  switch (zone) {
    case 'plaza': break;

    case 'cbd':
      if      (h < 22) placeObject('office', col, row);
      else if (h < 30) placeObject('shop',   col, row);
      break; // ~70% open — fewer offices, more breathing room at centre

    case 'commercial':
      if      (h < 18) placeObject('office', col, row); // offices spread into commercial ring
      else if (h < 32) placeObject('shop',   col, row);
      else if (h < 37) placeObject('house',  col, row);
      else if (h < 45) placeObject('tree',   col, row);
      break; // ~55% open

    case 'park':
      if      (h < 22) placeObject('tree',  col, row);
      else if (h < 25) placeObject('house', col, row);
      break; // ~75% open

    case 'residential':
      if      (h < 20) placeObject('house', col, row);
      else if (h < 28) placeObject('tree',  col, row);
      else if (h < 31) placeObject('shop',  col, row);
      break; // ~69% open

    case 'fringe':
      if      (h <  7) placeObject('house', col, row);
      else if (h < 14) placeObject('tree',  col, row);
      break; // ~86% open
  }
}

function buildStarterCity() {
  const BOUNDS = 14;
  for (let col = -BOUNDS; col <= BOUNDS; col++) {
    for (let row = -BOUNDS; row <= BOUNDS; row++) {
      const zone = getZone(col, row);
      const h    = cityHash(col, row);
      placeByZone(zone, h, col, row);
    }
  }
}

// ------------------------------------------------------------------
// Decorative features
// ------------------------------------------------------------------
function buildFountain() {
  const group = new THREE.Group();

  const paving = new THREE.Mesh(
    new THREE.CylinderGeometry(6, 6, 0.14, 24),
    stdMat(0xcec0a0, 0.9)
  );
  paving.position.y = 0.14;
  paving.receiveShadow = true;
  group.add(paving);

  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.2, 0.45, 20),
    stdMat(0x889aa8, 0.55, 0.15)
  );
  basin.position.y = 0.38;
  basin.castShadow = true;
  group.add(basin);

  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(3.7, 3.7, 0.08, 20),
    new THREE.MeshStandardMaterial({
      color: 0x4fc3f7, transparent: true, opacity: 0.62,
      roughness: 0.05, metalness: 0.15,
    })
  );
  water.position.y = 0.62;
  group.add(water);

  const col = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.5, 3.8, 8),
    stdMat(0xcccccc, 0.45, 0.25)
  );
  col.position.y = 1.9;
  col.castShadow = true;
  group.add(col);

  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 0.55, 0.28, 12),
    stdMat(0xbbbbbb, 0.45, 0.2)
  );
  bowl.position.y = 3.94;
  group.add(bowl);

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 10, 10),
    new THREE.MeshStandardMaterial({
      color: 0x4fc3f7, transparent: true, opacity: 0.82, roughness: 0.08,
    })
  );
  orb.position.y = 4.6;
  group.add(orb);

  return group;
}

function buildLamp() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.1, 5.2, 6),
    stdMat(0x445566, 0.6, 0.5)
  );
  pole.position.y = 2.6;
  pole.castShadow = true;
  group.add(pole);

  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.07, 1.1),
    stdMat(0x445566, 0.6, 0.5)
  );
  arm.position.set(0, 5.3, 0.55);
  group.add(arm);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 8, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffee88,
      emissive: new THREE.Color(0xffcc44),
      emissiveIntensity: 0.8,
      roughness: 0.2,
    })
  );
  bulb.position.set(0, 5.25, 1.1);
  group.add(bulb);
  return group;
}

function buildBench() {
  const group = new THREE.Group();
  const wood  = stdMat(0x8B5E3C, 0.9);
  const metal = stdMat(0x666666, 0.7, 0.3);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.58), wood);
  seat.position.y = 0.56;
  seat.castShadow = true;
  group.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.48, 0.1), wood);
  back.position.set(0, 0.96, -0.27);
  group.add(back);

  for (const x of [-0.68, 0.68]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.48), metal);
    leg.position.set(x, 0.28, 0);
    group.add(leg);
  }
  return group;
}

function buildDecorativeFeatures() {
  scene.add(buildFountain());

  const lampSpacing = 10, lampSide = 3.2;
  for (let u = -35; u <= 35; u += lampSpacing) {
    const la = buildLamp(); la.position.set(u, 0,  lampSide); scene.add(la);
    const lb = buildLamp(); lb.position.set(u, 0, -lampSide); scene.add(lb);
    const lc = buildLamp(); lc.position.set( lampSide, 0, u); scene.add(lc);
    const ld = buildLamp(); ld.position.set(-lampSide, 0, u); scene.add(ld);
  }

  const benches = [
    [  7, 0,  17,  0.0], [-10, 0,  18,  Math.PI],
    [ 16, 0,  23,  Math.PI / 2], [ -3, 0,  27,  0.4],
    [ 23, 0,  30, -0.6], [-18, 0,  33,  Math.PI],
    [  9, 0,  36,  1.1], [-25, 0,  26, -Math.PI / 2],
    [ 12, 0,  12,  0.8], [-12, 0,  12, -0.8],
  ];
  for (const [x, y, z, ry] of benches) {
    const b = buildBench();
    b.position.set(x, y, z);
    b.rotation.y = ry;
    scene.add(b);
  }
}

// ------------------------------------------------------------------
// NPC pedestrians
// ------------------------------------------------------------------
const npcData = [];

const NPC_SHIRT_COLORS = [
  0x4fc3f7, 0xf06292, 0x81c784, 0xffb74d,
  0xba68c8, 0x4db6ac, 0xff8a65, 0x90a4ae,
  0xdce775, 0xff7043,
];

// Returns true if world position (x,z) overlaps any building's actual footprint
const CHAR_RADIUS = 0.35;
export function isBlocked(x, z) {
  const col = Math.round(x / GRID_SIZE);
  const row = Math.round(z / GRID_SIZE);
  // Check the nearest cell and its 8 neighbours so boundary positions don't slip through
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++) {
      const obj = placedObjects.get(`${col + dc},${row + dr}`);
      if (!obj || obj.userData.type === 'road') continue;
      const def = obj.userData.def;
      if (!def) continue;
      const bx = (col + dc) * GRID_SIZE;
      const bz = (row + dr) * GRID_SIZE;
      if (Math.abs(x - bx) < def.width  / 2 + CHAR_RADIUS &&
          Math.abs(z - bz) < def.depth  / 2 + CHAR_RADIUS) return true;
    }
  }
  return false;
}

// Pick a random unblocked target near (cx,cz) within radius
function findFreeTarget(cx, cz, radius) {
  for (let i = 0; i < 20; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * radius;
    const x = THREE.MathUtils.clamp(cx + Math.cos(angle) * r, -MAP_HALF, MAP_HALF);
    const z = THREE.MathUtils.clamp(cz + Math.sin(angle) * r, -MAP_HALF, MAP_HALF);
    if (!isBlocked(x, z)) return new THREE.Vector3(x, 0, z);
  }
  return new THREE.Vector3(cx, 0, cz);
}

function buildNPC(shirtColor) {
  const group = new THREE.Group();
  const mat   = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });

  const legs = [];
  for (const side of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.58, 6), mat(0x33334a));
    leg.position.set(side, 0.29, 0);
    leg.castShadow = true;
    group.add(leg);
    legs.push(leg);
  }

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.62, 7), mat(shirtColor));
  body.position.y = 0.89;
  body.castShadow = true;
  group.add(body);

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.5, 6), mat(shirtColor));
    arm.position.set(side * 0.3, 0.88, 0);
    arm.rotation.z = side * 0.35;
    group.add(arm);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), mat(0xffccaa));
  head.position.y = 1.38;
  head.castShadow = true;
  group.add(head);

  group.userData.legs = legs;
  return group;
}

function initNPCs() {
  const configs = [
    [  5,   5, 10, 0], [ -3,   8,  9, 1],
    [ 18,  10, 13, 2], [-14,   6, 11, 3],
    [  8,  24, 14, 4], [-10,  27, 12, 5],
    [ 22,  -4, 10, 6], [-20, -10,  9, 7],
    [  2,  16, 11, 8], [ 14,  20, 12, 9],
  ];

  for (const [x, z, radius, ci] of configs) {
    const npc = buildNPC(NPC_SHIRT_COLORS[ci]);
    npc.position.set(x, 0, z);
    scene.add(npc);
    npcData.push({
      group:    npc,
      target:   findFreeTarget(x, z, radius),
      speed:    1.2 + Math.random() * 0.8,
      cx: x, cz: z, radius,
      waitTime: Math.random() * 2,
    });
  }
}

function updateNPCs(delta) {
  for (const npc of npcData) {
    const { legs } = npc.group.userData;

    if (npc.waitTime > 0) {
      npc.waitTime -= delta;
      if (legs) { legs[0].rotation.x *= 0.85; legs[1].rotation.x *= 0.85; }
      continue;
    }

    const toTarget = npc.target.clone().sub(npc.group.position);
    toTarget.y = 0;

    if (toTarget.length() < 0.4) {
      // Reached target — wait, then pick a new free target
      npc.waitTime = 1.5 + Math.random() * 2.5;
      npc.target   = findFreeTarget(npc.cx, npc.cz, npc.radius);
      continue;
    }

    const dir   = toTarget.normalize();
    const speed = npc.speed * delta;

    // Try full move, then slide along each axis to avoid buildings
    const nx = npc.group.position.x + dir.x * speed;
    const nz = npc.group.position.z + dir.z * speed;

    if (!isBlocked(nx, nz)) {
      npc.group.position.x = nx;
      npc.group.position.z = nz;
    } else if (!isBlocked(nx, npc.group.position.z)) {
      npc.group.position.x = nx;          // slide along x
    } else if (!isBlocked(npc.group.position.x, nz)) {
      npc.group.position.z = nz;          // slide along z
    } else {
      // Completely blocked — abandon target and wait
      npc.waitTime = 0.8;
      npc.target   = findFreeTarget(npc.cx, npc.cz, npc.radius);
      continue;
    }

    npc.group.rotation.y = Math.atan2(dir.x, dir.z);
    if (legs) {
      const t = performance.now() * 0.01;
      legs[0].rotation.x =  Math.sin(t) * 0.5;
      legs[1].rotation.x = -Math.sin(t) * 0.5;
    }
  }
}

// ------------------------------------------------------------------
// ------------------------------------------------------------------
// Ground & grid
// ------------------------------------------------------------------
function buildGround() {
  const loader = new THREE.TextureLoader();

  const colorMap  = loader.load('/textures/grass_color.jpg');
  const normalMap = loader.load('/textures/grass_normal.jpg');

  for (const tex of [colorMap, normalMap]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(40, 40); // tile across the 600×600 ground
  }

  const mat = new THREE.MeshStandardMaterial({
    map:       colorMap,
    normalMap: normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.92,
    metalness: 0,
  });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat);
  ground.rotation.x    = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name          = 'ground';
  scene.add(ground);
}

function buildGridLines() {
  const lineMat = new THREE.LineBasicMaterial({ color: 0x88bb66, transparent: true, opacity: 0.3 });
  for (let i = 0; i <= GRID_CELLS; i++) {
    const x = i * GRID_SIZE - HALF;
    scene.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0.02, -HALF), new THREE.Vector3(x, 0.02,  HALF),
      ]), lineMat));
    scene.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-HALF, 0.02, x), new THREE.Vector3( HALF, 0.02, x),
      ]), lineMat));
  }
}

function buildHighlight() {
  highlightMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(GRID_SIZE - 0.2, GRID_SIZE - 0.2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, side: THREE.DoubleSide })
  );
  highlightMesh.rotation.x = -Math.PI / 2;
  highlightMesh.position.y = 0.03;
  highlightMesh.visible    = false;
  scene.add(highlightMesh);
}

// ------------------------------------------------------------------
// Geometry builders
// ------------------------------------------------------------------
function cellToWorld(col, row) {
  return new THREE.Vector3(col * GRID_SIZE, 0, row * GRID_SIZE);
}

function buildWindows(group, def, winMat) {
  const faces = [
    { nx: 1,  nz: 0,  ry:  Math.PI / 2 },
    { nx: -1, nz: 0,  ry: -Math.PI / 2 },
    { nx: 0,  nz: 1,  ry:  0 },
    { nx: 0,  nz: -1, ry:  Math.PI },
  ];
  for (const { nx, nz, ry } of faces) {
    const faceHalf = (Math.abs(nx) > 0 ? def.depth : def.width) / 2;
    const faceOff  = (Math.abs(nx) > 0 ? def.width : def.depth) / 2 + 0.02;
    const cols = Math.max(1, Math.floor(faceHalf * 2 / 1.5));
    const rows = Math.max(1, Math.floor((def.height - 1.5) / 2));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = cols === 1 ? 0 : (c / (cols - 1) - 0.5) * (faceHalf * 2 - 1.2);
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.65), winMat);
        win.position.set(nx * faceOff + nz * t, 1.3 + r * 2, nz * faceOff + nx * t);
        win.rotation.y = ry;
        group.add(win);
      }
    }
  }
}

function buildBuilding(type, def) {
  const group     = new THREE.Group();
  const bodyColor = varyColor(def.baseColor);
  const roofColor = new THREE.Color(def.roofColor);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(def.width, def.height, def.depth),
    stdMat(bodyColor)
  );
  body.position.y    = def.height / 2;
  body.castShadow    = true;
  body.receiveShadow = true;
  group.add(body);

  const winMat = makeWinMat();
  buildWindows(group, def, winMat);

  if (type === 'house') {
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(def.width * 0.78, 2, 4),
      stdMat(roofColor, 0.9)
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = def.height + 1;
    roof.castShadow = true;
    group.add(roof);
    const door = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 1.4),
      stdMat(0x8B5E3C, 0.9)
    );
    door.position.set(0, 0.7, def.depth / 2 + 0.02);
    group.add(door);

  } else if (type === 'office') {
    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(def.width + 0.3, 0.5, def.depth + 0.3),
      stdMat(roofColor, 0.6, 0.2)
    );
    parapet.position.y = def.height + 0.25;
    group.add(parapet);
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 2, 6),
      stdMat(0x888888, 0.4, 0.8)
    );
    ant.position.y = def.height + 1.25;
    group.add(ant);

  } else {
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(def.width + 0.2, 0.3, def.depth + 0.2),
      stdMat(roofColor, 0.8)
    );
    roof.position.y = def.height + 0.15;
    group.add(roof);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(def.width + 0.4, 0.12, 1.2),
      stdMat(varyColor(0xff6644), 0.7)
    );
    awning.position.set(0, def.height - 0.6, def.depth / 2 + 0.3);
    awning.rotation.x = 0.3;
    group.add(awning);
  }
  return group;
}

function buildTree() {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.32, 2, 6),
    stdMat(0x8B5E3C, 0.95)
  );
  trunk.position.y = 1;
  trunk.castShadow = true;
  group.add(trunk);
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.5 - i * 0.25, 2, 7),
      stdMat(0x4caf50, 0.85)
    );
    cone.position.y = 2.2 + i * 1.3;
    cone.castShadow = true;
    group.add(cone);
  }
  return group;
}

function buildRoad(def) {
  const group   = new THREE.Group();
  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(def.width, def.height, def.depth),
    stdMat(0x555555, 0.95)
  );
  asphalt.position.y = def.height / 2;
  group.add(asphalt);
  for (const side of [-1, 1]) {
    const kerb = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, def.height + 0.06, def.depth),
      stdMat(0xcccccc, 0.8)
    );
    kerb.position.set(side * (def.width / 2 - 0.17), def.height / 2, 0);
    group.add(kerb);
  }
  for (let z = -1.8; z <= 1.8; z += 1.2) {
    const dash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.25, 0.7),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, def.height + 0.01, z);
    group.add(dash);
  }
  return group;
}

// ------------------------------------------------------------------
// Place / delete
// ------------------------------------------------------------------
function placeObject(type, col, row) {
  const key = `${col},${row}`;
  if (placedObjects.has(key)) return;
  const def = BUILDING_DEFS[type];
  if (!def) return;

  let group;
  if (type === 'tree')      group = buildTree();
  else if (type === 'road') group = buildRoad(def);
  else                      group = buildBuilding(type, def);

  group.userData = { type, col, row, def };
  const pos = cellToWorld(col, row);
  group.position.set(pos.x, 0, pos.z);

  group.scale.setScalar(0.001);
  animQueue.push({ group, startTime: performance.now(), duration: 450 });

  scene.add(group);
  placedObjects.set(key, group);
  updateStatsDisplay();
}

function deleteObject(col, row) {
  const key = `${col},${row}`;
  const obj = placedObjects.get(key);
  if (!obj) return;
  scene.remove(obj);
  placedObjects.delete(key);
  updateStatsDisplay();
}

// ------------------------------------------------------------------
// Per-frame update
// ------------------------------------------------------------------
function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function updateCity(delta) {
  // Pop-in animation
  if (animQueue.length) {
    const now = performance.now();
    for (let i = animQueue.length - 1; i >= 0; i--) {
      const { group, startTime, duration } = animQueue[i];
      const t = Math.min((now - startTime) / duration, 1);
      group.scale.setScalar(easeOutBack(t));
      if (t >= 1) animQueue.splice(i, 1);
    }
  }

  updateNPCs(delta);
}

// ------------------------------------------------------------------
// Exports for environment.js
// ------------------------------------------------------------------
export function setNightMode(factor) {
  for (const mat of windowMaterials) mat.emissiveIntensity = factor * 1.8;
}

export function updateTreeColors(color) {
  placedObjects.forEach((obj) => {
    if (obj.userData.type !== 'tree') return;
    obj.traverse((child) => {
      if (!child.isMesh || !child.material?.color) return;
      const h = child.material.color.getHex();
      if (h !== 0x8B5E3C && h !== 0x5C3D1E) child.material.color.set(color);
    });
  });
}

export function setGroundColor(color) {
  scene.traverse((obj) => {
    if (obj.isMesh && obj.name === 'ground') obj.material.color.set(color);
  });
}

// ------------------------------------------------------------------
// Stats display
// ------------------------------------------------------------------
function updateStatsDisplay() {
  const counts = {};
  placedObjects.forEach((obj) => {
    const t = obj.userData.type;
    counts[t] = (counts[t] || 0) + 1;
  });
  const icons = { house: '🏠', office: '🏢', shop: '🏪', tree: '🌳' };
  const el = document.getElementById('stats');
  if (el) el.textContent = Object.entries(counts)
    .filter(([t]) => t !== 'road')
    .map(([t, n]) => `${icons[t] ?? t} ${n}`)
    .join('  ');
}

// ------------------------------------------------------------------
// Raycasting & interaction
// ------------------------------------------------------------------
const raycaster   = new THREE.Raycaster();
const mouse       = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function worldToCell(p) {
  return { col: Math.round(p.x / GRID_SIZE), row: Math.round(p.z / GRID_SIZE) };
}

function inBounds(col, row) {
  const h = GRID_CELLS / 2;
  return col >= -h && col < h && row >= -h && row < h;
}

function buildingMeshes() {
  const out = [];
  scene.traverse((o) => { if (o.isMesh && o.parent?.userData?.def) out.push(o); });
  return out;
}

function setupInteraction() {
  const canvas = renderer.domElement;

  canvas.addEventListener('mousemove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

    if (selectedType === 'none' || selectedType === 'overview') { highlightMesh.visible = false; return; }

    raycaster.setFromCamera(mouse, camera);
    const target = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(groundPlane, target)) return;

    const { col, row } = worldToCell(target);
    if (!inBounds(col, row)) { highlightMesh.visible = false; return; }

    const snap     = cellToWorld(col, row);
    const occupied = placedObjects.has(`${col},${row}`);

    highlightMesh.position.set(snap.x, 0.03, snap.z);

    if (selectedType === 'delete') {
      highlightMesh.material.color.set(occupied ? 0xff3333 : 0xff9999);
    } else if (occupied) {
      highlightMesh.material.color.set(0xff8800);
    } else {
      highlightMesh.material.color.set(0x88ffff);
    }
    highlightMesh.visible = true;
  });

  canvas.addEventListener('click', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    if (selectedType === 'none') {
      // Explore mode: click a building → send cat to take a photo
      const hits = raycaster.intersectObjects(buildingMeshes());
      if (hits.length > 0) {
        const { type, def } = hits[0].object.parent.userData;
        const buildingPos = hits[0].object.parent.position.clone();
        window.dispatchEvent(new CustomEvent('buildingclicked', {
          detail: { type, def, buildingPos },
        }));
      }
      return;
    }
    if (selectedType === 'overview') return;

    const target = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(groundPlane, target)) return;
    const { col, row } = worldToCell(target);
    if (!inBounds(col, row)) return;

    if (selectedType === 'delete') deleteObject(col, row);
    else placeObject(selectedType, col, row);
  });
}

// ------------------------------------------------------------------
// Toolbar
// ------------------------------------------------------------------
function setupToolbar() {
  document.querySelectorAll('#toolbar button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#toolbar button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedType = btn.dataset.type;
      window.dispatchEvent(new CustomEvent('exploremodechange', {
        detail: { active: selectedType === 'none' },
      }));
      renderer.domElement.style.cursor = selectedType === 'none' ? 'crosshair' : 'default';
      highlightMesh.visible = false;
    });
  });
}

// ------------------------------------------------------------------
// Info popup
// ------------------------------------------------------------------
const TYPE_COLORS = {
  house: '#e8a030', office: '#4090cc', shop: '#cc4040', tree: '#3a9a3a', road: '#888888',
};

function showPhotoPopup(dataURL, type, def) {
  document.getElementById('popup-icon').textContent  = def.icon ?? '🏗️';
  document.getElementById('popup-title').textContent = def.name;
  document.getElementById('popup-desc').textContent  = def.desc;
  const header = document.getElementById('popup-header');
  if (header) header.style.background = TYPE_COLORS[type] ?? '#555';

  const photo = document.getElementById('popup-photo');
  if (photo) { photo.src = dataURL; photo.style.display = 'block'; }

  document.getElementById('info-popup').classList.add('visible');
}

function setupPopup() {
  document.getElementById('popup-close').addEventListener('click', () => {
    document.getElementById('info-popup').classList.remove('visible');
    const photo = document.getElementById('popup-photo');
    if (photo) { photo.src = ''; photo.style.display = 'none'; }
  });

  window.addEventListener('catarrivedatbuilding', (e) => {
    showPhotoPopup(e.detail.dataURL, e.detail.type, e.detail.def);
  });
}
