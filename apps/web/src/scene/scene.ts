import * as THREE from 'three';
import type { JumperLook } from '@esj/athletes';
import type { SimState } from '@esj/sim';
import type { BuiltHill } from '@esj/hills';
import type { FrameRecorder } from '../game/perf.ts';
import { buildHillGroup, disposeGroup, halfWidth } from './hill-mesh.ts';
import {
  cameraRig,
  introRig,
  INTRO_S,
  previewRig,
  followStep,
  impactDip,
  ridesWithJumper,
  speedFovK,
  type AirMode,
  type CameraMode,
} from './camera.ts';
import { JumperRig } from './jumper.ts';
import { onStartBar } from './jumper-pose.ts';
import { DebugOverlay } from './debug-overlay.ts';
import { GustStreaks } from './gust-streaks.ts';
import { SPINNER } from './theme-props.ts';
import { gateShift, setStartLamp, type LightColor } from './start-light.ts';
import { themeOf } from './themes.ts';
import { Windsock } from './windsock.ts';
import { planEnvironment, type EnvironmentPlan } from './environment.ts';
import { Backdrop } from './backdrop.ts';
import { buildEnvironmentGroup } from './environment-mesh.ts';
import { GroundShadow } from './ground-shadow.ts';
import { newPulse } from './people.ts';
import { SkyDome } from './sky.ts';
import { introFocus, loadSurroundings, surroundingsOf, venueOf } from './surroundings-store.ts';
import { Floodlights } from './floodlights.ts';
import { GLOWING } from './venue-structures.ts';
import { forgetTerrain } from './terrain.ts';
import { SkiTracks, SnowSpray, sprayRate } from './snow-effects.ts';
import { applySnowDetail } from './snow-material.ts';
import { createRng, hashString } from '@esj/shared';
import { WEATHERS, type WeatherSpec } from '../game/weather.ts';
import { tierSettings, type GraphicsSettings } from '../game/graphics.ts';

/** Replay Theater polyline capacity (M24): one point per snapshot + head. */
const REPLAY_TRAIL_MAX = 4096;

export type { AirMode, CameraMode };
export { CAMERA_MODES, CAMERA_LABELS } from './camera.ts';

export type QualityTier = 'low' | 'medium' | 'high';

/** Deterministic wind sample from the sim (alongMs > 0 = headwind). */
export interface WindSample {
  alongMs: number;
  verticalMs: number;
}

const SKY = 0xbdd7ee;
const _sunDir = new THREE.Vector3();
const _lamp = new THREE.Vector3();

/** Tile the camera-following snowfall field wraps inside (m). */
const SNOW_BOX = { x: 220, y: 150, z: 220 };

/** Rendered triangles of one mesh (instanced meshes count per instance). */
function meshTriangles(m: THREE.Mesh): number {
  const pos = m.geometry.getAttribute('position');
  if (!pos) return 0;
  const idx = m.geometry.getIndex();
  const tris = (idx ? idx.count : pos.count) / 3;
  return tris * (m instanceof THREE.InstancedMesh ? m.count : 1);
}

/** Soft radial blob (alpha only) for the jumper's contact shadow. */
function contactShadowTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const ctx = cv.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(10,18,30,0.85)');
    g.addColorStop(0.55, 'rgba(10,18,30,0.45)');
    g.addColorStop(1, 'rgba(10,18,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(cv);
}

/**
 * Contact shadow geometry (pure, Phase 7 WP4): footprint length/width (m) and
 * opacity for the jumper's height above the slope. The blob grows and fades
 * with height — the depth cue a broadcast viewer reads instantly.
 */
export function contactShadowFor(heightM: number): { len: number; wid: number; opacity: number } {
  const h = Math.max(0, heightM);
  const spread = 1 + h * 0.035;
  return {
    len: 2.9 * spread,
    wid: 0.95 * spread,
    opacity: 0.62 * Math.max(0.12, 1 - h / 45),
  };
}

/** How a cheer rises and settles over time (s since the landing). */
export function cheerEnvelope(ageS: number): number {
  if (!(ageS >= 0) || ageS > 6) return 0;
  return Math.min(1, ageS / 0.35) * Math.min(1, (6 - ageS) / 2.5);
}

/**
 * Owns the Three.js renderer/world for one hill. The engine drives `update`
 * once per animation frame with the interpolated simulation state; the scene
 * never touches the simulation itself.
 */
export class GameScene {
  readonly overlay = new DebugOverlay();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sun = new THREE.DirectionalLight(0xfff2df, 2.6);
  private readonly mount: HTMLElement;
  private readonly jumper = new JumperRig();
  /** Phase 7: crisp contact shadow under the jumper (the sun map is too coarse). */
  private readonly contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: contactShadowTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: true,
    }),
  );
  /** M40: translucent phantom rig driven by a recorded flight (visual only). */
  private readonly ghostRig = new JumperRig(true);
  private ghostView: SimState | null = null;
  private readonly castShadow = new GroundShadow(this.jumper.group);
  private readonly tracks = new SkiTracks();
  private readonly spray = new SnowSpray();
  private hillGroup: THREE.Group | null = null;
  private windsock: Windsock | null = null;
  private readonly gusts = new GustStreaks();
  private gustMs = 0;
  /** Windmill rotors of the current hill, turned by its wind. */
  private spinners: THREE.Object3D[] = [];
  private readonly screenV = new THREE.Vector3();
  private targetMarker: THREE.LineSegments | null = null;
  private ribbon: THREE.Group | null = null;
  private ribbonFillMat: THREE.MeshBasicMaterial | null = null;
  private ribbonCenterMat: THREE.LineBasicMaterial | null = null;
  private ribbonActive = false;
  private gate: THREE.Group | null = null;
  private gateS: number | null = null;
  private gateLeadM: number | null = null;
  private gateBright = 1;
  private gateMats: { mat: THREE.MeshBasicMaterial; base: THREE.Color }[] = [];
  private built: BuiltHill | null = null;
  private envGroup: THREE.Group | null = null;
  private envPlan: EnvironmentPlan | null = null;
  /** Clock and excitement of everybody at the venue (people.ts). */
  private readonly pulse = newPulse();
  private cheerLevel = 0;
  private landingPuff: { n: number; power: number } | null = null;
  /** Direction the sunlight travels. */
  private readonly light = new THREE.Vector3(0, -1, 0);
  private cheerAgeS = Number.POSITIVE_INFINITY;
  private readonly sky = new SkyDome(3400);
  /** Drawn first, with a camera of its own: the sky and the real land around. */
  private readonly far = new THREE.Scene();
  private readonly farCamera = new THREE.PerspectiveCamera(50, 1, 25, 40_000);
  private backdrop: Backdrop | null = null;
  private replayTrail: THREE.Line | null = null;
  private ghostTrail: THREE.Line | null = null;
  // Weather & time-of-day (M26, cosmetic-only): light staging + seeded snow.
  private weather: WeatherSpec = WEATHERS.clear;
  private readonly hemi = new THREE.HemisphereLight(0xcfe6ff, 0x9fb4c8, 1.1);
  private hillCenter = { x: 0, y: 0 };
  private baseFogFar = 2400;
  private snow: THREE.InstancedMesh | null = null;
  private snowBase: Float32Array | null = null; // x0,y0,z0,speed,phase,radius per flake
  private snowPos: Float32Array | null = null; // last placed world positions
  private snowT = 0;

  private readonly smoothPos = new THREE.Vector3(40, 60, 140);
  private readonly smoothTarget = new THREE.Vector3(40, 20, 0);
  private readonly desiredPos = new THREE.Vector3();
  /** WP8: last frame's follow anchor (the jumper), for the rig carry. */
  private readonly prevAnchor = new THREE.Vector3();
  private anchorValid = false;
  /** The next frame snaps the camera to its rig (a cut, not a dolly). */
  private cutNext = false;
  private readonly desiredTarget = new THREE.Vector3();
  private fovTarget = 50;
  // Presentation-only impact: one soft dip + FOV kick on big moments. Never a
  // tremble — the view never shakes (Phase 9).
  private dipT = 1;
  private dipDur = 1;
  private dipAmp = 0;
  private readonly lookV = new THREE.Vector3();
  private fovKick = 0;
  // M41: resolved presentation settings actually applied to the renderer.
  private gfx: GraphicsSettings = tierSettings('medium');
  // M44: frame-segment recorder (attached by the engine only while profiling;
  // null keeps the update path free of any timing calls beyond one check).
  recorder: FrameRecorder | null = null;
  private readonly floods = new Floodlights();
  // M44 shadow hygiene: set whenever the scene changed in a way that can
  // alter shadows; the update() gate combines it with the sim phase, so a
  // stopped pilot sitting in a static world costs zero shadow redraws.
  private shadowDirty = true;
  private lastPhase: SimState['phase'] | null = null;
  private lastCameraMode: AirMode | null = null;
  // M44 trail hygiene: point counts drawn last frame, per trail.
  private replayTrailN = 0;
  private ghostTrailN = 0;
  // M44: frames on which the shadow map was (re)drawn — the gate's own
  // evidence counter, readable through perfStats().
  private shadowRedraws = 0;
  private onResize = (): void => this.resize();

  /** M44: force the next rendered frame to redraw the shadow map. */
  private markShadowDirty(): void {
    this.shadowDirty = true;
  }

  /** M44: zero the window counters — called when the engine opens a
   *  profiling window, so perfReport() reports redraws since perfReset(). */
  resetPerfCounters(): void {
    this.shadowRedraws = 0;
  }

  constructor(mount: HTMLElement) {
    this.mount = mount;
    // M44: 'high-performance' asks the browser for the discrete GPU when the
    // machine has one — a hint, no behavior change on integrated chips.
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      stencil: true, // the jumper's shadow (ground-shadow.ts)
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(mount.clientWidth, mount.clientHeight);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.shadowMap.enabled = true;
    // PCFSoftShadowMap is gone from three r18x (it fell back with a warning on
    // every boot); PCF is what actually rendered.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // M44: shadow-hygiene mode — the shadow map is redrawn only when a
    // shadow caster actually moved (see markShadowDirty + the update gate).
    // The whole hill used to re-render its shadows every frame, static
    // overview included.
    this.renderer.shadowMap.autoUpdate = false;
    // Neutral response: colours stay as painted and only the highlights roll
    // off. The filmic curve greyed the snow and washed out suits and boards.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    mount.appendChild(this.renderer.domElement);

    this.scene.fog = new THREE.Fog(SKY, 260, 2400);
    this.far.add(this.sky.mesh);
    // Two passes per frame, counted together (perfStats).
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(
      50,
      mount.clientWidth / Math.max(1, mount.clientHeight),
      0.1,
      4000,
    );

    this.scene.add(this.hemi);
    this.sun.position.set(-200, 260, 220);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    // Self-shadowing on the shallow landing slope produces checkerboard acne
    // along the mesh diagonals (the "quilting" look) without these biases.
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);

    this.scene.add(this.floods.group);
    this.scene.add(this.jumper.group, this.overlay.group, this.gusts.mesh);
    this.contactShadow.name = 'contact-shadow';
    this.contactShadow.renderOrder = 1;
    this.scene.add(this.contactShadow, this.castShadow.group, this.tracks.mesh, this.spray.mesh);
    this.ghostRig.group.visible = false; // parked until a ghost arms (M40)
    this.scene.add(this.ghostRig.group);
    window.addEventListener('resize', this.onResize);
  }

  /**
   * M41: apply fully-resolved graphics settings (tier preset + granular
   * tweaks, computed by `game/graphics.ts`). Changes are applied
   * incrementally: materials only recompile when the shadow flag flips,
   * dressing and snow only rebuild when their budgets actually move.
   */
  setGraphics(g: GraphicsSettings): void {
    const prev = this.gfx;
    this.gfx = g;
    this.markShadowDirty(); // any branch below can move or remake casters
    this.applyPixelRatio();
    if (prev.shadows !== g.shadows) {
      this.renderer.shadowMap.enabled = g.shadows;
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.Material)
          o.material.needsUpdate = true;
      });
    }
    if (prev.shadows !== g.shadows || prev.shadowMapSize !== g.shadowMapSize) {
      this.sun.shadow.mapSize.set(g.shadowMapSize, g.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (prev.envTier !== g.envTier || prev.dressingScale !== g.dressingScale) {
      this.rebuildEnvironment(); // density follows the tier; layout does not
      this.placeFloods();
    }
    if (prev.envTier !== g.envTier && this.hillGroup) {
      applySnowDetail(this.hillGroup, g.envTier);
      if (this.backdrop && this.built) {
        this.far.remove(this.backdrop.group);
        this.backdrop.dispose();
        this.backdrop = Backdrop.for(this.built, g.envTier);
        if (this.backdrop) {
          this.far.add(this.backdrop.group);
          this.backdrop.setWeather(this.weather, this.light);
        }
      }
    }
    this.sky.setQuality(g.envTier);
    if (this.ribbon) this.ribbon.visible = g.ribbon;
    if (prev.envTier !== g.envTier || prev.snow !== g.snow) {
      this.rebuildSnow(); // flake budget follows the tier too
    }
  }

  private applyPixelRatio(): void {
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(dpr, this.gfx.pixelRatioCap));
  }

  /**
   * Measured workload readout (E2E probe): what the renderer is actually
   * doing, not what the settings claim — plus the visible triangle budget,
   * which toggles change immediately and phase-independently.
   */
  gfxStats(): { pixelRatio: number; shadows: boolean; triangles: number } {
    let triangles = 0;
    for (const pass of [this.far, this.scene])
      pass.traverseVisible((o) => {
        if (o instanceof THREE.Mesh) triangles += meshTriangles(o);
      });
    return {
      pixelRatio: this.renderer.getPixelRatio(),
      shadows: this.renderer.shadowMap.enabled,
      triangles: Math.round(triangles),
    };
  }

  /**
   * M44: what the renderer ACTUALLY did last frame (hardware-independent
   * counts — safe to quote even under software rasterization) plus the
   * shadow-pass workload bound: three re-renders every visible shadow caster
   * into the light's map each frame, so caster tris are per-frame cost, not
   * scene cost.
   */
  perfStats(): {
    calls: number;
    triangles: number;
    programs: number;
    geometries: number;
    textures: number;
    shadowCasters: number;
    shadowTriangles: number;
    shadowAutoUpdate: boolean;
    shadowRedraws: number;
  } {
    let shadowCasters = 0;
    let shadowTriangles = 0;
    if (this.renderer.shadowMap.enabled) {
      this.scene.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
        shadowCasters++;
        shadowTriangles += meshTriangles(o);
      });
    }
    const info = this.renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      programs: info.programs?.length ?? 0,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      shadowCasters,
      shadowTriangles,
      // M44 hygiene invariants pinned by the perf spec: the engine must run
      // with shadow-map auto-update off and redraws driven by the dirty gate.
      shadowAutoUpdate: this.renderer.shadowMap.autoUpdate,
      shadowRedraws: this.shadowRedraws,
    };
  }

  /**
   * M44: per-object workload inventory — visible mesh triangles and counts
   * aggregated by top-level scene child (hill, environment, snowfall…), in
   * scene order. This is the hotspot map the deep-pass measured against.
   */
  sceneInventory(): { name: string; tris: number; meshes: number }[] {
    const label = (o: THREE.Object3D): string => {
      if (o === this.jumper.group) return 'jumper';
      if (o === this.ghostRig.group) return 'ghost';
      if (o === this.hillGroup) return 'hill';
      if (o === this.envGroup) return 'environment';
      if (o === this.overlay.group) return 'debug-overlay';
      if (o === this.snow) return 'snowfall';
      if (o === this.sky.mesh) return 'sky';
      if (o === this.backdrop?.group) return 'backdrop';
      return o.name || o.type;
    };
    const rows: { name: string; tris: number; meshes: number }[] = [];
    const visit = (o: THREE.Object3D, acc: { tris: number; meshes: number }): void => {
      if (!o.visible) return; // invisible subtrees cost nothing to render
      if (o instanceof THREE.Mesh) {
        acc.meshes++;
        acc.tris += meshTriangles(o);
      }
      for (const c of o.children) visit(c, acc);
    };
    for (const child of [...this.far.children, ...this.scene.children]) {
      const acc = { tris: 0, meshes: 0 };
      visit(child, acc);
      rows.push({ name: label(child), tris: Math.round(acc.tris), meshes: acc.meshes });
    }
    return rows;
  }

  /** World dressing for the current hill + settings; layout is seeded per hill. */
  private rebuildEnvironment(): void {
    if (this.envGroup) {
      this.scene.remove(this.envGroup);
      disposeGroup(this.envGroup);
      this.envGroup = null;
      this.envPlan = null;
    }
    if (!this.built || this.gfx.dressingScale <= 0) return; // dressing off
    this.envPlan = planEnvironment(this.built, this.gfx.envTier, this.gfx.dressingScale);
    this.envGroup = buildEnvironmentGroup(
      this.envPlan,
      themeOf(this.built.def.theme),
      this.gfx.envTier,
      this.pulse,
    );
    this.scene.add(this.envGroup);
  }

  /** Lamps for this hill and quality, with a halo on every mast that stands. */
  private placeFloods(): void {
    if (!this.built) return;
    const heads = (this.envPlan?.towers ?? []).map((t) => ({
      x: t.x,
      y: t.y + t.height + 1.2,
      z: t.z,
    }));
    this.floods.place(this.built, this.gfx.envTier, heads);
    this.floods.set(this.weather.flood ?? 0);
  }

  /** Glass of the venue's buildings: dark by day, lit rooms after sunset. */
  private lightWindows(): void {
    const glow = this.weather.id === 'night' ? 1.1 : this.weather.id === 'dusk' ? 0.5 : 0;
    this.hillGroup?.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name === GLOWING)
        (o.material as THREE.MeshStandardMaterial).emissiveIntensity = glow;
    });
  }

  /** Instanced dressing counts (E2E probe: the identity pass is live). */
  envStats(): { trees: number; crowd: number } {
    return {
      trees: this.envPlan?.trees.length ?? 0,
      crowd: this.envPlan?.crowd.length ?? 0,
    };
  }

  /** The stands as the microphone hears them; `flownM` is passed through. */
  audienceFor(flownM: number): { people: boolean; standsM: number; flownM: number } {
    const cam = this.camera.position;
    let d = Infinity;
    for (const st of this.envPlan?.stands ?? [])
      d = Math.min(d, Math.hypot(st.x - cam.x, st.y - cam.y, st.z - cam.z));
    return {
      people: Number.isFinite(d) && themeOf(this.built!.def.theme).crowd === 'people',
      standsM: Number.isFinite(d) ? d : 400,
      flownM,
    };
  }

  /** Snowfall state (E2E probe for M26 weather staging). */
  snowStats(): { points: number; visible: boolean; meanDist: number; inview: number } {
    const n = this.snowBase ? this.snowBase.length / 6 : 0;
    let meanDist = 0;
    let inview = 0;
    if (this.snow && this.snow.visible && this.snowPos) {
      const cam = this.camera.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const x = this.snowPos[i * 3]!;
        const y = this.snowPos[i * 3 + 1]!;
        const z = this.snowPos[i * 3 + 2]!;
        meanDist += Math.hypot(x - cam.x, y - cam.y, z - cam.z);
        v.set(x, y, z).project(this.camera);
        if (v.x > -1 && v.x < 1 && v.y > -1 && v.y < 1 && v.z > -1 && v.z < 1) inview++;
      }
      meanDist /= Math.max(1, n);
    }
    return {
      points: this.snow && this.snow.visible ? n : 0,
      visible: this.snow?.visible ?? false,
      meanDist,
      inview,
    };
  }

  setHill(built: BuiltHill): void {
    this.markShadowDirty();
    // The real land around the hill arrives a moment later on the first visit;
    // then the slopes and everything on them are built once more to meet it.
    if (!surroundingsOf(built.def.id))
      void loadSurroundings(built.def.id).then((got) => {
        if (!got) return;
        forgetTerrain(built);
        if (this.built === built) this.buildVenue(built);
      });
    this.buildVenue(built);
    this.stageHill(built);
  }

  private startGate = 0;
  private startLight: LightColor | null = null;

  /** Move the bar and the traffic light to a start gate below the top one. */
  setStartGate(gate: number): void {
    if (gate === this.startGate) return;
    this.startGate = gate;
    this.placeStart();
    this.markShadowDirty();
  }

  /** Lamp of the traffic light; null takes the light away. */
  setStartLight(color: LightColor | null): void {
    this.startLight = color;
    const g = this.hillGroup?.getObjectByName('start-light');
    if (g) setStartLamp(g, color);
  }

  private placeStart(): void {
    if (!this.built) return;
    const d = gateShift(this.built, this.startGate);
    for (const name of ['start-bar', 'start-light'])
      this.hillGroup?.getObjectByName(name)?.position.set(d.x, d.y, 0);
    this.setStartLight(this.startLight);
  }

  /** Phones take the graphics away from a page in the background. Saying so keeps the
   *  browser willing to give them back; then everything is built once more. */
  private readonly onContextLost = (e: Event): void => e.preventDefault();
  private readonly onContextRestored = (): void => {
    if (this.built) this.setHill(this.built);
  };

  /** Slopes, buildings, people, mountains: everything that stands still. */
  private buildVenue(built: BuiltHill): void {
    this.markShadowDirty();
    if (this.hillGroup) {
      this.scene.remove(this.hillGroup);
      disposeGroup(this.hillGroup);
    }
    if (this.backdrop) {
      this.far.remove(this.backdrop.group);
      this.backdrop.dispose();
    }
    if (this.windsock) {
      this.scene.remove(this.windsock.group);
      disposeGroup(this.windsock.group);
      this.windsock = null;
    }
    this.built = built;
    this.backdrop = Backdrop.for(built, this.gfx.envTier);
    if (this.backdrop) this.far.add(this.backdrop.group);
    this.rebuildEnvironment();
    this.hillGroup = buildHillGroup(built);
    applySnowDetail(this.hillGroup, this.gfx.envTier);
    this.scene.add(this.hillGroup);
    this.placeStart();
    this.spinners = this.hillGroup.getObjectsByProperty('name', SPINNER);

    // K-point windsock — visual feedback for the wind field (side of track).
    const k = built.poly.atS(built.poly.marks.kPointS);
    this.placeFloods();
    this.windsock = new Windsock(k.x, k.y, halfWidth(built, built.poly.marks.kPointS) + 2.5);
    this.scene.add(this.windsock.group);
    this.applyWeather(this.weather);
  }

  /** Clear the stage of the previous hill and point camera and sun at this one. */
  private stageHill(built: BuiltHill): void {
    this.setLeadLine(null);
    this.setTargetMarker(null); // old hill's ghost must not float over new terrain
    this.clearCorridorRibbon();
    if (this.gateLeadM !== null) this.setTakeoffGate(this.gateLeadM); // rebuilt hill, same gate
    this.jumper.reset();
    this.clearSnowMarks();
    this.overlay.clearTrail();
    // A hill swap invalidates any ghost (recorded coordinates are hill data) —
    // the engine drops ghosts on hill change; here we just clear the stage.
    this.clearGhost();

    // Fit the sun's ortho shadow volume and fog around the hill.
    const b = built.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const half = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.75 + 60;
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.hillCenter = { x: cx, y: cy };
    this.baseFogFar = Math.max(1600, half * 6);
    // Restage light/fog/snow around this hill (weather survives hill swaps).
    this.applyWeather(this.weather);

    // Opening shot: the established static overview, then the engine's rig
    // takes over from the first update tick.
    const gateS = built.poly.marks.tableEdgeS - 80;
    const gate = built.poly.atS(Math.max(0, gateS));
    const opening = cameraRig(
      'overview',
      { x: gate.x, y: gate.y + 0.9, vx: 0, vy: 0 } as Parameters<typeof cameraRig>[1],
      built,
    );
    this.smoothPos.set(opening.pos.x, opening.pos.y, opening.pos.z);
    this.smoothTarget.set(opening.target.x, opening.target.y, opening.target.z);
    this.camera.position.copy(this.smoothPos);
    this.anchorValid = false;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.introT = venueOf(built) && !still ? 0 : null;
  }

  resetVisual(): void {
    this.markShadowDirty(); // the jumper snaps back to the standing pose
    this.jumper.reset();
    this.overlay.clearTrail();
    this.clearCorridorRibbon();
    this.clearReplayTrail();
    this.clearGhost();
    this.windsock?.reset();
    this.gusts.reset();
    this.clearSnowMarks();
    this.cutNext = true;
  }

  /**
   * Replay Theater trajectory (M24): the recorded path drawn independently of
   * the live debug overlay — a violet line growing along the playback cursor.
   * Passing null (or < 2 points) hides it; the geometry persists and refills.
   */
  setReplayTrail(points: readonly { x: number; y: number }[] | null): void {
    this.paintTrail('replay', points);
  }

  clearReplayTrail(): void {
    if (this.replayTrail) this.replayTrail.visible = false;
    this.replayTrailN = 0;
  }

  /** M40: drive the phantom rig from a recorded flight view (null = off).
   *  Presentation only — the live simulation cannot see any of this. */
  setGhostView(view: SimState | null): void {
    this.ghostView = view;
    if (!view) this.ghostRig.group.visible = false;
  }

  /** Ghost flight path, drawn opposite the replay trail so both read apart. */
  setGhostTrail(points: readonly { x: number; y: number }[] | null): void {
    this.paintTrail('ghost', points);
  }

  private clearGhost(): void {
    this.ghostView = null;
    this.ghostRig.group.visible = false;
    this.ghostRig.reset();
    if (this.ghostTrail) this.ghostTrail.visible = false;
    this.ghostTrailN = 0;
  }

  private paintTrail(
    which: 'replay' | 'ghost',
    points: readonly { x: number; y: number }[] | null,
  ): void {
    const color = which === 'replay' ? 0xb07cff : 0x5fd4ff;
    const z = which === 'replay' ? -0.35 : 0.35;
    let trail = which === 'replay' ? this.replayTrail : this.ghostTrail;
    if (!points || points.length < 2) {
      if (trail) trail.visible = false;
      if (which === 'replay') this.replayTrailN = 0;
      else this.ghostTrailN = 0;
      return;
    }
    if (!trail) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(REPLAY_TRAIL_MAX * 3), 3),
      );
      geo.setDrawRange(0, 0);
      trail = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
      trail.name = `${which}-trail`;
      this.scene.add(trail);
      if (which === 'replay') this.replayTrail = trail;
      else this.ghostTrail = trail;
    }
    const attr = trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = Math.min(points.length, REPLAY_TRAIL_MAX);
    // M44: playback appends points monotonically, so only the tail is
    // rewritten — starting one point back, because the previous last point
    // was the interpolated playhead and is now the recorded snapshot. Any
    // shrink (seek back, new file) repaints from zero. Upload is restricted
    // to the changed range instead of the full 4096-point buffer.
    const lastN = which === 'replay' ? this.replayTrailN : this.ghostTrailN;
    const start = n >= lastN ? Math.max(0, lastN - 1) : 0;
    for (let i = start; i < n; i++) attr.setXYZ(i, points[i]!.x, points[i]!.y + 0.9, z);
    attr.clearUpdateRanges();
    if (n > start) attr.addUpdateRange(start * 3, (n - start) * 3);
    attr.needsUpdate = true;
    trail.geometry.setDrawRange(0, n);
    trail.visible = true;
    if (which === 'replay') this.replayTrailN = n;
    else this.ghostTrailN = n;
  }

  /**
   * Weather & time-of-day (M26): restages sky, fog, key/fill light, exposure
   * and snowfall around the current hill. Purely presentational — the
   * simulation never sees any of it; wind stays the sim's own business.
   */
  applyWeather(w: WeatherSpec): void {
    this.weather = w;
    this.markShadowDirty(); // the sun moved: every cast shadow moved with it
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(w.fogColor);
    // In front of real mountains the haze belongs to the distance (backdrop.ts).
    fog.near = (this.backdrop ? 500 : 260) * w.fogFarK;
    fog.far = (this.backdrop ? 7000 : this.baseFogFar) * w.fogFarK;
    const az = (w.sunAzimuthDeg * Math.PI) / 180;
    const el = (w.sunElevationDeg * Math.PI) / 180;
    const r = 470;
    this.sun.color.set(w.sunColor);
    this.sun.intensity = w.sunIntensity;
    this.sun.position.set(
      this.hillCenter.x + r * Math.cos(el) * Math.sin(az),
      this.hillCenter.y + r * Math.sin(el),
      r * Math.cos(el) * Math.cos(az),
    );
    this.sun.target.position.set(this.hillCenter.x, this.hillCenter.y, 0);
    this.sun.target.updateMatrixWorld();
    this.light.subVectors(this.sun.target.position, this.sun.position).normalize();
    this.sky.setWeather(w, _sunDir.copy(this.light).negate());
    this.backdrop?.setWeather(w, this.light);
    this.floods.set(w.flood ?? 0);
    this.lightWindows();
    this.hemi.color.set(w.hemiSky);
    this.hemi.groundColor.set(w.hemiGround);
    this.hemi.intensity = w.hemiIntensity;
    this.renderer.toneMappingExposure = w.exposure;
    this.rebuildSnow();
  }

  /**
   * Snowflakes live in a camera-following box (a few hundred metres of tile,
   * wrapped around the lens), seeded from the hill id — never Math.random,
   * and their drift is a pure function of elapsed weather time, so two
   * renders of one session look identical. Camera-relative placement keeps
   * flakes in frame on every one of the six cameras; cosmetic only, so the
   * determinism invariant of the sim is untouched.
   *
   * Deliberately an InstancedMesh, not THREE.Points: in headless software
   * rendering point sprites reach the GL buffer (readPixels sees them) but
   * never make it into the compositor, while this instanced path is exactly
   * what crowd, banners and trees already render through.
   */
  private rebuildSnow(): void {
    const tier = this.gfx.envTier;
    const wanted = this.gfx.snow
      ? Math.round((tier === 'high' ? 1600 : tier === 'medium' ? 900 : 350) * this.weather.snowfall)
      : 0;
    if (wanted === 0 || !this.built) {
      if (this.snow) this.snow.visible = false;
      return;
    }
    const seededFor = hashString('snow:' + this.built.def.id + ':' + String(wanted));
    if (this.snow && this.snow.userData['seed'] === seededFor) {
      this.snow.visible = true;
      return;
    }
    if (this.snow) {
      this.scene.remove(this.snow);
      this.snow.dispose();
      this.snow.geometry.dispose();
      (this.snow.material as THREE.Material).dispose();
      this.snow = null;
      this.snowBase = null;
      this.snowPos = null;
    }
    const rng = createRng(seededFor);
    const base = new Float32Array(wanted * 6);
    for (let i = 0; i < wanted; i++) {
      base[i * 6] = rng.range(0, SNOW_BOX.x);
      base[i * 6 + 1] = rng.range(0, SNOW_BOX.y);
      base[i * 6 + 2] = rng.range(0, SNOW_BOX.z);
      base[i * 6 + 3] = rng.range(4, 11); // fall speed m/s
      base[i * 6 + 4] = rng.range(0, Math.PI * 2); // sway phase
      base[i * 6 + 5] = rng.range(0.16, 0.42); // flake radius, m
    }
    const geo = new THREE.OctahedronGeometry(1, 0); // 8 tris, scaled per instance
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false, // ACES would pull pure white down to snow-albedo luminance
    });
    const mesh = new THREE.InstancedMesh(geo, mat, wanted);
    mesh.name = 'snowfall';
    mesh.frustumCulled = false; // positions roam with the camera
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.userData['seed'] = seededFor;
    // M44: seed the identity rotation/skew part once; stepSnow then writes
    // only the six floats it actually changes (scale diagonal + translation),
    // exactly what makeScale+setPosition used to produce.
    const mats = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < wanted; i++) mats[i * 16 + 15] = 1;
    this.snow = mesh;
    this.snowBase = base;
    this.snowPos = new Float32Array(wanted * 3);
    this.snowT = 0;
    this.scene.add(mesh);
    this.stepSnow(0); // place immediately so the first frame already snows
  }

  private stepSnow(dt: number): void {
    if (!this.snow || !this.snowBase || !this.snowPos) return;
    this.snowT += dt;
    const cam = this.camera.position;
    const wrap = (v: number, span: number): number => ((v % span) + span) % span;
    // M44: direct instanceMatrix writes — same numbers as the previous
    // Matrix4.makeScale(r,r,r)+setPosition path (identity base seeded at
    // build), but without a Matrix4 compose + 16-float copy per flake.
    const arr = this.snow.instanceMatrix.array as Float32Array;
    const n = this.snowBase.length / 6;
    for (let i = 0; i < n; i++) {
      const x0 = this.snowBase[i * 6]!;
      const y0 = this.snowBase[i * 6 + 1]!;
      const z0 = this.snowBase[i * 6 + 2]!;
      const fall = this.snowBase[i * 6 + 3]! * this.snowT;
      const phase = this.snowBase[i * 6 + 4]!;
      const r = this.snowBase[i * 6 + 5]!;
      const sway = Math.sin(this.snowT * 0.9 + phase);
      // wrap() lands in [0, span), so centre the box on the camera by
      // subtracting the half-span AFTER wrapping, not before.
      const px = cam.x + wrap(x0 + sway * 2.5, SNOW_BOX.x) - SNOW_BOX.x / 2;
      const py = cam.y + wrap(y0 - fall, SNOW_BOX.y) - SNOW_BOX.y / 2;
      const pz =
        cam.z + wrap(z0 + Math.cos(this.snowT * 0.6 + phase) * 1.8, SNOW_BOX.z) - SNOW_BOX.z / 2;
      this.snowPos[i * 3] = px;
      this.snowPos[i * 3 + 1] = py;
      this.snowPos[i * 3 + 2] = pz;
      const o = i * 16;
      arr[o] = r;
      arr[o + 5] = r;
      arr[o + 10] = r;
      arr[o + 12] = px;
      arr[o + 13] = py;
      arr[o + 14] = pz;
    }
    this.snow.instanceMatrix.needsUpdate = true;
  }
  /**
   * Corridor ribbon (M17): the style corridor made visible in the world — a
   * translucent band between the lift-side and stall-side ride lines with a
   * bright racing line through it, drawn where a quiet, fully open flight
   * riding the corridor would carry. The mouse-steered corridor reads as
   * "keep the skis inside the ribbon", not as instrument watching.
   */
  setCorridorRibbon(paths: {
    center: { points: { x: number; y: number }[] };
    low: { points: { x: number; y: number }[] };
    high: { points: { x: number; y: number }[] };
  }): void {
    this.clearCorridorRibbon();
    const { center, low, high } = paths;
    if (center.points.length < 2) return;
    const group = new THREE.Group();
    const v = (p: { x: number; y: number }) => new THREE.Vector3(p.x, p.y, 0);
    const line = (
      pts: { x: number; y: number }[],
      color: number,
      opacity: number,
    ): THREE.LineBasicMaterial => {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map(v));
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      group.add(new THREE.Line(geo, mat));
      return mat;
    };
    line(low.points, 0x2fae66, 0.55);
    line(high.points, 0x2fae66, 0.55);
    const centerMat = line(center.points, 0x57e38f, 0.95);
    // Translucent fill between the edges (quad strip, both camera sides).
    const n = Math.min(low.points.length, high.points.length);
    const pos: number[] = [];
    for (let i = 0; i + 1 < n; i++) {
      const a = low.points[i]!;
      const b = low.points[i + 1]!;
      const c = high.points[i + 1]!;
      const d = high.points[i]!;
      pos.push(a.x, a.y, 0, b.x, b.y, 0, c.x, c.y, 0, a.x, a.y, 0, c.x, c.y, 0, d.x, d.y, 0);
    }
    const fillGeo = new THREE.BufferGeometry();
    fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x35d07a,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(fillGeo, fillMat));
    group.visible = this.gfx.ribbon;
    this.ribbon = group;
    this.scene.add(group);
    this.ribbonFillMat = fillMat;
    this.ribbonCenterMat = centerMat;
  }

  /**
   * In-band feedback pulse (M18): while the jumper's attitude rides inside
   * the corridor the ribbon breathes brighter — confirmation you can read in
   * the world, not on a gauge.
   */
  setRibbonActive(active: boolean): void {
    this.ribbonActive = active;
  }

  clearCorridorRibbon(): void {
    if (!this.ribbon) return;
    this.scene.remove(this.ribbon);
    disposeGroup(this.ribbon);
    this.ribbon = null;
    this.ribbonFillMat = null;
    this.ribbonCenterMat = null;
    this.ribbonActive = false;
  }

  /**
   * Training ghost: a bright band across the landing hill at `distanceM`
   * from the table edge (null removes it). Purely visual drill guidance.
   */
  setTargetMarker(distanceM: number | null): void {
    if (this.targetMarker) {
      this.scene.remove(this.targetMarker);
      this.targetMarker.geometry.dispose();
      (this.targetMarker.material as THREE.Material).dispose();
      this.targetMarker = null;
    }
    if (!this.built || distanceM === null) return;
    const built = this.built;
    const edgeS = built.poly.marks.tableEdgeS;
    const s0 = edgeS + distanceM;
    if (s0 > built.poly.marks.endS) return;
    const pts: number[] = [];
    for (let s = s0 - 0.8; s <= s0 + 0.8; s += 0.4) {
      const p = built.poly.atS(s);
      const hw = halfWidth(built, s);
      pts.push(p.x, p.y + 0.12, -hw, p.x, p.y + 0.12, hw);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xff7f27, transparent: true, opacity: 0.85 });
    this.targetMarker = new THREE.LineSegments(geo, mat);
    this.scene.add(this.targetMarker);
  }

  private leadLine: THREE.Mesh | null = null;

  /** The line to beat: a bright band across the slope where the lead begins. */
  setLeadLine(distanceM: number | null): void {
    if (this.leadLine) {
      this.scene.remove(this.leadLine);
      this.leadLine.geometry.dispose();
      (this.leadLine.material as THREE.Material).dispose();
      this.leadLine = null;
    }
    if (!this.built || distanceM === null) return;
    const poly = this.built.poly;
    const s0 = poly.marks.tableEdgeS + distanceM;
    if (s0 > poly.marks.endS - 1) return;
    const pos: number[] = [];
    const a = poly.atS(s0 - 0.25);
    const b = poly.atS(s0 + 0.25);
    const hw = halfWidth(this.built, s0);
    for (const p of [a, b]) pos.push(p.x, p.y + 0.06, -hw, p.x, p.y + 0.06, hw);
    // A short upright edge, so that the line is seen from low cameras too.
    for (const lift of [0.06, 0.34]) pos.push(b.x, b.y + lift, -hw, b.x, b.y + lift, hw);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7]);
    this.leadLine = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        color: 0xc6ff3d,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    this.leadLine.name = 'lead-line';
    this.leadLine.renderOrder = 3;
    this.scene.add(this.leadLine);
  }

  /** The next frame is a cut: no dolly from the camera before. */
  cut(): void {
    this.cutNext = true;
  }

  /** Kick for a takeoff push — a subtle pop so flight "starts" physically. */
  takeoffKick(quality: number): void {
    this.fovKick = 2 + quality * 1.5;
  }

  private clearSnowMarks(): void {
    this.tracks.clear();
    this.spray.clear();
    this.landingPuff = null;
  }

  /** Seconds into the opening flight; null when none is due or running. */
  private introT: number | null = null;

  /** The opening flight is on; the HUD makes room for it. */
  get introRunning(): boolean {
    return this.introT !== null && this.introT > 0;
  }

  /** Cut the opening flight short. */
  skipIntro(): void {
    if (this.introT !== null && this.introT > 0) this.cutNext = true;
    this.introT = null;
  }

  private previewOn = false;
  private previewT = 0;

  /** Turntable for the look editor: the jumper stands in the run-out. */
  setJumperPreview(on: boolean): void {
    if (on === this.previewOn) return;
    this.previewOn = on;
    this.previewT = 0;
    this.cutNext = true;
  }

  /** Dress the jumper everybody watches. */
  setJumperLook(look: JumperLook): void {
    this.jumper.setLook(look);
  }

  setJumperBib(number: number | null, nation: string): void {
    this.jumper.setBib(number, nation);
  }

  /** The crowd reacts to a jump: 0 nothing … 1 everybody on their feet. */
  cheer(level: number): void {
    this.cheerLevel = Math.min(1, Math.max(0, level));
    this.cheerAgeS = 0;
  }

  /** Kick for landing impact, scaled by the slope-normal speed. */
  landingKick(normalMs: number, rough: boolean): void {
    const str = Math.min(1, normalMs / 6);
    if (this.gfx.envTier !== 'low')
      this.landingPuff = { n: rough ? 160 : 60 + str * 60, power: 2 + str * 2.5 };
    this.dipDur = rough ? 0.9 : 0.6;
    this.dipT = 0;
    this.dipAmp = 0.12 + str * 0.25;
    this.fovKick = -1.5 - str * 1.5;
  }

  /**
   * Takeoff gate: the one readable timing reference on the inrun — a bright
   * blue line with posts exactly where the release should happen for the
   * active profile. Brightens as the jumper approaches it.
   */
  setTakeoffGate(leadM: number): void {
    this.gateLeadM = leadM;
    if (this.gate) {
      this.scene.remove(this.gate);
      disposeGroup(this.gate);
      this.gate = null;
      this.gateS = null;
      this.gateMats = [];
    }
    if (!this.built) return;
    const built = this.built;
    const s = built.poly.marks.tableEdgeS - leadM;
    const p = built.poly.atS(s);
    const hw = halfWidth(built, s);
    const gate = new THREE.Group();
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.1, 2 * hw),
      new THREE.MeshBasicMaterial({ color: 0x1f6fff }),
    );
    bar.position.set(p.x, p.y + 0.14, 0);
    bar.rotation.z = p.angleRad;
    gate.add(bar);
    const postMat = new THREE.MeshBasicMaterial({ color: 0x79aaff });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 0.25), postMat);
      post.position.set(p.x, p.y + 1.2, side * (hw + 0.5));
      gate.add(post);
    }
    this.scene.add(gate);
    this.gate = gate;
    this.gateS = s;
    this.gateBright = 1;
    this.gateMats = [
      { mat: bar.material as THREE.MeshBasicMaterial, base: new THREE.Color(0x1f6fff) },
      { mat: postMat, base: new THREE.Color(0x79aaff) },
    ];
  }

  /** The gust about to reach the jumper (m/s, + = headwind); 0 = none. */
  setGust(ms: number): void {
    this.gustMs = ms;
  }

  /** Where a point of the jump plane sits on screen, 0..1 from the top left. */
  screenOf(x: number, y: number): { x: number; y: number } {
    const v = this.screenV.set(x, y, 0).project(this.camera);
    return { x: 0.5 + v.x / 2, y: 0.5 - v.y / 2 };
  }

  /** Gate proximity pulse — legs-up cue just before the release point. */
  private updateGatePulse(view: SimState, dt: number): void {
    if (this.gateS === null) return;
    const near =
      view.phase === 'inrun' && view.trackS > this.gateS - 8 && view.trackS < this.gateS + 2;
    const approach = Math.min(1, Math.max(0, (2 + (this.gateS - view.trackS)) / 8));
    const target = near ? 1 + 1.6 * approach : 1;
    this.gateBright += (target - this.gateBright) * Math.min(1, dt * 12);
    for (const g of this.gateMats) g.mat.color.copy(g.base).multiplyScalar(this.gateBright);
  }

  update(
    view: SimState,
    dt: number,
    cameraMode: AirMode,
    overlayOn: boolean,
    wind: WindSample,
  ): void {
    if (!this.built) return;
    // M44: redraw shadows at phase edges (pose snaps) and camera switches
    // (cockpit hides the torso+head, which are shadow casters).
    if (view.phase !== this.lastPhase || cameraMode !== this.lastCameraMode) this.markShadowDirty();
    this.lastPhase = view.phase;
    this.lastCameraMode = cameraMode;
    if (this.ribbon && this.ribbonFillMat && this.ribbonCenterMat) {
      // In-band breathing pulse (M18): fast attack, gentle release.
      const k = 1 - Math.pow(0.5, Math.max(dt, 1e-4) / 0.15);
      this.ribbonFillMat.opacity +=
        ((this.ribbonActive ? 0.2 : 0.1) - this.ribbonFillMat.opacity) * k;
      this.ribbonCenterMat.opacity +=
        ((this.ribbonActive ? 1 : 0.95) - this.ribbonCenterMat.opacity) * k;
    }
    const poly = this.built.poly;
    const xMax = poly.xs[poly.pointCount - 1]!;
    const clampedX = THREE.MathUtils.clamp(view.x, poly.xs[0]!, xMax);
    const surf = poly.atX(clampedX);

    let stage: { x: number; y: number; angleRad: number } | null = null;
    if (this.previewOn) {
      const p = poly.atS(Math.min(poly.marks.endS - 6, poly.marks.outrunFlatS + 12));
      stage = { x: p.x, y: p.y, angleRad: p.angleRad };
      this.previewT += dt;
      this.jumper.showOff(p.x, p.y, 0.6 - this.previewT * 0.55);
    } else this.jumper.update(view, surf.angleRad, dt);
    // Contact shadow straight below the jumper, lying on the slope.
    {
      const sx = stage ? stage.x : THREE.MathUtils.clamp(view.x, poly.xs[0]!, xMax);
      const under = poly.atX(sx);
      const h = stage ? 0 : Math.max(0, view.y - under.y);
      const cs = contactShadowFor(h);
      this.contactShadow.position.set(sx, under.y + 0.03, 0);
      this.contactShadow.rotation.set(0, 0, under.angleRad);
      this.contactShadow.scale.set(cs.len, 1, cs.wid);
      this.castShadow.update(
        { x: sx, y: under.y, angleRad: under.angleRad },
        h,
        this.floods.on ? this.floods.direction(sx, view.y, _lamp) : this.light,
        this.gfx.shadows ? Math.max(this.sun.intensity, this.weather.flood ?? 0) : 0,
      );
      // On the snow the cast shadow does the work; the blob is the height cue.
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity =
        cs.opacity * (this.castShadow.group.visible ? 0.45 + 0.55 * Math.min(1, h / 3) : 1);
      const at = { x: sx, y: under.y, angleRad: under.angleRad };
      if (this.gfx.envTier !== 'low' && !stage) {
        if (this.landingPuff) {
          this.spray.burst(at, this.landingPuff.n, view.speed, this.landingPuff.power);
          this.landingPuff = null;
        }
        this.spray.update(at, sprayRate(view.phase, view.speed, view.crashed), view.speed, dt);
        if (view.phase === 'outrun') this.tracks.extend(at, view.crashed ? 0.3 : 0.12);
      }
    }
    // Ghost phantom (M40): posed from the recorded view, on the same hill
    // geometry, beside the live jumper. Camera keeps following YOU.
    if (this.ghostView) {
      const gx = THREE.MathUtils.clamp(this.ghostView.x, poly.xs[0]!, xMax);
      this.ghostRig.group.visible = true;
      this.ghostRig.update(this.ghostView, poly.atX(gx).angleRad, dt);
    }
    this.updateGatePulse(view, dt);
    this.pulse.uTime.value = (this.pulse.uTime.value + Math.min(0.1, dt)) % 3600;
    this.cheerAgeS += dt;
    this.pulse.uCheer.value = this.cheerLevel * cheerEnvelope(this.cheerAgeS);
    let rig = stage ? previewRig(stage) : cameraRig(cameraMode, view, this.built);
    if (this.introT !== null) {
      if (stage || !onStartBar(view) || cameraMode === 'overview') this.skipIntro();
      else if (this.backdrop) {
        // Slow frames must not swallow the flight: it waits for the picture.
        this.introT += Math.min(dt, 0.1);
        rig = introRig(this.introT / INTRO_S, view, this.built, introFocus(this.built));
        this.cutNext = true; // the path is smooth by itself, no damping on top
        if (this.introT >= INTRO_S) this.introT = null;
      }
    }
    this.jumper.setFirstPerson(rig.firstPerson);
    this.windsock?.setWind(wind.alongMs, wind.verticalMs, dt);
    for (const r of this.spinners) r.rotation.z -= dt * (0.7 + 0.55 * wind.alongMs);
    this.gusts.update(view.x, view.y, view.phase === 'flight' ? this.gustMs : 0, dt);

    this.desiredPos.set(rig.pos.x, rig.pos.y, rig.pos.z);
    this.desiredTarget.set(rig.target.x, rig.target.y, rig.target.z);
    // Action rigs stretch with speed (pure helper); broadcast/overview keep
    // their tuned lenses. fovKick adds the takeoff/landing punch on top.
    this.fovKick *= Math.exp(-dt * 7);
    const fovStretch =
      cameraMode === 'chase' || cameraMode === 'cockpit' ? speedFovK(view.speed) : 0;
    this.fovTarget = rig.fov + fovStretch + this.fovKick;
    // A new attempt starts on the bar at the top of the hill: cut there
    // instead of dragging the camera back up through the landing slope.
    if (this.cutNext) {
      this.cutNext = false;
      this.anchorValid = false;
      this.smoothPos.copy(this.desiredPos);
      this.smoothTarget.copy(this.desiredTarget);
    }
    const a = 1 - Math.exp(-rig.k * dt);
    // WP8: follow rigs are carried with the jumper before damping, so the
    // damping softens re-framing only and the athlete sits where the rig
    // frames them instead of trailing v/k metres ahead (camera.ts). A jump
    // of the anchor (restart, theater seek) is a cut, not a dolly: no carry.
    let carry: { x: number; y: number; z: number } | null = null;
    if (this.anchorValid && !stage && ridesWithJumper(cameraMode)) {
      const cx = view.x - this.prevAnchor.x;
      const cy = view.y - this.prevAnchor.y;
      if (cx * cx + cy * cy < 30 * 30) carry = { x: cx, y: cy, z: 0 };
    }
    this.prevAnchor.set(view.x, view.y, 0);
    this.anchorValid = true;
    const np = followStep(this.smoothPos, this.desiredPos, carry, rig.k, dt);
    const nt = followStep(this.smoothTarget, this.desiredTarget, carry, rig.k, dt);
    this.smoothPos.set(np.x, np.y, np.z);
    this.smoothTarget.set(nt.x, nt.y, nt.z);
    this.camera.position.copy(this.smoothPos);
    // Touchdown: the camera gives way once and comes back up. Applied after
    // the rig smoothing, which would otherwise swallow it.
    if (this.dipT < this.dipDur) {
      this.dipT = Math.min(this.dipDur, this.dipT + dt);
      const dy = this.dipAmp * impactDip(this.dipT / this.dipDur);
      this.camera.position.y -= dy;
      this.lookV.copy(this.smoothTarget);
      this.lookV.y -= dy;
      this.camera.lookAt(this.lookV);
    } else {
      this.camera.lookAt(this.smoothTarget);
    }
    if (Math.abs(this.camera.fov - this.fovTarget) > 0.01) {
      this.camera.fov += (this.fovTarget - this.camera.fov) * Math.min(1, a);
      this.camera.updateProjectionMatrix();
    }

    this.sky.tick(this.pulse.uTime.value);
    this.overlay.update(view, surf.y, overlayOn);
    this.recorder?.seg('snow');
    if (this.snow && this.snow.visible) this.stepSnow(dt);
    // M44 shadow gate, Phase 7: nothing that moves casts into the sun map any
    // more (the jumper and the ghost draw contact shadows; the hill-sized map
    // was ~0.7 m per texel and never showed them), so the map redraws only
    // after a scene mutation flagged it dirty — weather, hill, graphics,
    // phase edges — never per moving frame.
    if (this.renderer.shadowMap.enabled && this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowRedraws++;
    }
    this.shadowDirty = false;
    this.recorder?.seg('render');
    this.renderFrame();
  }

  /** The far land and the sky, then the venue in front of them. */
  private renderFrame(): void {
    const c = this.camera;
    const f = this.farCamera;
    f.position.copy(c.position);
    f.quaternion.copy(c.quaternion);
    if (f.fov !== c.fov || f.aspect !== c.aspect) {
      f.fov = c.fov;
      f.aspect = c.aspect;
      f.updateProjectionMatrix();
    }
    this.sky.mesh.position.copy(c.position);
    const r = this.renderer;
    r.info.reset();
    r.clear();
    // The shadow map belongs to the venue; the far pass must not touch it.
    const redraw = r.shadowMap.needsUpdate;
    r.shadowMap.needsUpdate = false;
    r.render(this.far, f);
    r.shadowMap.needsUpdate = redraw;
    r.clearDepth();
    r.render(this.scene, c);
  }

  /** Append recorded telemetry frames to the overlay trail. */
  extendTrail(frames: Parameters<DebugOverlay['extendTrail']>[0], start: number): void {
    this.overlay.extendTrail(frames, start);
  }

  private resize(): void {
    const w = this.mount.clientWidth;
    const h = Math.max(1, this.mount.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.applyPixelRatio(); // DPR can move with zoom or monitor changes (M41)
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.overlay.dispose();
    if (this.hillGroup) disposeGroup(this.hillGroup);
    if (this.snow) {
      this.snow.dispose();
      this.snow.geometry.dispose();
      (this.snow.material as THREE.Material).dispose();
      this.snow = null;
    }
    this.sky.dispose();
    this.backdrop?.dispose();
    this.castShadow.dispose();
    this.tracks.dispose();
    this.spray.dispose();
    disposeGroup(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }
}
