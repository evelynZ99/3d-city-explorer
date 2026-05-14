// environment.js — Piraya Narapirapong: sky/day-night, weather, lighting
import * as THREE from 'three';
import { scene, camera, registerUpdate } from './scene.js';
import { updateTreeColors, setNightMode, setGroundColor } from './city.js';

let sunLight, ambientLight;
let rainParticles = null, snowParticles = null;
let snowGround = null;   // white overlay plane that fades in as snow accumulates
let snowAccum  = 0;      // 0→1 accumulation progress
let starField = null;
let sunMesh = null, moonMesh = null;
let currentTime = 0.5;

// Shared material for normal clouds — hoisted so setWeather can tint it
const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });

const clouds     = [];  // normal clouds (always present)
const rainClouds = [];  // dark storm clouds (only during rain)

export function initEnvironment() {
  ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
  scene.add(ambientLight);

  sunLight = new THREE.DirectionalLight(0xfff8e0, 1.0);
  sunLight.castShadow = true;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far  = 350;
  sunLight.shadow.camera.left = sunLight.shadow.camera.bottom = -70;
  sunLight.shadow.camera.right = sunLight.shadow.camera.top  =  70;
  sunLight.shadow.mapSize.set(2048, 2048);
  scene.add(sunLight);

  addClouds();
  addStars();
  buildCelestialBodies();

  document.getElementById('time-slider').addEventListener('input', (e) => {
    currentTime = parseFloat(e.target.value);
    setTimeOfDay(currentTime);
  });
  document.getElementById('weather-select').addEventListener('change', (e) => {
    setWeather(e.target.value);
  });

  setTimeOfDay(0.5);
  // Fixed summer colours — no season switching
  updateTreeColors(0x4caf50);
  setGroundColor(0x7ec850);

  registerUpdate(updateEnvironment);
}

// ------------------------------------------------------------------
// Day / Night
// ------------------------------------------------------------------
export function setTimeOfDay(t) {
  currentTime = t;
  const angle = t * Math.PI * 2 - Math.PI / 2;
  const sinA = Math.sin(angle);
  const norm  = (sinA + 1) / 2;  // 0 = full night, 1 = full noon

  // Sky gradient — keyed on t directly so noon (t=0.5) is always bright blue
  const nightC = new THREE.Color(0x050a1a);
  const riseC  = new THREE.Color(0xff8040);
  const dayC   = new THREE.Color(0x87ceeb);
  const sky    = new THREE.Color();

  if      (t < 0.20 || t > 0.80)  sky.copy(nightC);
  else if (t < 0.27)               sky.lerpColors(nightC, riseC, (t - 0.20) / 0.07);
  else if (t < 0.33)               sky.lerpColors(riseC,  dayC,  (t - 0.27) / 0.06);
  else if (t < 0.67)               sky.copy(dayC);
  else if (t < 0.73)               sky.lerpColors(dayC,   riseC, (t - 0.67) / 0.06);
  else                             sky.lerpColors(riseC,  nightC,(t - 0.73) / 0.07);

  scene.background = sky;

  // Sun arc
  const r = 150;
  sunLight.position.set(Math.cos(angle) * r, Math.max(2, Math.abs(sinA) * r), -40);
  sunLight.intensity    = Math.max(0, sinA) * 1.3;
  ambientLight.intensity = 0.12 + Math.max(0, sinA) * 0.38;

  // Sunrise / sunset tint
  if (norm > 0.15 && norm < 0.38)      sunLight.color.set(0xff9940);
  else if (norm > 0.62 && norm < 0.85) sunLight.color.set(0xff7722);
  else                                  sunLight.color.set(0xfff8e0);

  // Stars fade in at night
  if (starField) {
    const starAlpha = Math.max(0, 1 - norm * 4);
    starField.material.opacity = starAlpha;
    starField.visible = starAlpha > 0.01;
  }

  // Night mode for building windows
  const nightFactor = Math.max(0, (0.28 - norm) / 0.28);
  setNightMode(nightFactor);

  // Sun & moon position
  const skyR = 150;
  if (sunMesh) {
    sunMesh.position.set(Math.cos(angle) * skyR, Math.sin(angle) * skyR, -40);
    sunMesh.visible = Math.sin(angle) > -0.12;
    const horizonFactor = Math.max(0, Math.min(1, (Math.sin(angle) - 0.08) / 0.25));
    sunMesh.material.color.setHex(horizonFactor < 1 ? 0xff8833 : 0xfffaaa);
    sunMesh.children[0].material.opacity = 0.18 + horizonFactor * 0.12;
  }
  if (moonMesh) {
    const moonAngle = angle + Math.PI;
    moonMesh.position.set(Math.cos(moonAngle) * skyR, Math.sin(moonAngle) * skyR, -40);
    moonMesh.visible = Math.sin(moonAngle) > -0.12;
  }

  // Sync slider
  const slider = document.getElementById('time-slider');
  if (slider) slider.value = t;

  // Update clock display
  const hours   = Math.floor(t * 24);
  const minutes = Math.floor((t * 24 - hours) * 60);
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const periods = [
    [0.00, 'Midnight'], [0.04, 'Late Night'], [0.17, 'Dawn'],
    [0.27, 'Sunrise'],  [0.33, 'Morning'],    [0.46, 'Noon'],
    [0.54, 'Afternoon'],[0.67, 'Sunset'],     [0.73, 'Dusk'],
    [0.80, 'Evening'],  [0.90, 'Night'],
  ];
  let period = 'Night';
  for (const [threshold, label] of periods) {
    if (t >= threshold) period = label;
  }
  const dispEl   = document.getElementById('time-display');
  const periodEl = document.getElementById('time-period');
  if (dispEl)   dispEl.textContent   = `${hh}:${mm}`;
  if (periodEl) periodEl.textContent = period;
}

// ------------------------------------------------------------------
// Weather
// ------------------------------------------------------------------
export function setWeather(weather) {
  // Clear previous state
  if (rainParticles) { scene.remove(rainParticles); rainParticles = null; }
  if (snowParticles) { scene.remove(snowParticles); snowParticles = null; }
  if (snowGround)    { snowGround.visible = false; snowAccum = 0; }
  for (const c of rainClouds) scene.remove(c);
  rainClouds.length = 0;
  scene.fog = null;

  // Reset normal clouds to white
  cloudMat.color.set(0xffffff);
  cloudMat.opacity = 0.88;

  if (weather === 'rain') {
    // Heavier rain particles — more, bigger, faster
    rainParticles = makeRainParticles(12000, 120, 75);
    scene.add(rainParticles);

    // Light directional fog (not opaque — you can still see the city)
    scene.fog = new THREE.Fog(0x7799aa, 80, 260);

    // Darken normal clouds to grey
    cloudMat.color.set(0x8899aa);
    cloudMat.opacity = 0.95;

    // Spawn extra dark storm clouds
    spawnRainClouds();

  } else if (weather === 'snow') {
    // More and bigger snowflakes
    snowParticles = makeParticles(6000, 0xeef6ff, 0.42, 90, 55);
    scene.add(snowParticles);

    // Snow-accumulation ground layer — fades in gradually
    snowAccum = 0;
    if (!snowGround) {
      snowGround = new THREE.Mesh(
        new THREE.PlaneGeometry(600, 600),
        new THREE.MeshStandardMaterial({
          color: 0xddeeff, roughness: 1.0, transparent: true, opacity: 0,
        })
      );
      snowGround.rotation.x = -Math.PI / 2;
      snowGround.position.y = 0.06;  // just above the grass plane
      scene.add(snowGround);
    }
    snowGround.material.opacity = 0;
    snowGround.visible = true;

  } else if (weather === 'fog') {
    // Gentle linear fog — visible up to ~300 units so city is still readable
    scene.fog = new THREE.Fog(0xaabbcc, 60, 320);
  }
}

function makeRainParticles(count, spread, height) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3]     = (Math.random() - 0.5) * spread * 2;
    pos[i * 3 + 1] = Math.random() * height;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0x99bbdd, size: 0.18, transparent: true, opacity: 0.80,
  });
  return new THREE.Points(geo, mat);
}

function makeParticles(count, color, size, spread, height) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3]     = (Math.random() - 0.5) * spread * 2;
    pos[i * 3 + 1] = Math.random() * height;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.75 });
  return new THREE.Points(geo, mat);
}

function spawnRainClouds() {
  const stormMat = new THREE.MeshLambertMaterial({ color: 0x445566, transparent: true, opacity: 0.92 });
  const positions = [
    [  0, 36,   0, 2.2], [ 28, 33, -18, 1.9], [-28, 34,  12, 2.0],
    [ 15, 32,  28, 1.8], [-15, 35, -28, 2.1], [ 45, 33,   8, 1.7],
    [-45, 34, -12, 2.3], [ 12, 31,  45, 1.8], [-12, 33, -45, 2.0],
    [ 32, 32,  32, 1.9], [-32, 35, -32, 2.1], [  5, 30,  -5, 2.4],
  ];
  for (const [x, y, z, speed] of positions) {
    const cloud = new THREE.Group();
    for (let j = 0; j < 7; j++) {
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(3.5 + Math.random() * 2.5, 7, 7),
        stormMat
      );
      sphere.position.set(j * 3.8 - 11, Math.random() * 2.5, Math.random() * 3.5);
      cloud.add(sphere);
    }
    cloud.position.set(x, y, z);
    cloud.userData.speed = speed;
    scene.add(cloud);
    rainClouds.push(cloud);
  }
}

// ------------------------------------------------------------------
// Stars
// ------------------------------------------------------------------
function addStars() {
  const count = 900;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.random() * Math.PI * 0.42;
    const r = 600;
    pos[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffffff, size: 2.0, sizeAttenuation: false,
    transparent: true, opacity: 0,
  });
  starField = new THREE.Points(geo, mat);
  starField.visible = false;
  scene.add(starField);
}

// ------------------------------------------------------------------
// Sun & Moon
// ------------------------------------------------------------------
function buildCelestialBodies() {
  sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(9, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xfffaaa })
  );
  const corona = new THREE.Mesh(
    new THREE.SphereGeometry(13, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xffdd44, transparent: true, opacity: 0.22, side: THREE.BackSide })
  );
  sunMesh.add(corona);
  scene.add(sunMesh);

  moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(6, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xd8e8f0 })
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(8.5, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xaaccdd, transparent: true, opacity: 0.10, side: THREE.BackSide })
  );
  moonMesh.add(halo);
  scene.add(moonMesh);
}

// ------------------------------------------------------------------
// Clouds
// ------------------------------------------------------------------
function addClouds() {
  const positions = [
    [20, 48, -30, 1.8], [-30, 52, 10, 1.3], [10, 45, 30, 2.0],
    [-10, 50, -20, 1.5], [35, 46, 20, 1.6], [-20, 44, 40, 1.4],
  ];
  for (const [x, y, z, speed] of positions) {
    const cloud = new THREE.Group();
    for (let j = 0; j < 5; j++) {
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(2.5 + Math.random() * 2, 7, 7),
        cloudMat
      );
      sphere.position.set(j * 2.8 - 5, Math.random() * 2, Math.random() * 2.5);
      cloud.add(sphere);
    }
    cloud.position.set(x, y, z);
    cloud.userData.speed = speed;
    scene.add(cloud);
    clouds.push(cloud);
  }
}

// ------------------------------------------------------------------
// Per-frame
// ------------------------------------------------------------------
function updateEnvironment(delta) {
  // Normal clouds drift
  for (const cloud of clouds) {
    cloud.position.x += delta * cloud.userData.speed;
    if (cloud.position.x > 90) cloud.position.x = -90;
  }

  // Storm clouds drift (faster)
  for (const cloud of rainClouds) {
    cloud.position.x += delta * cloud.userData.speed * 1.4;
    if (cloud.position.x > 100) cloud.position.x = -100;
  }

  // Rain follows camera and falls fast
  if (rainParticles) {
    rainParticles.position.x = camera.position.x;
    rainParticles.position.z = camera.position.z;
    const pos = rainParticles.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i + 1] -= 42 * delta;
      if (pos[i + 1] < 0) pos[i + 1] = 75;
    }
    rainParticles.geometry.attributes.position.needsUpdate = true;
  }

  if (snowParticles) {
    snowParticles.position.x = camera.position.x;
    snowParticles.position.z = camera.position.z;
    const pos = snowParticles.geometry.attributes.position.array;
    const t = performance.now() * 0.001;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i + 1] -= 4.5 * delta;
      pos[i]     += Math.sin(t + i) * 0.022;
      if (pos[i + 1] < 0) pos[i + 1] = 55;
    }
    snowParticles.geometry.attributes.position.needsUpdate = true;

    // Gradually build up snow on the ground (takes ~20 s to reach full coverage)
    if (snowGround && snowGround.visible) {
      snowAccum = Math.min(1, snowAccum + delta * 0.05);
      snowGround.material.opacity = snowAccum * 0.82;
    }
  }
}
