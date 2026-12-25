import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BikeAudioEngine } from './audio';
import { BIKES, computeEffectiveBikeStats, getBikeById, getDefaultCustomization } from './data/bikes';
import {
  LANDMARKS,
  MISSIONS,
  RAMPS,
  REGIONS,
  WORLD_HALF_SIZE,
  getRegionAt,
  getSurfaceHeight,
  getTerrainHeight,
} from './data/world';
import { buildMotorcycleRig, type BuiltBikeRig } from './models/bikeBuilder';
import { buildTrafficVehicle, type BuiltTrafficVehicle, type TrafficVehicleKind } from './models/vehicleBuilder';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  BikeCustomization,
  BikeUpgradeLevels,
  CameraMode,
  CheckpointDef,
  GameModeId,
  GameScreen,
  GameSettings,
  HudSnapshot,
  MissionDef,
  MultiplayerLobbyState,
  RaceResultSummary,
  RadarEntity,
  RegionId,
} from './types';
import { buildOpenWorld, type BuiltWorld } from './worldBuilder';

interface TrafficUnit {
  built: BuiltTrafficVehicle;
  kind: TrafficVehicleKind;
  axis: 'x' | 'z' | 'diag';
  laneCoord: number;
  dir: 1 | -1;
  pos: number;
  minPos: number;
  maxPos: number;
  speed: number;
  baseSpeed: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  nearMissedCooldown: number;
}

interface PoliceUnit {
  built: BuiltTrafficVehicle;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  sirenTimer: number;
}

interface RivalUnit {
  name: string;
  rig: BuiltBikeRig;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  cpIdx: number;
  lap: number;
  finished: boolean;
  finishTime: number;
  skill: number;
}

interface RemotePeer {
  id: string;
  bikeId: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  lastSeen: number;
  rig: BuiltBikeRig;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'dust' | 'smoke' | 'spark';
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
  wheelie: boolean;
  horn: boolean;
  interact: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onResult: (result: RaceResultSummary) => void;
  onGarageTrigger: () => void;
  onStatsTick: (distKm: number, topSpeedKmh: number, stuntInc: number, wheelieSec: number, jumpM: number, nearMissInc: number, coinsDelta: number, xpDelta: number, dt: number) => void;
  onBanner: (text: string) => void;
}

// Reusable math objects (zero GC in loop)
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fillLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private textures: ProceduralTextureSet;
  private world: BuiltWorld;
  private audio = new BikeAudioEngine();
  private isSoftwareGl: boolean;
  private callbacks: EngineCallbacks;

  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private disposed = false;

  // Game screen & mode state
  private screen: GameScreen = 'title';
  private settings: GameSettings;
  private activeMode: GameModeId = 'freeroam';
  private activeMission: MissionDef = MISSIONS[0];

  // Player motorcycle rig & stats
  private bikeId: string;
  private upgrades: BikeUpgradeLevels;
  private customization: BikeCustomization;
  private playerRig: BuiltBikeRig;

  // Player physics state
  private px = 0;
  private py = 0;
  private pz = 68;
  private pHeading = 0; // 0 faces -Z
  private pSpeed = 0; // m/s signed
  private pVy = 0;
  private pLateralVel = 0;
  private pRoll = 0;
  private pPitch = 0;
  private pWheelie = 0;
  private pSteer = 0;
  private pWheelAngle = 0;
  private pSuspY = 0;
  private pSuspVy = 0;
  private pAirborne = false;
  private pAirStartX = 0;
  private pAirStartZ = 0;
  private pAirTime = 0;
  private pWheelieTime = 0;
  private pDriftTime = 0;
  private pNitro = 100;
  private pFuel = 100;
  private pHealth = 100;
  private pShake = 0;

  // Garage showroom turntable
  private garageStage: THREE.Group;
  private garageTurntableAngle = 0.55;
  private garageUserDragging = false;
  private garageLastPointerX = 0;

  // Mission / Race state
  private missionTimer = 0;
  private missionElapsed = 0;
  private score = 0;
  private combo = 1;
  private comboTimer = 0;
  private checkpointIdx = 0;
  private lap = 1;
  private totalLaps = 1;
  private deliveryStage = 0; // 0 = pickup, 1..n = dropoffs
  private activeStuntLabel = '';
  private activeStuntPoints = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;
  private lastRegion: RegionId = 'city';
  private wantedLevel = 0;
  private escapeTimer = 0;
  private collisionCooldown = 0;
  private interactCooldown = 0;
  private statsAccumDist = 0;
  private statsAccumTime = 0;

  // Dynamic beacons (checkpoint ring / vertical light pillar)
  private activeBeaconMesh: THREE.Group | null = null;
  private checkpointList: CheckpointDef[] = [];

  // Traffic, Police, Rivals
  private traffic: TrafficUnit[] = [];
  private police: PoliceUnit[] = [];
  private rivals: RivalUnit[] = [];
  private signalState: 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow' = 'ns_green';

  // Local BroadcastChannel multiplayer
  private mpChannel: BroadcastChannel | null = null;
  private mpPeerId = `rider_${Math.random().toString(36).slice(2, 8)}`;
  private mpLobby: MultiplayerLobbyState = { roomCode: 'INDIA-OPEN', difficulty: 'Medium', trackId: 'multiplayer_1', connectedPeers: 1 };
  private remotePeers = new Map<string, RemotePeer>();
  private mpBroadcastTimer = 0;

  // Weather & particles
  private rainPoints: THREE.Points;
  private rainGeo: THREE.BufferGeometry;
  private particlePoints: THREE.Points;
  private particleGeo: THREE.BufferGeometry;
  private particles: Particle[] = [];
  private readonly maxParticles = 140;

  // Input state
  private keyInput: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
    wheelie: false,
    horn: false,
    interact: false,
  };
  private touchInput: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
    wheelie: false,
    horn: false,
    interact: false,
  };
  private input: InputState = { ...this.keyInput };

  // Pre-allocated camera position for title sweep
  private camInitDone = false;

  constructor(
    container: HTMLElement,
    initialBikeId: string,
    initialUpgrades: BikeUpgradeLevels,
    initialCustomization: BikeCustomization,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.bikeId = initialBikeId;
    this.upgrades = { ...initialUpgrades };
    this.customization = { ...initialCustomization };
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Scene & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7ca8c9');
    this.fog = new THREE.FogExp2('#96bad4', 0.0018);
    this.scene.fog = this.fog;

    // Studio IBL reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      1400
    );

    // Balanced Lighting Rig
    this.hemiLight = new THREE.HemisphereLight('#a8d0f0', '#5a4e3c', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff1d0', 2.0);
    this.sunLight.position.set(120, 140, 80);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.applyQualityPixelRatio();

    this.fillLight = new THREE.DirectionalLight('#9ec5fe', 0.55);
    this.fillLight.position.set(-80, 50, -90);
    this.scene.add(this.fillLight);

    // Procedural Textures & World
    this.textures = createProceduralTextures(this.renderer);
    this.world = buildOpenWorld(this.textures);
    this.scene.add(this.world.root);

    // Garage Showroom Stage (elevated studio platform at x=-500, z=500 so it's isolated & crisp)
    this.garageStage = this.buildGarageStage();
    this.garageStage.position.set(-500, 120, 500);
    this.garageStage.visible = false;
    this.scene.add(this.garageStage);

    // Player Bike
    const spec = getBikeById(this.bikeId);
    this.playerRig = buildMotorcycleRig(spec, this.customization, this.textures.contactShadow, { isPlayer: true });
    this.scene.add(this.playerRig.root);
    this.audio.setEngineType(spec.engineType);
    this.audio.setSettings(this.settings.volume, this.settings.muted);

    // Traffic Fleet (Autos, Cars, Taxis, Buses, Trucks)
    this.spawnTrafficFleet();

    // Rain particle system
    const rainCount = 950;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 90;
      rainPos[i * 3 + 1] = Math.random() * 45;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbe8ff,
      size: 0.32,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);

    // Dynamic FX Particle system (dust / drift smoke / sparks)
    const pArr = new Float32Array(this.maxParticles * 3);
    const pCol = new Float32Array(this.maxParticles * 3);
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    this.particleGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.9,
      vertexColors: true,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, pMat);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    // Events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // safe fallback
      }
    }

    this.applyAtmosphere();
    this.resetBikeAt(0, 68, 0);
    this.setupBroadcastChannel();

    this.lastTime = performance.now();
    this.loop();
  }

  private buildGarageStage(): THREE.Group {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9, 0.5, 48),
      new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.28, metalness: 0.65 })
    );
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    g.add(floor);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.1, 0.06, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    g.add(ring);

    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(11, 11, 8, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0f141c, roughness: 0.75, side: THREE.BackSide })
    );
    backdrop.position.y = 3.8;
    g.add(backdrop);

    const gLight1 = new THREE.PointLight(0xffffff, 65, 28, 1.5);
    gLight1.position.set(4, 5, 4);
    g.add(gLight1);
    const gLight2 = new THREE.PointLight(0xf59e0b, 35, 24, 1.5);
    gLight2.position.set(-4, 3, -3);
    g.add(gLight2);
    return g;
  }

  private setupBroadcastChannel(): void {
    try {
      if (typeof BroadcastChannel === 'undefined') return;
      this.mpChannel = new BroadcastChannel('indian_bike_rider_mp_v1');
      this.mpChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.id === this.mpPeerId || msg.roomCode !== this.mpLobby.roomCode) return;
        if (msg.type === 'state' && this.activeMode === 'multiplayer') {
          let peer = this.remotePeers.get(msg.id);
          if (!peer) {
            const spec = getBikeById(msg.bikeId || 'r15_v4');
            const rig = buildMotorcycleRig(spec, getDefaultCustomization(spec), this.textures.contactShadow, { isPlayer: false });
            this.scene.add(rig.root);
            peer = { id: msg.id, bikeId: spec.id, x: msg.x, y: msg.y, z: msg.z, heading: msg.heading, speed: msg.speed, lastSeen: performance.now(), rig };
            this.remotePeers.set(msg.id, peer);
          }
          peer.x = msg.x;
          peer.y = msg.y;
          peer.z = msg.z;
          peer.heading = msg.heading;
          peer.speed = msg.speed;
          peer.lastSeen = performance.now();
        }
      };
    } catch {
      this.mpChannel = null;
    }
  }

  private spawnTrafficFleet(): void {
    const specs: Array<{ kind: TrafficVehicleKind; axis: 'x' | 'z' | 'diag'; lane: number; dir: 1 | -1; pos: number; min: number; max: number; speed: number }> = [
      // NH-44 Northbound & Southbound
      { kind: 'truck', axis: 'z', lane: 6.5, dir: -1, pos: -40, min: -580, max: 360, speed: 12 },
      { kind: 'bus', axis: 'z', lane: 6.5, dir: -1, pos: -220, min: -580, max: 360, speed: 14 },
      { kind: 'car', axis: 'z', lane: 3.2, dir: -1, pos: -340, min: -580, max: 360, speed: 19 },
      { kind: 'auto', axis: 'z', lane: 9.2, dir: -1, pos: 80, min: -160, max: 160, speed: 10 },
      { kind: 'taxi', axis: 'z', lane: -3.2, dir: 1, pos: -460, min: -580, max: 360, speed: 18 },
      { kind: 'truck', axis: 'z', lane: -6.8, dir: 1, pos: -190, min: -580, max: 360, speed: 11.5 },
      { kind: 'bus', axis: 'z', lane: -6.8, dir: 1, pos: 30, min: -580, max: 360, speed: 13.5 },
      { kind: 'car', axis: 'z', lane: -3.2, dir: 1, pos: -110, min: -580, max: 360, speed: 20 },
      { kind: 'auto', axis: 'z', lane: -9.2, dir: 1, pos: 15, min: -160, max: 160, speed: 9.5 },
      // East-West City & Village roads
      { kind: 'auto', axis: 'x', lane: -3.5, dir: 1, pos: -45, min: -140, max: 460, speed: 9.5 },
      { kind: 'car', axis: 'x', lane: -3.5, dir: 1, pos: 80, min: -140, max: 460, speed: 15 },
      { kind: 'bus', axis: 'x', lane: 3.5, dir: -1, pos: 290, min: -140, max: 460, speed: 12 },
      { kind: 'taxi', axis: 'x', lane: 3.5, dir: -1, pos: 40, min: -140, max: 140, speed: 13 },
      { kind: 'truck', axis: 'x', lane: -113.5, dir: 1, pos: -50, min: -140, max: 140, speed: 11 },
      { kind: 'car', axis: 'x', lane: 106.5, dir: -1, pos: 60, min: -140, max: 140, speed: 14 },
      // Side city avenues
      { kind: 'auto', axis: 'z', lane: 113.2, dir: -1, pos: 45, min: -140, max: 140, speed: 10 },
      { kind: 'car', axis: 'z', lane: 106.8, dir: 1, pos: -45, min: -140, max: 140, speed: 14 },
      // Desert diagonal highway
      { kind: 'truck', axis: 'diag', lane: 4, dir: 1, pos: 140, min: 90, max: 420, speed: 12.5 },
      { kind: 'car', axis: 'diag', lane: -4, dir: -1, pos: 310, min: 90, max: 420, speed: 17 },
      { kind: 'bus', axis: 'diag', lane: 4, dir: 1, pos: 260, min: 90, max: 420, speed: 13 },
    ];

    for (const s of specs) {
      const built = buildTrafficVehicle(s.kind, this.textures.truckBackSign, this.textures.contactShadow);
      this.scene.add(built.group);
      this.traffic.push({
        built,
        kind: s.kind,
        axis: s.axis,
        laneCoord: s.lane,
        dir: s.dir,
        pos: s.pos,
        minPos: s.min,
        maxPos: s.max,
        speed: s.speed,
        baseSpeed: s.speed,
        x: 0,
        y: 0,
        z: 0,
        heading: 0,
        nearMissedCooldown: 0,
      });
    }
  }

  private clearMissionEntities(): void {
    for (const r of this.rivals) {
      this.scene.remove(r.rig.root);
      r.rig.dispose();
    }
    this.rivals = [];
    for (const p of this.police) {
      this.scene.remove(p.built.group);
    }
    this.police = [];
    this.clearBeacon();
  }

  private clearBeacon(): void {
    if (this.activeBeaconMesh) {
      this.world.beaconGroup.remove(this.activeBeaconMesh);
      this.activeBeaconMesh = null;
    }
  }

  private showBeacon(x: number, z: number, colorHex: string, radius = 10): void {
    this.clearBeacon();
    const g = new THREE.Group();
    const y = getSurfaceHeight(x, z, this.py).height;
    g.position.set(x, y, z);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.72, radius, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.75, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.25;
    g.add(ring);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.35, radius * 0.55, 58, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    pillar.position.y = 29;
    g.add(pillar);

    this.activeBeaconMesh = g;
    this.world.beaconGroup.add(g);
  }

  // --- PUBLIC API CALLED FROM REACT ---
  public setScreen(screen: GameScreen): void {
    const prev = this.screen;
    this.screen = screen;
    this.audio.unlock();

    if (screen === 'garage') {
      this.garageStage.visible = true;
      this.playerRig.root.position.set(-500, 120.02, 500);
      this.playerRig.leanGroup.rotation.set(0, 0, 0);
      this.playerRig.chassisGroup.position.set(0, 0, 0);
      this.playerRig.frontFork.rotation.y = 0.16;
      this.playerRig.setLightsIntensity(0.42, false, false);
      this.fog.density = 0.0002;
    } else if (prev === 'garage') {
      this.garageStage.visible = false;
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pHeading;
      this.applyAtmosphere();
    }

    if (screen === 'playing') {
      this.audio.unlock();
      this.lastTime = performance.now();
    }
  }

  public startMission(mission: MissionDef, lobby?: MultiplayerLobbyState): void {
    this.audio.unlock();
    this.clearMissionEntities();
    this.activeMission = mission;
    this.activeMode = mission.mode;
    if (lobby) this.mpLobby = lobby;

    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.missionElapsed = 0;
    this.missionTimer = mission.timeLimitSec ?? 0;
    this.checkpointIdx = 0;
    this.lap = 1;
    this.totalLaps = mission.laps ?? 1;
    this.deliveryStage = 0;
    this.wantedLevel = mission.mode === 'police_chase' ? 2 : 0;
    this.escapeTimer = mission.mode === 'police_chase' ? (mission.timeLimitSec ?? 60) : 0;
    this.pNitro = 100;
    this.pFuel = 100;
    this.pHealth = 100;
    this.activeStuntLabel = '';
    this.activeStuntPoints = 0;

    this.resetBikeAt(mission.spawn.x, mission.spawn.z, mission.spawn.heading);
    this.checkpointList = mission.checkpoints ? [...mission.checkpoints] : [];

    // Setup checkpoints / pickups / safe zones
    if (mission.mode === 'delivery' && mission.pickup) {
      this.showBeacon(mission.pickup.x, mission.pickup.z, '#22c55e', 11);
      this.showBanner('Head to Bazaar Chowk to pick up the parcel');
    } else if (mission.mode === 'police_chase' && mission.safeZone) {
      this.showBeacon(mission.safeZone.x, mission.safeZone.z, '#38bdf8', 18);
      this.spawnPoliceUnits(3);
      this.showBanner('POLICE PURSUIT — Evade sirens or reach the Tunnel Safehouse!');
    } else if (this.checkpointList.length > 0) {
      const cp = this.checkpointList[0];
      this.showBeacon(cp.x, cp.z, '#f59e0b', cp.radius ?? 12);
      if (mission.mode === 'city_race' || mission.mode === 'highway_race' || mission.mode === 'multiplayer') {
        this.spawnRivals(mission.aiCount ?? 4);
        this.showBanner(`${mission.title} — GO!`);
      } else {
        this.showBanner(`Clear all ${this.checkpointList.length} checkpoints`);
      }
    } else if (mission.mode === 'stunt') {
      this.showBanner(`Target: ${mission.targetScore} Stunt Points!`);
    } else if (mission.mode === 'traffic_challenge') {
      this.showBanner(`Score ${mission.targetScore} near-misses above 75 km/h!`);
    } else {
      this.showBanner('Free Roam — Press E near Garage or Fuel Pumps');
    }

    this.setScreen('playing');
  }

  private spawnRivals(count: number): void {
    const names = ['Arjun_R1', 'Vikram_99', 'Karan_GT', 'Priya_RR', 'Rohan_V4'];
    const bikePool =
      this.activeMode === 'highway_race'
        ? ['zx10r', 'panigale_v4s', 'hayabusa_1300', 'apache_rr310']
        : ['apache_rr310', 'duke_390', 'r15_v4', 'himalayan_450'];
    const colors = ['#38bdf8', '#22c55e', '#f43f5e', '#a855f7'];
    const diffMult = this.mpLobby.difficulty === 'Hard' ? 1.12 : this.mpLobby.difficulty === 'Easy' ? 0.85 : 0.98;

    for (let i = 0; i < count; i++) {
      const spec = getBikeById(bikePool[i % bikePool.length]);
      const custom = { ...getDefaultCustomization(spec), primaryColor: colors[i % colors.length] };
      const rig = buildMotorcycleRig(spec, custom, this.textures.contactShadow, { isPlayer: false });
      const side = (i % 2 === 0 ? -1 : 1) * (2.6 + Math.floor(i / 2) * 1.4);
      const back = 2.5 + Math.floor(i / 2) * 3.5;
      const sx = this.px + Math.cos(this.pHeading) * side + Math.sin(this.pHeading) * back;
      const sz = this.pz - Math.sin(this.pHeading) * side + Math.cos(this.pHeading) * back;
      const sy = getSurfaceHeight(sx, sz, 0).height;
      rig.root.position.set(sx, sy, sz);
      this.scene.add(rig.root);
      this.rivals.push({
        name: names[i % names.length],
        rig,
        x: sx,
        y: sy,
        z: sz,
        heading: this.pHeading,
        speed: 0,
        cpIdx: 0,
        lap: 1,
        finished: false,
        finishTime: 0,
        skill: (0.86 + i * 0.065) * diffMult,
      });
    }
  }

  private spawnPoliceUnits(count: number): void {
    for (let i = 0; i < count; i++) {
      const built = buildTrafficVehicle('police', undefined, this.textures.contactShadow);
      const angle = (i / count) * Math.PI * 2;
      const px = this.px + Math.cos(angle) * 28;
      const pz = this.pz + Math.sin(angle) * 28;
      const py = getTerrainHeight(px, pz);
      built.group.position.set(px, py, pz);
      this.scene.add(built.group);
      this.police.push({ built, x: px, y: py, z: pz, heading: 0, speed: 12, sirenTimer: i });
    }
  }

  public fastTravel(x: number, z: number, heading = 0): void {
    this.resetBikeAt(x, z, heading);
    this.setScreen('playing');
    this.showBanner(`Fast traveled to ${getRegionAt(x, z).toUpperCase()}`);
  }

  public resetBikeAt(x: number, z: number, heading = 0): void {
    this.px = x;
    this.pz = z;
    this.pHeading = heading;
    this.py = getSurfaceHeight(x, z, 2).height;
    this.pSpeed = 0;
    this.pVy = 0;
    this.pLateralVel = 0;
    this.pRoll = 0;
    this.pPitch = 0;
    this.pWheelie = 0;
    this.pSteer = 0;
    this.pAirborne = false;
    this.pAirTime = 0;
    this.pWheelieTime = 0;
    this.pDriftTime = 0;
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.camInitDone = false;
  }

  public updatePlayerBike(bikeId: string, upgrades: BikeUpgradeLevels, customization: BikeCustomization): void {
    const needRebuild = bikeId !== this.bikeId;
    this.bikeId = bikeId;
    this.upgrades = { ...upgrades };
    this.customization = { ...customization };
    const spec = getBikeById(bikeId);
    this.audio.setEngineType(spec.engineType);

    if (needRebuild) {
      this.scene.remove(this.playerRig.root);
      this.playerRig.dispose();
      this.playerRig = buildMotorcycleRig(spec, customization, this.textures.contactShadow, { isPlayer: true });
      this.scene.add(this.playerRig.root);
      if (this.screen === 'garage') {
        this.playerRig.root.position.set(-500, 120.02, 500);
        this.playerRig.frontFork.rotation.y = 0.16;
      } else {
        this.playerRig.root.position.set(this.px, this.py, this.pz);
        this.playerRig.root.rotation.y = this.pHeading;
      }
    } else {
      this.playerRig.applyCustomization(customization);
    }
  }

  public updateSettings(settings: GameSettings): void {
    const prevQ = this.settings.quality;
    this.settings = { ...settings };
    this.audio.setSettings(settings.volume, settings.muted);
    if (prevQ !== settings.quality) {
      this.applyQualityPixelRatio();
    }
    this.applyAtmosphere();
  }

  public setTouchInput(partial: Partial<InputState>): void {
    Object.assign(this.touchInput, partial);
  }

  public cycleCamera(): CameraMode {
    const next = ((this.settings.cameraMode + 1) % 4) as CameraMode;
    this.settings.cameraMode = next;
    this.audio.playChime('click');
    const names = ['Chase Close', 'Chase Wide', 'Helmet FP', 'Action Side'];
    this.showBanner(`Camera: ${names[next]}`);
    return next;
  }

  public playUiClick(): void {
    this.audio.unlock();
    this.audio.playChime('click');
  }

  public playBuySound(): void {
    this.audio.unlock();
    this.audio.playChime('buy');
  }

  public respawnOnRoad(): void {
    const reg = REGIONS[getRegionAt(this.px, this.pz)];
    this.resetBikeAt(reg.spawn.x, reg.spawn.z, reg.spawn.heading);
    this.showBanner('Respawned on nearest road');
  }

  private applyQualityPixelRatio(): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const cap = this.settings.quality === 'high' ? Math.min(dpr, 2) : this.settings.quality === 'medium' ? Math.min(dpr, 1.35) : 1;
    this.renderer.setPixelRatio(cap);
    if (this.sunLight) {
      this.sunLight.castShadow = this.settings.quality !== 'low';
    }
  }

  private showBanner(text: string): void {
    this.bannerText = text;
    this.bannerTimer = 3.2;
    this.callbacks.onBanner(text);
  }

  private getNightFactor(): number {
    const h = ((this.settings.timeOfDay % 24) + 24) % 24;
    if (h >= 7.5 && h <= 17.5) return 0;
    if (h >= 20 || h <= 5.2) return 1;
    if (h > 17.5 && h < 20) return (h - 17.5) / 2.5;
    return (7.5 - h) / 2.3;
  }

  private applyAtmosphere(): void {
    const h = ((this.settings.timeOfDay % 24) + 24) % 24;
    const nf = this.getNightFactor();
    const isRain = this.settings.weather === 'rain';
    const isFog = this.settings.weather === 'fog';
    const isHaze = this.settings.weather === 'haze';

    // Sun arc angle
    const sunAngle = ((h - 6) / 12) * Math.PI;
    const sunY = Math.sin(sunAngle) * 180;
    const sunX = Math.cos(sunAngle) * 180;
    this.sunLight.position.set(this.px + sunX, Math.max(20, sunY), this.pz + 75);
    this.sunLight.target.position.set(this.px, this.py, this.pz);

    // Sky & fog color palette
    const skyDay = new THREE.Color('#74a8d8');
    const skyGolden = new THREE.Color('#e8995a');
    const skyNight = new THREE.Color('#0c1424');
    const skyRain = new THREE.Color('#3b4a5e');

    const sky = skyDay.clone();
    if (h > 15.8 && h < 19.6) {
      const t = 1 - Math.abs(h - 17.7) / 1.9;
      sky.lerp(skyGolden, Math.max(0, t * 0.9));
    } else if (h > 5.0 && h < 8.0) {
      const t = 1 - Math.abs(h - 6.5) / 1.5;
      sky.lerp(skyGolden, Math.max(0, t * 0.8));
    }
    sky.lerp(skyNight, nf * 0.96);
    if (isRain) sky.lerp(skyRain, 0.58);
    if (isHaze) sky.lerp(new THREE.Color('#d4b483'), 0.42);
    if (isFog) sky.lerp(new THREE.Color('#94a3b8'), 0.62);

    this.scene.background = sky;
    this.fog.color.copy(sky);
    const baseDensity = this.settings.quality === 'low' ? 0.0024 : 0.0014;
    this.fog.density = isFog ? 0.0072 : isRain ? 0.0032 : isHaze ? 0.0028 : baseDensity;

    // Light intensities
    this.sunLight.intensity = (1 - nf * 0.86) * (isRain ? 0.8 : 2.15);
    this.sunLight.color.set(nf > 0.5 ? '#8ca8e8' : h > 16.2 || h < 7.5 ? '#ffcf8f' : '#fff3d6');
    this.hemiLight.intensity = 0.28 + (1 - nf) * 0.68;
    this.hemiLight.color.copy(sky);
    this.rainPoints.visible = isRain && this.screen !== 'garage';
    this.world.updateAtmosphere(nf, isRain ? 0.95 : 0);
  }

  // --- EVENTS ---
  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const k = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
      e.preventDefault();
    }
    this.audio.unlock();
    if (k === 'KeyW' || k === 'ArrowUp') this.keyInput.forward = true;
    if (k === 'KeyS' || k === 'ArrowDown') this.keyInput.backward = true;
    if (k === 'KeyA' || k === 'ArrowLeft') this.keyInput.left = true;
    if (k === 'KeyD' || k === 'ArrowRight') this.keyInput.right = true;
    if (k === 'Space') this.keyInput.handbrake = true;
    if (k === 'ShiftLeft' || k === 'ShiftRight') this.keyInput.nitro = true;
    if (k === 'KeyQ') this.keyInput.wheelie = true;
    if (k === 'KeyH') this.keyInput.horn = true;
    if (k === 'KeyE') this.keyInput.interact = true;
    if (k === 'KeyC' && this.screen === 'playing' && !e.repeat) {
      this.cycleCamera();
    }
    if (k === 'KeyR' && this.screen === 'playing' && !e.repeat) {
      this.respawnOnRoad();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    const k = e.code;
    if (k === 'KeyW' || k === 'ArrowUp') this.keyInput.forward = false;
    if (k === 'KeyS' || k === 'ArrowDown') this.keyInput.backward = false;
    if (k === 'KeyA' || k === 'ArrowLeft') this.keyInput.left = false;
    if (k === 'KeyD' || k === 'ArrowRight') this.keyInput.right = false;
    if (k === 'Space') this.keyInput.handbrake = false;
    if (k === 'ShiftLeft' || k === 'ShiftRight') this.keyInput.nitro = false;
    if (k === 'KeyQ') this.keyInput.wheelie = false;
    if (k === 'KeyH') this.keyInput.horn = false;
    if (k === 'KeyE') this.keyInput.interact = false;
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.screen === 'garage') {
      this.garageUserDragging = true;
      this.garageLastPointerX = e.clientX;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.screen === 'garage' && this.garageUserDragging) {
      const dx = e.clientX - this.garageLastPointerX;
      this.garageLastPointerX = e.clientX;
      this.garageTurntableAngle -= dx * 0.01;
    }
  };

  private handlePointerUp = () => {
    this.garageUserDragging = false;
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  // --- PARTICLE SPAWNER ---
  private spawnParticle(x: number, y: number, z: number, vx: number, vy: number, vz: number, maxLife: number, kind: Particle['kind']): void {
    if (this.particles.length >= this.maxParticles) this.particles.shift();
    this.particles.push({ x, y, z, vx, vy, vz, life: maxLife, maxLife, size: 1, kind });
  }

  private updateParticles(dt: number): void {
    const pos = this.particleGeo.attributes.position as THREE.BufferAttribute;
    const col = this.particleGeo.attributes.color as THREE.BufferAttribute;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= p.kind === 'spark' ? 9.8 * dt : -0.6 * dt;
    }
    for (let i = 0; i < this.maxParticles; i++) {
      if (i < this.particles.length) {
        const p = this.particles[i];
        pos.setXYZ(i, p.x, p.y, p.z);
        if (p.kind === 'spark') col.setXYZ(i, 1.0, 0.72, 0.2);
        else if (p.kind === 'smoke') col.setXYZ(i, 0.85, 0.88, 0.92);
        else col.setXYZ(i, 0.76, 0.62, 0.42);
      } else {
        pos.setXYZ(i, 0, -999, 0);
      }
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  // --- MAIN LOOP ---
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // Combine keyboard + touch
    this.input.forward = this.keyInput.forward || this.touchInput.forward;
    this.input.backward = this.keyInput.backward || this.touchInput.backward;
    this.input.left = this.keyInput.left || this.touchInput.left;
    this.input.right = this.keyInput.right || this.touchInput.right;
    this.input.handbrake = this.keyInput.handbrake || this.touchInput.handbrake;
    this.input.nitro = this.keyInput.nitro || this.touchInput.nitro;
    this.input.wheelie = this.keyInput.wheelie || this.touchInput.wheelie;
    this.input.horn = this.keyInput.horn || this.touchInput.horn;
    this.input.interact = this.keyInput.interact || this.touchInput.interact;

    // Auto day/night cycle while playing
    if (this.screen === 'playing' && this.settings.autoDayNight) {
      this.settings.timeOfDay = (this.settings.timeOfDay + dt * 0.045) % 24;
    }

    // World animations
    this.signalState = this.world.updateTrafficSignals(this.elapsed);
    this.world.updatePedestrians(dt);
    this.updateTraffic(dt);

    if (this.screen === 'garage') {
      this.updateGarageCamera(dt);
      this.audio.update({ active: false, rpmRatio: 0, throttle: 0, horn: false, nitro: false, drift: 0, siren: false, dt });
    } else {
      this.applyAtmosphere();
      if (this.screen === 'playing') {
        this.updatePhysics(dt);
        this.updateMissionLogic(dt);
        this.updateRivals(dt);
        this.updatePolice(dt);
        this.updateMultiplayerSync(dt);
        this.updateParticles(dt);
        this.updateRain(dt);
        this.updatePlayCamera(dt);
      } else {
        // Title / Menu / Paused scenic orbit camera over Modern City & player's bike
        this.updateTitleCamera(dt);
        this.updateRain(dt);
        this.playerRig.setLightsIntensity(this.getNightFactor(), false, false);
        this.audio.update({ active: false, rpmRatio: 0, throttle: 0, horn: false, nitro: false, drift: 0, siren: false, dt });
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }

    this.renderer.render(this.scene, this.camera);

    // Throttled HUD snapshot push
    this.hudTimer += dt;
    if (this.screen === 'playing' && this.hudTimer >= 0.065) {
      this.hudTimer = 0;
      this.emitHudSnapshot();
    }

    if (this.isSoftwareGl) this.afterDraw(this.loop);
    else this.frameId = requestAnimationFrame(this.loop);
  };

  private updateGarageCamera(dt: number): void {
    if (!this.garageUserDragging) this.garageTurntableAngle += dt * 0.28;
    const dist = 4.45;
    const cx = -500 + Math.sin(this.garageTurntableAngle) * dist;
    const cz = 500 + Math.cos(this.garageTurntableAngle) * dist;
    this.camera.position.set(cx, 121.85, cz);
    this.camera.lookAt(-500, 120.85, 500);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 8, dt);
    this.camera.updateProjectionMatrix();
  }

  private updateTitleCamera(dt: number): void {
    const a = this.elapsed * 0.16 + 0.55;
    const rad = 11.5;
    _camDesired.set(this.px + Math.sin(a) * rad, this.py + 3.8 + Math.sin(this.elapsed * 0.3) * 0.6, this.pz + Math.cos(a) * rad);
    this.camera.position.lerp(_camDesired, 1 - Math.exp(-3 * dt));
    _lookAt.set(this.px, this.py + 1.15, this.pz - 1.5);
    this.camera.lookAt(_lookAt);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  private updatePlayCamera(dt: number): void {
    const speedRatio = Math.min(1, Math.abs(this.pSpeed) / 70);
    const mode = this.settings.cameraMode;
    const sin = Math.sin(this.pHeading);
    const cos = Math.cos(this.pHeading);

    let targetFov = 60 + speedRatio * 14 + (this.input.nitro && this.pNitro > 1 ? 8 : 0);
    if (mode === 0) {
      // Chase Close
      const dist = 6.2 + speedRatio * 1.4;
      _camDesired.set(this.px + sin * dist, this.py + 2.75 + speedRatio * 0.35, this.pz + cos * dist);
      _lookAt.set(this.px - sin * 6, this.py + 1.25 + this.pWheelie * 0.7, this.pz - cos * 6);
    } else if (mode === 1) {
      // Chase Far
      const dist = 10.2 + speedRatio * 2.2;
      _camDesired.set(this.px + sin * dist, this.py + 4.4, this.pz + cos * dist);
      _lookAt.set(this.px - sin * 8, this.py + 1.1, this.pz - cos * 8);
    } else if (mode === 2) {
      // First-Person Helmet View
      targetFov = 70 + speedRatio * 12;
      _camDesired.set(this.px - sin * 0.12, this.py + 1.58 + this.pWheelie * 0.5, this.pz - cos * 0.12);
      _lookAt.set(this.px - sin * 28, this.py + 1.2 + this.pWheelie * 3.5, this.pz - cos * 28);
    } else {
      // Action Side angle
      _camDesired.set(this.px + cos * 5.8 + sin * 2.5, this.py + 1.9, this.pz - sin * 5.8 + cos * 2.5);
      _lookAt.set(this.px - sin * 2.5, this.py + 1.0, this.pz - cos * 2.5);
    }

    if (!this.camInitDone) {
      this.camera.position.copy(_camDesired);
      this.camInitDone = true;
    } else {
      const k = mode === 2 ? 18 : 7.8;
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-k * dt));
    }

    // Impact shake
    if (this.pShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.pShake;
      this.camera.position.y += (Math.random() - 0.5) * this.pShake * 0.7;
      this.pShake = Math.max(0, this.pShake - dt * 2.8);
    }

    this.camera.lookAt(_lookAt);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    this.camera.updateProjectionMatrix();
  }

  private updatePhysics(dt: number): void {
    const spec = getBikeById(this.bikeId);
    const eff = computeEffectiveBikeStats(spec, this.upgrades);
    const isRain = this.settings.weather === 'rain';
    const reg = getRegionAt(this.px, this.pz);
    const offRoadGrip = reg === 'desert' ? 0.8 : reg === 'village' ? 0.86 : 1;
    const grip = (isRain ? 0.84 : 1) * offRoadGrip;

    const accelInput = this.input.forward ? 1 : 0;
    const brakeInput = this.input.backward ? 1 : 0;
    const steerInput = (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0);

    // Fuel consumption (gentle so it adds immersion without frustration)
    if (accelInput > 0 && Math.abs(this.pSpeed) > 1) {
      this.pFuel = Math.max(0, this.pFuel - dt * (0.28 + (this.input.nitro ? 0.45 : 0)));
    }
    const fuelMult = this.pFuel > 0 ? 1 : 0.42;

    // Nitro boost
    const nitroOn = this.input.nitro && this.pNitro > 1 && accelInput > 0;
    if (nitroOn) {
      this.pNitro = Math.max(0, this.pNitro - dt * 26);
    } else {
      this.pNitro = Math.min(100, this.pNitro + dt * (this.pDriftTime > 0.2 ? 14 : 7.5));
    }

    // Longitudinal acceleration & braking
    const topSpeed = eff.topSpeedMs * (nitroOn ? 1.24 * Math.min(1.18, eff.nitroPower) : 1) * fuelMult;
    if (accelInput > 0) {
      const accelBoost = nitroOn ? 1.55 : 1;
      const curve = Math.max(0.28, 1 - Math.pow(Math.max(0, this.pSpeed) / topSpeed, 1.8));
      this.pSpeed += eff.acceleration * accelBoost * curve * grip * fuelMult * dt;
    }
    if (brakeInput > 0) {
      if (this.pSpeed > 1.2) {
        this.pSpeed = Math.max(0, this.pSpeed - eff.braking * grip * dt);
      } else {
        this.pSpeed = Math.max(-7.5, this.pSpeed - 9.5 * dt); // reverse / walk back
      }
    }
    if (this.input.handbrake && Math.abs(this.pSpeed) > 2) {
      this.pSpeed *= 1 - Math.min(0.95, 1.3 * dt);
    }

    // Aerodynamic drag & rolling resistance
    if (!accelInput && !brakeInput) {
      this.pSpeed *= 1 - Math.min(0.95, 0.46 * dt);
      if (Math.abs(this.pSpeed) < 0.15) this.pSpeed = 0;
    }
    if (this.pSpeed > topSpeed) {
      this.pSpeed = THREE.MathUtils.damp(this.pSpeed, topSpeed, 2.5, dt);
    }

    // Steering & lean
    const speedFactor = Math.min(1, Math.abs(this.pSpeed) / 7);
    const highSpeedStability = 1 / (1 + Math.abs(this.pSpeed) * 0.017);
    const driftBonus = this.input.handbrake && Math.abs(this.pSpeed) > 8 ? 1.48 : 1;
    const targetSteer = steerInput * 0.48;
    this.pSteer = THREE.MathUtils.damp(this.pSteer, targetSteer, 11, dt);

    const turnRate = steerInput * 2.15 * eff.handling * speedFactor * highSpeedStability * driftBonus * (this.pSpeed >= 0 ? 1 : -1);
    this.pHeading += turnRate * dt;

    // Lateral drift slip
    const isDrifting = this.input.handbrake && Math.abs(this.pSpeed) > 9 && Math.abs(steerInput) > 0.1 && !this.pAirborne;
    if (isDrifting) {
      this.pLateralVel = THREE.MathUtils.damp(this.pLateralVel, -steerInput * Math.min(7.5, this.pSpeed * 0.28), 4.5, dt);
      this.pDriftTime += dt;
      this.registerStunt('DRIFT', Math.round(this.pSpeed * 1.4 * dt * 10));
    } else {
      this.pLateralVel = THREE.MathUtils.damp(this.pLateralVel, 0, 10 * grip, dt);
      if (this.pDriftTime > 0.65) {
        this.finalizeStunt('Drift Cleared', Math.round(this.pDriftTime * 110));
      }
      this.pDriftTime = 0;
    }

    // Horizontal motion (-sin, -cos is forward)
    const sin = Math.sin(this.pHeading);
    const cos = Math.cos(this.pHeading);
    const vx = -sin * this.pSpeed + cos * this.pLateralVel;
    const vz = -cos * this.pSpeed - sin * this.pLateralVel;
    const nextX = THREE.MathUtils.clamp(this.px + vx * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
    const nextZ = THREE.MathUtils.clamp(this.pz + vz * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);

    // Building & prop AABB collisions
    let collided = false;
    const radius = 0.85;
    for (let i = 0; i < this.world.colliders.length; i++) {
      const c = this.world.colliders[i];
      if (c.maxY !== undefined && this.py > c.maxY) continue;
      if (c.minY !== undefined && this.py < c.minY - 1) continue;
      if (nextX + radius > c.minX && nextX - radius < c.maxX && nextZ + radius > c.minZ && nextZ - radius < c.maxZ) {
        collided = true;
        break;
      }
    }

    if (collided) {
      if (this.collisionCooldown <= 0 && Math.abs(this.pSpeed) > 6) {
        this.audio.playImpact(Math.min(1, Math.abs(this.pSpeed) / 35));
        this.pShake = Math.min(0.6, Math.abs(this.pSpeed) * 0.014);
        this.pHealth = Math.max(10, this.pHealth - Math.min(18, Math.abs(this.pSpeed) * 0.35));
        this.spawnParticle(this.px, this.py + 0.9, this.pz, (Math.random() - 0.5) * 8, 4, (Math.random() - 0.5) * 8, 0.45, 'spark');
        this.collisionCooldown = 0.35;
      }
      this.pSpeed *= -0.28;
    } else {
      const dMove = Math.hypot(nextX - this.px, nextZ - this.pz);
      this.statsAccumDist += dMove / 1000;
      this.px = nextX;
      this.pz = nextZ;
    }
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);

    // Ground detection, ramps & jumps
    const surf = getSurfaceHeight(this.px, this.pz, this.py);
    const groundY = surf.height;

    if (!this.pAirborne && surf.onRamp && this.pSpeed > 14) {
      // Check if approaching ramp edge by sampling ahead
      const ahead = getSurfaceHeight(this.px - sin * 2.2, this.pz - cos * 2.2, this.py);
      if (ahead.height < groundY - 0.45) {
        this.pVy = Math.max(6.5, this.pSpeed * 0.34);
        this.pAirborne = true;
        this.pAirStartX = this.px;
        this.pAirStartZ = this.pz;
        this.pAirTime = 0;
      }
    }

    if (this.pAirborne || this.py > groundY + 0.25) {
      this.pVy -= 20.5 * dt;
      this.py += this.pVy * dt;
      this.pAirTime += dt;
      if (this.py <= groundY) {
        this.py = groundY;
        const impactVy = Math.abs(this.pVy);
        this.pVy = 0;
        this.pSuspVy -= impactVy * 0.26 / eff.suspensionStiffness;
        if (this.pAirborne && this.pAirTime > 0.38) {
          const jumpDist = Math.hypot(this.px - this.pAirStartX, this.pz - this.pAirStartZ);
          const pts = Math.round(jumpDist * 12 + this.pAirTime * 150);
          this.finalizeStunt(`BIG AIR ${jumpDist.toFixed(1)}m`, pts, jumpDist);
          this.audio.playChime('stunt');
          this.pShake = Math.min(0.45, impactVy * 0.025);
        }
        this.pAirborne = false;
        this.pAirTime = 0;
      }
    } else {
      const slopeDelta = groundY - this.py;
      this.py = groundY;
      this.pVy = 0;
      // Micro suspension kick over slopes
      if (Math.abs(slopeDelta) > 0.03) {
        this.pSuspVy -= slopeDelta * 2.2;
      }
    }

    // Visual suspension spring-damper
    const suspForce = -this.pSuspY * (65 * eff.suspensionStiffness) - this.pSuspVy * 9.5;
    this.pSuspVy += suspForce * dt;
    this.pSuspY = THREE.MathUtils.clamp(this.pSuspY + this.pSuspVy * dt, -0.18, 0.16);

    // Wheelie & lean kinematics
    const targetWheelie = this.input.wheelie && this.pSpeed > 8 && !this.pAirborne ? 0.56 : 0;
    this.pWheelie = THREE.MathUtils.damp(this.pWheelie, targetWheelie, 6.5, dt);
    if (this.pWheelie > 0.25 && !this.pAirborne) {
      this.pWheelieTime += dt;
      this.registerStunt('WHEELIE', Math.round(dt * 120));
    } else {
      if (this.pWheelieTime > 1.0) {
        this.finalizeStunt(`WHEELIE ${this.pWheelieTime.toFixed(1)}s`, Math.round(this.pWheelieTime * 95), 0, this.pWheelieTime);
      }
      this.pWheelieTime = 0;
    }

    const brakeDive = brakeInput > 0 && this.pSpeed > 4 ? -0.11 : accelInput > 0 ? 0.05 : 0;
    const airPitch = this.pAirborne ? THREE.MathUtils.clamp(this.pVy * 0.025, -0.35, 0.35) : 0;
    this.pPitch = THREE.MathUtils.damp(this.pPitch, this.pWheelie + brakeDive + airPitch, 8, dt);

    const targetRoll = steerInput * Math.min(0.68, Math.abs(this.pSpeed) * 0.022) * (isDrifting ? 1.15 : 1);
    this.pRoll = THREE.MathUtils.damp(this.pRoll, targetRoll, 9.5, dt);

    // Wheel rotation
    this.pWheelAngle -= (this.pSpeed / 0.34) * dt;
    this.playerRig.frontWheel.rotation.x = this.pWheelAngle;
    this.playerRig.rearWheel.rotation.x = this.pWheelAngle;
    this.playerRig.frontFork.rotation.y = this.pSteer;
    this.playerRig.leanGroup.rotation.z = this.pRoll;
    this.playerRig.leanGroup.rotation.x = this.pPitch;
    this.playerRig.chassisGroup.position.y = this.pSuspY;

    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.playerRig.contactShadow.position.y = Math.max(0.03, groundY - this.py + 0.03);
    this.playerRig.setLightsIntensity(this.getNightFactor(), brakeInput > 0, nitroOn);

    // Particles (dust/smoke/nitro sparks)
    if (isDrifting && Math.random() < 0.7) {
      this.spawnParticle(this.px + sin * 0.7, this.py + 0.25, this.pz + cos * 0.7, (Math.random() - 0.5) * 2.5, 1.4, (Math.random() - 0.5) * 2.5, 0.55, 'smoke');
    } else if (!this.pAirborne && Math.abs(this.pSpeed) > 10 && (reg === 'desert' || reg === 'village') && Math.random() < 0.45) {
      this.spawnParticle(this.px + sin * 0.8, this.py + 0.2, this.pz + cos * 0.8, (Math.random() - 0.5) * 2.5, 1.2, (Math.random() - 0.5) * 2.5, 0.6, 'dust');
    }

    // Engine & audio
    const speedKmh = Math.abs(this.pSpeed) * 3.6;
    const gear = this.getGear(speedKmh, eff.topSpeedKmh);
    const rpmRatio = Math.min(1, ((speedKmh % (eff.topSpeedKmh / 5.5)) / (eff.topSpeedKmh / 5.5)) * 0.7 + (speedKmh / eff.topSpeedKmh) * 0.35);
    this.audio.update({
      active: true,
      rpmRatio,
      throttle: accelInput,
      horn: this.input.horn,
      nitro: nitroOn,
      drift: isDrifting ? 0.9 : 0,
      siren: this.activeMode === 'police_chase',
      dt,
    });

    // Region discovery banner
    if (reg !== this.lastRegion) {
      this.lastRegion = reg;
      this.showBanner(`Entering ${REGIONS[reg].name}`);
    }

    // Interact prompt (Garage or Petrol Station)
    this.interactCooldown = Math.max(0, this.interactCooldown - dt);
    if (this.input.interact && this.interactCooldown <= 0) {
      for (const lm of LANDMARKS) {
        if (Math.hypot(this.px - lm.x, this.pz - lm.z) < 16) {
          if (lm.type === 'petrol') {
            this.pFuel = 100;
            this.pHealth = 100;
            this.pNitro = 100;
            this.audio.playChime('refuel');
            this.showBanner('Refueled, Repaired & Nitro Topped Up!');
            this.interactCooldown = 1.2;
          } else if (lm.type === 'garage') {
            this.interactCooldown = 1.0;
            this.callbacks.onGarageTrigger();
          }
          break;
        }
      }
    }

    // Decay combo
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.activeStuntLabel = '';
        this.activeStuntPoints = 0;
      }
    }

    // Periodic stats sync
    this.statsAccumTime += dt;
    if (this.statsAccumTime >= 1.5 || this.statsAccumDist >= 0.25) {
      this.callbacks.onStatsTick(this.statsAccumDist, speedKmh, 0, 0, 0, 0, 0, 0, this.statsAccumTime);
      this.statsAccumDist = 0;
      this.statsAccumTime = 0;
    }
  }

  private registerStunt(label: string, pts: number): void {
    this.activeStuntLabel = label;
    this.activeStuntPoints += pts;
    this.comboTimer = 3.2;
    if (this.activeMode === 'stunt') {
      this.score += pts;
    }
  }

  private finalizeStunt(label: string, basePts: number, jumpDist = 0, wheelieSec = 0): void {
    const pts = Math.max(25, Math.round(basePts * this.combo));
    this.combo = Math.min(5, this.combo + 1);
    this.comboTimer = 4.0;
    this.activeStuntLabel = `${label} +${pts}`;
    this.activeStuntPoints = pts;
    const coinReward = Math.round(pts * 0.22);
    if (this.activeMode === 'stunt') {
      this.score += pts;
    }
    this.callbacks.onStatsTick(0, 0, 1, wheelieSec, jumpDist, 0, coinReward, Math.round(pts * 0.08), 0);
  }

  private updateTraffic(dt: number): void {
    const speedKmh = Math.abs(this.pSpeed) * 3.6;
    for (const u of this.traffic) {
      u.nearMissedCooldown = Math.max(0, u.nearMissedCooldown - dt);

      // Compute world position
      if (u.axis === 'z') {
        u.x = u.laneCoord;
        u.z = u.pos;
        u.heading = u.dir < 0 ? 0 : Math.PI;
      } else if (u.axis === 'x') {
        u.x = u.pos;
        u.z = u.laneCoord;
        u.heading = u.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      } else {
        const inv = 1 / Math.SQRT2;
        u.x = u.pos * inv - u.laneCoord * inv;
        u.z = u.pos * inv + u.laneCoord * inv;
        u.heading = u.dir > 0 ? -Math.PI * 0.75 : Math.PI * 0.25;
      }

      // Traffic signal stopping near city intersections
      let mustStop = false;
      if (Math.abs(u.x) < 135 && Math.abs(u.z) < 135) {
        if (u.axis === 'z' && this.signalState !== 'ns_green') {
          if (Math.abs(u.z - (u.dir < 0 ? 18 : -18)) < 6) mustStop = true;
        } else if (u.axis === 'x' && this.signalState !== 'ew_green') {
          if (Math.abs(u.x - (u.dir > 0 ? -18 : 18)) < 6) mustStop = true;
        }
      }

      // Player horn politely makes nearby vehicles slow slightly
      const distPlayer = Math.hypot(u.x - this.px, u.z - this.pz);
      if (this.input.horn && distPlayer < 22) {
        u.speed = THREE.MathUtils.damp(u.speed, u.baseSpeed * 0.55, 5, dt);
      } else {
        u.speed = THREE.MathUtils.damp(u.speed, mustStop ? 0 : u.baseSpeed, 3.8, dt);
      }

      u.pos += u.dir * u.speed * dt;
      if (u.dir > 0 && u.pos > u.maxPos) u.pos = u.minPos;
      if (u.dir < 0 && u.pos < u.minPos) u.pos = u.maxPos;

      u.y = getTerrainHeight(u.x, u.z);
      u.built.group.position.set(u.x, u.y, u.z);
      u.built.group.rotation.y = u.heading;
      for (const w of u.built.wheels) w.rotation.x -= u.speed * dt * 1.4;

      if (this.screen !== 'playing') continue;

      // Player collision & Near-Miss detection
      if (Math.abs(this.py - u.y) < 2.2) {
        const hitDist = (u.built.width + 0.9) * 0.55;
        const longDist = (u.built.length + 1.6) * 0.48;
        const dx = Math.abs(this.px - u.x);
        const dz = Math.abs(this.pz - u.z);
        if (dx < hitDist && dz < longDist) {
          if (this.collisionCooldown <= 0) {
            this.audio.playImpact(0.95);
            this.pShake = 0.65;
            this.pSpeed *= -0.25;
            this.pHealth = Math.max(0, this.pHealth - 16);
            this.collisionCooldown = 0.5;
            this.spawnParticle(this.px, this.py + 1.0, this.pz, (Math.random() - 0.5) * 9, 5, (Math.random() - 0.5) * 9, 0.5, 'spark');
            if (this.pHealth <= 0 && this.activeMode !== 'freeroam') {
              this.finishMission(false, 'Your motorcycle was wrecked!');
            }
          }
        } else if (distPlayer < 4.5 && speedKmh > 75 && u.nearMissedCooldown <= 0) {
          u.nearMissedCooldown = 2.8;
          this.audio.playChime('stunt');
          if (this.activeMode === 'traffic_challenge') {
            this.score += 1;
            this.showBanner(`Near Miss! ${this.score} / ${this.activeMission.targetScore}`);
          } else {
            this.registerStunt('NEAR MISS', 120);
          }
          this.callbacks.onStatsTick(0, 0, 0, 0, 0, 1, 65, 18, 0);
        }
      }
    }
  }

  private updateRivals(dt: number): void {
    if (this.rivals.length === 0 || this.checkpointList.length === 0) return;
    for (const r of this.rivals) {
      if (r.finished) continue;
      const cp = this.checkpointList[r.cpIdx];
      const dx = cp.x - r.x;
      const dz = cp.z - r.z;
      const dist = Math.hypot(dx, dz);
      const targetHeading = Math.atan2(-dx, -dz);
      let diff = targetHeading - r.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      r.heading += THREE.MathUtils.clamp(diff, -2.5 * dt, 2.5 * dt);

      const cornerSlow = Math.max(0.55, 1 - Math.abs(diff) * 0.6);
      const baseMax = this.activeMode === 'highway_race' ? 46 : 33;
      const targetSpd = baseMax * r.skill * cornerSlow;
      r.speed = THREE.MathUtils.damp(r.speed, targetSpd, 2.2, dt);

      r.x += -Math.sin(r.heading) * r.speed * dt;
      r.z += -Math.cos(r.heading) * r.speed * dt;
      r.y = getSurfaceHeight(r.x, r.z, r.y).height;
      r.rig.root.position.set(r.x, r.y, r.z);
      r.rig.root.rotation.y = r.heading;
      r.rig.leanGroup.rotation.z = THREE.MathUtils.clamp(diff * 0.7, -0.5, 0.5);
      r.rig.frontWheel.rotation.x -= r.speed * dt * 2.5;
      r.rig.rearWheel.rotation.x -= r.speed * dt * 2.5;

      if (dist < (cp.radius ?? 14) + 2) {
        r.cpIdx++;
        if (r.cpIdx >= this.checkpointList.length) {
          r.cpIdx = 0;
          r.lap++;
          if (r.lap > this.totalLaps) {
            r.finished = true;
            r.finishTime = this.missionElapsed;
          }
        }
      }
    }
  }

  private updatePolice(dt: number): void {
    if (this.police.length === 0) return;
    let closestDist = 999;
    for (const p of this.police) {
      p.sirenTimer += dt * 7;
      const flash = Math.sin(p.sirenTimer) > 0;
      if (p.built.sirenRed) p.built.sirenRed.visible = flash;
      if (p.built.sirenBlue) p.built.sirenBlue.visible = !flash;

      const dx = this.px - p.x;
      const dz = this.pz - p.z;
      const dist = Math.hypot(dx, dz);
      closestDist = Math.min(closestDist, dist);

      const targetHeading = Math.atan2(-dx, -dz);
      let diff = targetHeading - p.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.heading += THREE.MathUtils.clamp(diff, -2.4 * dt, 2.4 * dt);
      p.speed = THREE.MathUtils.damp(p.speed, dist > 38 ? 33 : 27, 2.0, dt);

      p.x += -Math.sin(p.heading) * p.speed * dt;
      p.z += -Math.cos(p.heading) * p.speed * dt;
      p.y = getTerrainHeight(p.x, p.z);
      p.built.group.position.set(p.x, p.y, p.z);
      p.built.group.rotation.y = p.heading;

      if (dist < 3.0 && this.activeMode === 'police_chase' && Math.abs(this.pSpeed) < 6.5) {
        this.finishMission(false, 'Busted! The police boxed you in.');
        return;
      }
    }

    if (this.activeMode === 'police_chase') {
      if (this.activeMission.safeZone) {
        const sd = Math.hypot(this.px - this.activeMission.safeZone.x, this.pz - this.activeMission.safeZone.z);
        if (sd < (this.activeMission.safeZone.radius ?? 22)) {
          this.finishMission(true, 'Reached the Himalayan Tunnel Safehouse!');
          return;
        }
      }
      if (closestDist > 52) {
        this.escapeTimer = Math.max(0, this.escapeTimer - dt * 1.4);
      } else {
        this.escapeTimer = Math.max(0, this.escapeTimer - dt * 0.65);
      }
      if (this.escapeTimer <= 0) {
        this.finishMission(true, 'Lost the police! Clean escape!');
      }
    }
  }

  private updateMultiplayerSync(dt: number): void {
    if (this.activeMode !== 'multiplayer') return;
    this.mpBroadcastTimer += dt;
    if (this.mpBroadcastTimer >= 0.08 && this.mpChannel) {
      this.mpBroadcastTimer = 0;
      this.mpChannel.postMessage({
        type: 'state',
        roomCode: this.mpLobby.roomCode,
        id: this.mpPeerId,
        bikeId: this.bikeId,
        x: this.px,
        y: this.py,
        z: this.pz,
        heading: this.pHeading,
        speed: this.pSpeed,
      });
    }
    const now = performance.now();
    this.remotePeers.forEach((peer, id) => {
      if (now - peer.lastSeen > 5000) {
        this.scene.remove(peer.rig.root);
        peer.rig.dispose();
        this.remotePeers.delete(id);
      } else {
        peer.rig.root.position.set(peer.x, peer.y, peer.z);
        peer.rig.root.rotation.y = peer.heading;
      }
    });
  }

  private updateMissionLogic(dt: number): void {
    if (this.activeMode === 'freeroam') return;
    this.missionElapsed += dt;

    if (this.activeMission.timeLimitSec && this.activeMode !== 'police_chase') {
      this.missionTimer = Math.max(0, this.missionTimer - dt);
      if (this.missionTimer <= 0) {
        this.finishMission(false, 'Time expired! Try a faster line or upgrade your bike.');
        return;
      }
    }

    if (this.activeMode === 'stunt' && this.score >= (this.activeMission.targetScore ?? 1200)) {
      this.finishMission(true, `Stunt target crushed with ${this.score} pts!`);
      return;
    }

    if (this.activeMode === 'traffic_challenge' && this.score >= (this.activeMission.targetScore ?? 15)) {
      this.finishMission(true, `Completed ${this.score} close near-misses in rush hour traffic!`);
      return;
    }

    if (this.activeMode === 'delivery') {
      const m = this.activeMission;
      if (this.deliveryStage === 0 && m.pickup) {
        if (Math.hypot(this.px - m.pickup.x, this.pz - m.pickup.z) < (m.pickup.radius ?? 12)) {
          this.deliveryStage = 1;
          this.audio.playChime('checkpoint');
          const drop = m.dropoffs![0];
          this.showBeacon(drop.x, drop.z, '#38bdf8', drop.radius ?? 13);
          this.showBanner(`Picked up! Deliver to ${drop.label}`);
        }
      } else if (m.dropoffs) {
        const idx = this.deliveryStage - 1;
        const drop = m.dropoffs[idx];
        if (drop && Math.hypot(this.px - drop.x, this.pz - drop.z) < (drop.radius ?? 13)) {
          this.audio.playChime('checkpoint');
          this.score += 1;
          if (idx + 1 >= m.dropoffs.length) {
            this.finishMission(true, 'All 3 express parcels delivered on time!');
          } else {
            this.deliveryStage += 1;
            const nextDrop = m.dropoffs[idx + 1];
            this.showBeacon(nextDrop.x, nextDrop.z, '#38bdf8', nextDrop.radius ?? 13);
            this.showBanner(`Delivered! Next: ${nextDrop.label}`);
          }
        }
      }
      return;
    }

    // Checkpoints / Racing / Career / Time Trial
    if (this.checkpointList.length > 0 && this.checkpointIdx < this.checkpointList.length) {
      const cp = this.checkpointList[this.checkpointIdx];
      if (Math.hypot(this.px - cp.x, this.pz - cp.z) < (cp.radius ?? 13)) {
        this.audio.playChime('checkpoint');
        this.checkpointIdx += 1;
        if (this.checkpointIdx >= this.checkpointList.length) {
          if (this.lap < this.totalLaps) {
            this.lap += 1;
            this.checkpointIdx = 0;
            this.showBanner(`Lap ${this.lap} / ${this.totalLaps}`);
          } else {
            const pos = this.computeRacePosition();
            const isRace = this.rivals.length > 0;
            this.finishMission(
              !isRace || pos <= 3,
              isRace ? `Finished P${pos} of ${this.rivals.length + 1}!` : `All checkpoints cleared in ${this.missionElapsed.toFixed(1)}s!`
            );
            return;
          }
        }
        const nextCp = this.checkpointList[this.checkpointIdx];
        this.showBeacon(nextCp.x, nextCp.z, '#f59e0b', nextCp.radius ?? 13);
      }
    }
  }

  private computeRacePosition(): number {
    if (this.rivals.length === 0) return 1;
    const playerCp = this.checkpointList[this.checkpointIdx] ?? this.checkpointList[0];
    const pDist = Math.hypot(this.px - playerCp.x, this.pz - playerCp.z);
    const pProgress = this.lap * 10000 + this.checkpointIdx * 500 - pDist;
    let rank = 1;
    for (const r of this.rivals) {
      if (r.finished) {
        rank++;
        continue;
      }
      const rcp = this.checkpointList[r.cpIdx] ?? this.checkpointList[0];
      const rDist = Math.hypot(r.x - rcp.x, r.z - rcp.z);
      const rProgress = r.lap * 10000 + r.cpIdx * 500 - rDist;
      if (rProgress > pProgress) rank++;
    }
    return rank;
  }

  private finishMission(won: boolean, reason: string): void {
    const pos = this.computeRacePosition();
    const medal: 'bronze' | 'silver' | 'gold' | undefined = !won
      ? undefined
      : this.rivals.length > 0
      ? pos === 1
        ? 'gold'
        : pos === 2
        ? 'silver'
        : 'bronze'
      : this.missionTimer > 20 || this.activeMode === 'police_chase'
      ? 'gold'
      : this.missionTimer > 8
      ? 'silver'
      : 'bronze';

    const mult = !won ? 0.25 : medal === 'gold' ? 1.25 : medal === 'silver' ? 1.0 : 0.8;
    const coinsEarned = Math.round(this.activeMission.rewardCoins * mult);
    const xpEarned = Math.round(this.activeMission.rewardXp * mult);

    if (won) this.audio.playChime('win');
    else this.audio.playImpact(0.7);

    this.screen = 'results';
    this.callbacks.onResult({
      won,
      mode: this.activeMode,
      missionId: this.activeMission.id,
      missionTitle: this.activeMission.title,
      medal,
      position: this.rivals.length > 0 ? pos : undefined,
      totalRacers: this.rivals.length > 0 ? this.rivals.length + 1 : undefined,
      timeSec: this.missionElapsed,
      score: this.score,
      coinsEarned,
      xpEarned,
      newAchievements: [],
      reason,
    });
  }

  private updateRain(dt: number): void {
    if (!this.rainPoints.visible) return;
    const attr = this.rainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) - 38 * dt;
      if (y < 0) y = 42;
      attr.setY(i, y);
      let x = attr.getX(i);
      let z = attr.getZ(i);
      if (Math.abs(x - this.px) > 45) x = this.px + (Math.random() - 0.5) * 90;
      if (Math.abs(z - this.pz) > 45) z = this.pz + (Math.random() - 0.5) * 90;
      attr.setX(i, x);
      attr.setZ(i, z);
    }
    attr.needsUpdate = true;
  }

  private getGear(speedKmh: number, topSpeed: number): number {
    if (speedKmh < 2) return 0;
    const step = topSpeed / 6;
    return Math.min(6, Math.max(1, Math.ceil(speedKmh / step)));
  }

  private formatClock(h: number): string {
    const wrapped = ((h % 24) + 24) % 24;
    const hh = Math.floor(wrapped);
    const mm = Math.floor((wrapped - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  private emitHudSnapshot(): void {
    const spec = getBikeById(this.bikeId);
    const eff = computeEffectiveBikeStats(spec, this.upgrades);
    const speedKmh = Math.abs(this.pSpeed) * 3.6;
    const gear = this.getGear(speedKmh, eff.topSpeedKmh);
    const rpmRatio = Math.min(1, gear === 0 ? 0.12 : ((speedKmh % (eff.topSpeedKmh / 5.5)) / (eff.topSpeedKmh / 5.5)) * 0.72 + (speedKmh / eff.topSpeedKmh) * 0.34);

    // Build radar entities
    const radarEntities: RadarEntity[] = [];
    for (const u of this.traffic) {
      if (Math.hypot(u.x - this.px, u.z - this.pz) < 220) {
        radarEntities.push({ x: u.x, z: u.z, type: 'traffic' });
      }
    }
    for (const p of this.police) {
      radarEntities.push({ x: p.x, z: p.z, type: 'police' });
    }
    for (const r of this.rivals) {
      radarEntities.push({ x: r.x, z: r.z, type: 'rival' });
    }
    for (const lm of LANDMARKS) {
      if (lm.type === 'petrol') radarEntities.push({ x: lm.x, z: lm.z, type: 'petrol' });
      if (lm.type === 'garage') radarEntities.push({ x: lm.x, z: lm.z, type: 'garage' });
    }
    for (const ramp of RAMPS) {
      if (Math.hypot(ramp.x - this.px, ramp.z - this.pz) < 200) {
        radarEntities.push({ x: ramp.x, z: ramp.z, type: 'ramp' });
      }
    }
    if (this.activeBeaconMesh) {
      radarEntities.push({
        x: this.activeBeaconMesh.position.x,
        z: this.activeBeaconMesh.position.z,
        type: this.activeMode === 'police_chase' ? 'safezone' : this.activeMode === 'delivery' ? 'delivery' : 'checkpoint',
      });
    }

    // Contextual interact prompt
    let interactPrompt: string | null = null;
    for (const lm of LANDMARKS) {
      if (Math.hypot(this.px - lm.x, this.pz - lm.z) < 16) {
        if (lm.type === 'petrol') interactPrompt = '[E] Refuel, Repair & Nitro';
        else if (lm.type === 'garage') interactPrompt = '[E] Open Custom Garage';
        break;
      }
    }

    let objectiveText = 'Explore all 5 Indian regions freely';
    if (this.activeMode === 'stunt') objectiveText = `Stunt Points: ${this.score} / ${this.activeMission.targetScore}`;
    else if (this.activeMode === 'traffic_challenge') objectiveText = `Near-Misses: ${this.score} / ${this.activeMission.targetScore}`;
    else if (this.activeMode === 'police_chase') objectiveText = 'Outrun Police or reach Tunnel Safehouse';
    else if (this.activeMode === 'delivery') {
      objectiveText =
        this.deliveryStage === 0
          ? 'Pickup at Bazaar Chowk'
          : `Delivery ${this.deliveryStage} / ${this.activeMission.dropoffs?.length ?? 3}`;
    } else if (this.checkpointList.length > 0) {
      objectiveText = `Checkpoint ${this.checkpointIdx + 1} / ${this.checkpointList.length}`;
    }

    const reg = getRegionAt(this.px, this.pz);
    this.callbacks.onHudUpdate({
      speedKmh,
      rpmRatio,
      gear,
      nitro: this.pNitro,
      fuel: this.pFuel,
      health: this.pHealth,
      region: reg,
      regionName: REGIONS[reg].name,
      playerX: this.px,
      playerZ: this.pz,
      playerHeading: this.pHeading,
      mode: this.activeMode,
      missionTitle: this.activeMission.title,
      objectiveText,
      timerSec: this.activeMode === 'police_chase' ? this.escapeTimer : this.missionTimer,
      score: this.score,
      targetScore: this.activeMission.targetScore ?? 0,
      combo: this.combo,
      lap: this.lap,
      totalLaps: this.totalLaps,
      checkpointIdx: this.checkpointIdx,
      totalCheckpoints: this.checkpointList.length,
      position: this.computeRacePosition(),
      totalRacers: this.rivals.length + 1 + this.remotePeers.size,
      wantedLevel: this.wantedLevel,
      escapeProgress: this.activeMode === 'police_chase' ? Math.max(0, Math.min(100, (1 - this.escapeTimer / (this.activeMission.timeLimitSec ?? 60)) * 100)) : 0,
      activeStunt: this.activeStuntLabel,
      activeStuntPoints: this.activeStuntPoints,
      interactPrompt,
      bannerMessage: this.bannerText,
      timeOfDayLabel: this.formatClock(this.settings.timeOfDay),
      weather: this.settings.weather,
      isAirborne: this.pAirborne,
      isWheelie: this.pWheelie > 0.25,
      isDrifting: this.pDriftTime > 0.15,
      isBraking: this.input.backward && this.pSpeed > 1,
      radarEntities,
      peersOnline: 1 + this.remotePeers.size,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.mpChannel?.close();
    this.audio.dispose();
    this.playerRig.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { BIKES, _camTarget, _tmpVec };
