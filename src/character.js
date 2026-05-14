// character.js — Hui Lu: character model and walking movement
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { scene, camera, controls, renderer, registerUpdate } from './scene.js';
import { isBlocked } from './city.js';

const WALK_SPEED = 5;
const MAP_HALF   = 48;

let character     = null;
let followYaw     = Math.PI; // camera azimuth in explore mode (behind cat)
let mixer         = null;
let actionIdle    = null;
let actionWalk    = null;
let currentAction = null;
let targetRotY    = 0;
const keys        = {};
let exploreMode   = false;
let photoTarget   = null;   // THREE.Vector3 to auto-walk toward for photo
let pendingInfo   = null;   // { type, def } of target building

export function initCharacter() {
  window.addEventListener('keydown', (e) => { keys[e.key] = true; });
  window.addEventListener('keyup',   (e) => { keys[e.key] = false; });

  window.addEventListener('buildingclicked', (e) => {
    if (!character) return;
    photoTarget = e.detail.buildingPos.clone();
    pendingInfo = { type: e.detail.type, def: e.detail.def };
  });

  window.addEventListener('exploremodechange', (e) => {
    exploreMode = e.detail.active;
    if (!controls) return;
    if (exploreMode) {
      controls.maxDistance = 18;
      if (character) {
        const offset = camera.position.clone().sub(character.position);
        followYaw = Math.atan2(offset.x, offset.z);
        controls.target.copy(character.position);
        controls.update();
      }
    } else {
      controls.maxDistance = 200;
    }
  });

  const loader = new GLTFLoader();
  loader.load('/models/toon_cat_free.glb', (gltf) => {
    const model = gltf.scene;

    // Auto-scale to ~2 world units tall
    const box  = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    model.scale.setScalar(1.0 / size.y);

    // Sit feet on y=0
    box.setFromObject(model);
    model.position.y = -box.min.y;

    model.traverse((child) => {
      if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
    });

    character = new THREE.Group();
    character.add(model);
    character.position.set(42, 0, 38);
    scene.add(character);

    // Wire animations
    if (gltf.animations?.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      const clips    = gltf.animations;
      const findClip = (...names) =>
        clips.find((c) => names.some((n) => c.name.toLowerCase().includes(n)));

      const idleClip = findClip('idle', 'stand', 'rest') ?? clips[0];
      const walkClip = findClip('walk', 'run', 'move') ?? clips[Math.min(1, clips.length - 1)];

      actionIdle = mixer.clipAction(idleClip);
      actionWalk = mixer.clipAction(walkClip);
      actionIdle.play();
      currentAction = actionIdle;
    }

    registerUpdate(updateCharacter);
  }, undefined, (err) => {
    console.error('Cat model failed — using fallback.', err);
    character = buildFallbackMesh();
    character.position.set(42, 0, 38);
    scene.add(character);
    registerUpdate(updateCharacter);
  });
}

// ------------------------------------------------------------------
// Fallback procedural character
// ------------------------------------------------------------------
function buildFallbackMesh() {
  const group = new THREE.Group();
  const mat   = (c, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

  const legs = [];
  for (const side of [-0.22, 0.22]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 1.0, 6), mat(0x444466));
    leg.position.set(side, 0.5, 0);
    leg.castShadow = true;
    group.add(leg);
    legs.push(leg);
  }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 1.1, 8), mat(0xf4a261));
  body.position.y = 1.35;
  body.castShadow = true;
  group.add(body);

  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.85, 6), mat(0xf4a261));
    arm.position.set(side * 0.55, 1.45, 0);
    arm.rotation.z = side * 0.3;
    arm.castShadow = true;
    group.add(arm);
    arms.push(arm);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), mat(0xffd5b0, 0.6));
  head.position.y = 2.2;
  head.castShadow = true;
  group.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
  for (const side of [-0.12, 0.12]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
    eye.position.set(side, 2.25, 0.28);
    group.add(eye);
  }
  group.userData.legs = legs;
  group.userData.arms = arms;
  return group;
}

// ------------------------------------------------------------------
// Per-frame update
// ------------------------------------------------------------------
function updateCharacter(delta) {
  if (!character || !controls) return;

  const dir     = new THREE.Vector3();
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

  if (keys['w'] || keys['W'] || keys['ArrowUp'])    dir.add(forward);
  if (keys['s'] || keys['S'] || keys['ArrowDown'])  dir.sub(forward);
  if (keys['a'] || keys['A'] || keys['ArrowLeft'])  dir.sub(right);
  if (keys['d'] || keys['D'] || keys['ArrowRight']) dir.add(right);

  // Auto-walk to photo target — overrides keyboard input
  if (photoTarget) {
    const toTarget = photoTarget.clone().sub(character.position);
    toTarget.y = 0;
    if (toTarget.length() < 6) {
      // Arrived — capture screenshot and notify city.js
      const dataURL = renderer.domElement.toDataURL('image/jpeg', 0.88);
      window.dispatchEvent(new CustomEvent('catarrivedatbuilding', {
        detail: { dataURL, type: pendingInfo.type, def: pendingInfo.def },
      }));
      photoTarget = null;
      pendingInfo = null;
      dir.set(0, 0, 0);
    } else {
      dir.copy(toTarget.normalize());
    }
  }

  const isMoving = dir.lengthSq() > 0;

  if (isMoving) {
    dir.normalize();
    const speed = WALK_SPEED * delta;
    const nx = THREE.MathUtils.clamp(character.position.x + dir.x * speed, -MAP_HALF, MAP_HALF);
    const nz = THREE.MathUtils.clamp(character.position.z + dir.z * speed, -MAP_HALF, MAP_HALF);

    if (!isBlocked(nx, nz)) {
      character.position.x = nx;
      character.position.z = nz;
    } else if (!isBlocked(nx, character.position.z)) {
      character.position.x = nx;      // slide along x
    } else if (!isBlocked(character.position.x, nz)) {
      character.position.z = nz;      // slide along z
    }
    // fully blocked — don't move

    targetRotY = Math.atan2(dir.x, dir.z);
  }

  character.rotation.y = lerpAngle(character.rotation.y, targetRotY, 1 - Math.pow(0.04, delta));

  // Animations
  if (mixer) {
    mixer.update(delta);
    const desired = isMoving ? actionWalk : actionIdle;
    if (desired && desired !== currentAction) {
      currentAction?.fadeOut(0.2);
      desired.reset().fadeIn(0.2).play();
      currentAction = desired;
    }
  } else {
    const { legs, arms } = character.userData;
    if (isMoving) {
      const t = performance.now() * 0.007;
      if (legs) { legs[0].rotation.x =  Math.sin(t) * 0.55; legs[1].rotation.x = -Math.sin(t) * 0.55; }
      if (arms) { arms[0].rotation.x = -Math.sin(t) * 0.40; arms[1].rotation.x =  Math.sin(t) * 0.40; }
    } else {
      if (legs) { legs[0].rotation.x *= 0.85; legs[1].rotation.x *= 0.85; }
      if (arms) { arms[0].rotation.x *= 0.85; arms[1].rotation.x *= 0.85; }
    }
  }

  // Third-person follow camera in explore mode
  if (exploreMode) {
    controls.target.lerp(character.position, 1 - Math.pow(0.008, delta));

    // When cat moves, swing camera azimuth to stay behind it
    if (isMoving) {
      followYaw = lerpAngle(followYaw, character.rotation.y + Math.PI, 1 - Math.pow(0.05, delta));
    }

    // Step back from cat along followYaw; pick farthest unblocked distance
    const MAX_DIST = 14, MIN_DIST = 4, HEIGHT = 6;
    let bestPos = character.position.clone().add(new THREE.Vector3(0, HEIGHT, 0));
    for (let d = MAX_DIST; d >= MIN_DIST; d -= 0.8) {
      const tx = character.position.x + Math.sin(followYaw) * d;
      const tz = character.position.z + Math.cos(followYaw) * d;
      if (!isBlocked(tx, tz)) {
        bestPos = new THREE.Vector3(tx, character.position.y + HEIGHT, tz);
        break;
      }
    }

    camera.position.lerp(bestPos, 1 - Math.pow(0.02, delta));
  }
}

function lerpAngle(current, target, t) {
  let diff = target - current;
  while (diff >  Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}
