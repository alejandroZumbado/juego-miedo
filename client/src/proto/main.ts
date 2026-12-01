/**
 * Prototype (2026-11-30): one realistic 3D room seen from above, lit only by the player's
 * flashlight. Goal: validate the realistic look and measure performance on low-end phones
 * before building the real map on it. Not wired to the server.
 */
import * as THREE from "three";
import { byId } from "../shared/dom.ts";
import { pickQuality } from "../world3d/quality.ts";
import { buildRoom } from "./room.ts";
import { Player } from "./player.ts";
import { Input } from "../world3d/input.ts";
import { Stats } from "./stats.ts";

const isTouch = matchMedia("(pointer: coarse)").matches;
const quality = pickQuality(location.search, isTouch);
// Camera above and slightly behind: pure 90° top-down hides wall height and looks flat.
const CAMERA_OFFSET = new THREE.Vector3(0, 9, 3.5);

function createRenderer(): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.maxPixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // ACES keeps the flashlight hotspot from clipping to flat white.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // ACES darkens mid-tones; lift exposure so worn wood/wallpaper read as textures, not mud.
  renderer.toneMappingExposure = 1.6;
  document.body.prepend(renderer.domElement);
  return renderer;
}

function createScene(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  // Dim ambient: enough to read the room's shape, dark enough that the flashlight matters.
  scene.add(new THREE.HemisphereLight(0x3a4660, 0x120c08, 0.6));
  // Cold "moonlight" through an imagined window: gives furniture readable edges in the dark.
  // No shadows on it: one shadow-casting light (the flashlight) keeps phones within budget.
  const moon = new THREE.DirectionalLight(0x7f8fb8, 0.6);
  moon.position.set(-4, 6, -2);
  scene.add(moon);
  return scene;
}

function showError(err: unknown): void {
  const el = byId("error");
  el.textContent = `No se pudo cargar el cuarto: ${err instanceof Error ? err.message : String(err)}`;
  el.hidden = false;
  console.error(err);
}

async function start(): Promise<void> {
  const renderer = createRenderer();
  const scene = createScene();
  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 50);
  const obstacles = await buildRoom(scene);
  const player = new Player(scene, quality);
  const input = new Input(byId("stick"), byId("knob"));
  const stats = new Stats(byId("stats"), quality.name);
  if (isTouch) byId("help").textContent = "Joystick: mover (la linterna apunta hacia donde caminas)";

  // Mouse aim: project the pointer onto the floor plane.
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ray = new THREE.Raycaster();
  let aiming = false;
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
    const hit = ray.ray.intersectPlane(floorPlane, new THREE.Vector3());
    if (hit) {
      player.aimAt(hit);
      aiming = true;
    }
  });
  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    // Clamp dt: a backgrounded tab returns with a huge delta that would teleport the player.
    const dt = Math.min(clock.getDelta(), 0.1);
    player.move(input.direction(), dt, obstacles, !aiming);
    player.flicker(clock.elapsedTime);
    camera.position.copy(player.root.position).add(CAMERA_OFFSET);
    camera.lookAt(player.root.position);
    renderer.render(scene, camera);
    stats.tick(dt, renderer);
  });
}

start().catch(showError);
