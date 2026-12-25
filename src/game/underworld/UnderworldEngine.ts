import * as THREE from 'three';
import { createPostFx } from './postfx';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createProceduralTextures, type ProceduralTextureSet } from '../textures';
import { UnderworldAudio } from './audio';
import {
  LANDMARKS,
  MISSIONS,
  PROPERTIES,
  VEHICLES,
  WORLD_BOUND,
  getCharacterDef,
  getDistrictName,
  getOutfitDef,
  getVehicleDef,
} from './catalog';
import { buildPlayerFromDef, type CharacterRig } from './characterBuilder';
import { createSkyDome, type SkyDomeRig } from './skyDome';
import { WorldStreamingManager } from './worldStreaming';
import {
  buildMansionInteriorSuite,
  buildRavenCityWorld,
  isOutsideRavenBoundary,
  RAVEN_KEY_LOCATIONS,
  RAVEN_TRAFFIC_LOOPS,
  type GateOpenState,
  type MansionInteriorResult,
  type RavenCityWorldResult,
} from './world';
import { ExplosionEffectsManager, type ExplosionImpact } from './explosionEffects';
import { PoliceAIManager } from './policeAI';
import { TERRITORIES, getGangRankProgress } from './progressionSystem';
import { WeaponStateManager, buildWeaponModel } from './weaponSystem';
import type {
  CameraMode,
  GameSettings,
  HudState,
  MissionDef,
  NpcRole,
  RadarDot,
  SaveData,
  UiScreen,
  VehicleDef,
  WeaponId,
} from './types';
import { assetManager } from './assetManager';
import { applyExternalBikeModel } from './bikeModelLoader';
import { ProtagonistController } from './character/CharacterModel';
import {
  NPC_ACTIVE_LIMIT,
  NPC_CIVILIAN_ROSTER,
  NPC_DESPAWN_DIST_M,
  NPC_POLICE_ROSTER,
  NPC_RESPAWN_AFTER_DEATH_SEC,
  NpcActor,
  NpcModelPool,
  pickDistinctRosterSequence,
  pickReplacementRosterEntry,
  type NpcModelFile,
  type NpcRosterEntry,
} from './npc';
import { applyExternalVehicleModel } from './vehicleModelLoader';
import { buildDrivableVehicle, type DrivableVehicleRig } from './vehicleBuilder';
import {
  buildVehicleModularConfig,
  CarjackingSystem,
  createNpcReactionRecord,
  applyFirearmHitToNpc,
  applyVehicleCollisionToNpc,
  stepNpcReaction,
  solveVehicleCollision,
  VehicleComponentManager,
  VehicleDetachmentManager,
  VehicleEffectsManager,
  VehicleSeatManager,
  VehicleWheelManager,
  type NpcReactionRecord,
  type VehicleModularConfig,
} from './vehicles';

interface VehicleEntity {
  id: string;
  def: VehicleDef;
  rig: DrivableVehicleRig;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
  health: number;
  isPlayerOwned: boolean;
  isNpcDriven: boolean;
  isParked: boolean;
  isPolice: boolean;
  headlights: boolean;
  engineOn: boolean;
  saveKey?: string;
  // AI lane route
  aiAxis?: 'x' | 'z';
  aiLane?: number;
  aiDir?: 1 | -1;
  aiMin?: number;
  aiMax?: number;
  aiBaseSpeed?: number;
  aiLoopPoints?: Array<{ x: number; z: number }>;
  aiLoopIdx?: number;
  aiLoopLaneOffset?: number;
  sirenPhase: number;
  // Modular vehicle architecture systems
  modConfig?: VehicleModularConfig;
  components?: VehicleComponentManager;
  wheelMgr?: VehicleWheelManager;
  seats?: VehicleSeatManager;
  fxAccum?: number;
  hornCooldown?: number;
}

interface NpcEntity {
  id: string;
  rosterId: string;
  model: NpcModelFile;
  role: NpcRole;
  actor: NpcActor;
  x: number;
  z: number;
  heading: number;
  hp: number;
  ko: boolean;
  koTimer: number;
  state: 'patrol' | 'flee' | 'chase_player' | 'idle';
  stateTimer: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  t: number;
  dir: 1 | -1;
  speed: number;
  name: string;
  line: string;
  punchCooldown: number;
  isMissionTarget?: boolean;
  isCrewBuddy?: boolean;
  reaction?: NpcReactionRecord;
  despawned?: boolean;
  fromVehicle?: boolean;
}

interface PickupEntity {
  id: string;
  kind: 'cash' | 'medkit' | 'loot';
  value: number;
  mesh: THREE.Mesh;
  x: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
}

export interface EngineCallbacks {
  onHud: (hud: HudState) => void;
  onCashDelta: (delta: number, repDelta?: number) => void;
  onStat: (key: keyof SaveData['stats'], delta: number, isMax?: boolean) => void;
  onMissionComplete: (missionId: string, cash: number, rep: number) => void;
  onOpenModal: (screen: 'garage' | 'outfits' | 'properties' | 'missions') => void;
  onSaveVehiclePos?: (key: string, pos: { x: number; y: number; z: number; heading: number }) => void;
}

export interface ControlInput {
  moveX: number; // -1..1
  moveY: number; // -1..1 (1 = forward)
  sprint: boolean;
  jump: boolean;
  crouch: boolean;
  handbrake: boolean;
  horn: boolean;
  headlights: boolean;
  aim?: boolean;
  fire?: boolean;
}

function isSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const p = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(p) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _camSmoothedLook = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camPrevAnchor = new THREE.Vector3();
const CAMERA_MODE_LABELS = ['THIRD PERSON', 'CLOSE TP', 'FIRST PERSON', 'CINEMATIC', 'VEHICLE REAR'] as const;

function wrapAngleDiff(diff: number): number {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class UnderworldEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private postFx?: ReturnType<typeof createPostFx>;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private playerHeadlight: THREE.SpotLight;
  private atmosTimer = 1;
  private _skyColor = new THREE.Color();
  private _skySunset = new THREE.Color('#e39759');
  private _skySunrise = new THREE.Color('#f0a875');
  private _skyNight = new THREE.Color('#0c1424');
  private _skyRain = new THREE.Color('#3b4a5e');
  private _skyHaze = new THREE.Color('#cfa877');
  private _skyFog = new THREE.Color('#94a3b8');
  private fog: THREE.FogExp2;
  private textures: ProceduralTextureSet;
  private world: RavenCityWorldResult;
  private interior: MansionInteriorResult;
  private beaconGroup: THREE.Group;
  private skyDome: SkyDomeRig;
  private streaming = new WorldStreamingManager();
  private gates: GateOpenState = {
    cityGate: false,
    mansionGate: true,
  };
  private _sunDir = new THREE.Vector3(0.4, 0.5, 0.3).normalize();
  private lastFenceNotifyAt = -10;
  private audio = new UnderworldAudio();
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private disposed = false;

  // Game state
  private screen: UiScreen = 'title';
  private settings: GameSettings;
  private saveSnapshot: SaveData;
  private cityGateOpen = false;
  private mainGateOpen = true;
  private introActive = false;
  private introTimer = 0;
  private introPlayedOnce = false;

  // Player state (starts inside Arjun Mansion gate facing north toward porch)
  private playerRig: CharacterRig;
  private protagonist: ProtagonistController;
  private px: number = RAVEN_KEY_LOCATIONS.playerSpawn.x;
  private py: number = RAVEN_KEY_LOCATIONS.playerSpawn.y;
  private pz: number = RAVEN_KEY_LOCATIONS.playerSpawn.z;
  private pVy = 0;
  private pVx = 0;
  private pVz = 0;
  private pHeading = -Math.PI / 2;
  private pSpeed = 0;
  private pHealth = 100;
  private pMaxHealth = 100;
  private pStamina = 100;
  private pAirborne = false;
  private pCrouch = false;
  private pPunchTimer = 0;
  private pPunchCooldown = 0;
  private pDeadTimer = 0;
  private pPendingWastedMsg = '';
  private pShake = 0;
  private activeVehicle: VehicleEntity | null = null;
  private nearbyVehicle: VehicleEntity | null = null;
  private interactCooldown = 0;
  // Vehicle visual suspension response
  private vehSuspPitch = 0;
  private vehSuspRoll = 0;
  private vehPrevSpeed = 0;

  // GTA-Style Camera Orbit & Spring-Arm State
  private camYawOffset = 0;
  private camTargetYawOffset = 0;
  private onFootCamYaw = 0;
  private onFootTargetYaw = 0;
  private camPitch = 0.24;
  private camTargetPitch = 0.24;
  private camZoomScale = 1.0;
  private camTargetZoomScale = 1.0;
  private camSpringDist = 6.2;
  private camLastUserLookTime = -10;
  private camLookInitialized = false;
  private isDraggingCam = false;
  private camPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private camTotalDragDist = 0;
  private pointerDownTime = 0;

  // World entities
  private vehicles: VehicleEntity[] = [];
  private npcs: NpcEntity[] = [];
  private npcPool!: NpcModelPool;
  private pickups: PickupEntity[] = [];
  private signalState: 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow' = 'ns_green';
  private beaconMesh: THREE.Group | null = null;
  private beaconDiamond: THREE.Mesh | null = null;
  // Adaptive FPS auto-scaler (adjusts DPR/shadows transparently without mutating saved preset)
  private dynResScale = 1.0;
  private fpsSampleTime = 0;
  private fpsFrameCount = 0;
  private fpsLowStreak = 0;
  private fpsHighStreak = 0;

  // Combat, Weapons, Explosives & Five-Star Police AI
  private weaponMgr: WeaponStateManager;
  private equippedMesh: { group: THREE.Group; muzzleFlash: THREE.Mesh | null; dispose: () => void } | null = null;
  private fx: ExplosionEffectsManager;
  private policeAI: PoliceAIManager;
  private detachMgr!: VehicleDetachmentManager;
  private vehFx!: VehicleEffectsManager;
  private carjack = new CarjackingSystem();
  private shotSeq = 1;
  private pArmour = 100;
  private pMaxArmour = 100;
  private isAimingKey = false;
  private isFiringMouse = false;
  private firePressedOnce = false;
  private weaponWheelOpen = false;
  private hitMarkerTimer = 0;

  // Wanted System (0..5 synced with policeAI)
  private wantedLevel = 0;
  private wantedCooldown = 0;
  private policeChasing = false;
  private passiveIncomeTimer = 0;

  // Active Mission
  private activeMission: MissionDef | null = null;
  private missionCpIdx = 0;
  private missionTimer = 0;
  private missionKills = 0;
  private missionLootTaken = false;
  private resultBanner: HudState['resultBanner'] = null;
  private resultBannerTimer = 0;

  // UI Alerts
  private notification: string | null = null;
  private notifTimer = 0;
  private npcSpeech: string | null = null;
  private speechTimer = 0;
  private distanceAccum = 0;

  // Weather Rain
  private rainPoints: THREE.Points;
  private rainGeo: THREE.BufferGeometry;

  // Inputs
  private keys = new Set<string>();
  private touch: Partial<ControlInput> = {};

  constructor(container: HTMLElement, initialSave: SaveData, callbacks: EngineCallbacks) {
    this.container = container;
    this.saveSnapshot = initialSave;
    this.settings = { ...initialSave.settings };
    this.callbacks = callbacks;
    this.isSoftwareGl = isSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({ antialias: !this.isSoftwareGl, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    assetManager.configureRenderer(this.renderer);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#709bc2');
    this.fog = new THREE.FogExp2('#88afc9', 0.0022);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      2600
    );

    // Balanced lighting rig initialized BEFORE applyQualityPixelRatio
    this.hemiLight = new THREE.HemisphereLight('#a8d0f0', '#504538', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d2', 2.25);
    this.sunLight.position.set(65, 95, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const d = 72;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Single shared dynamic headlight spotlight (replaces 34+ per-vehicle SpotLights that crippled shader compile & FPS)
    this.playerHeadlight = new THREE.SpotLight(0xfff0c4, 0, 65, Math.PI * 0.22, 0.55, 1.15);
    this.scene.add(this.playerHeadlight);
    this.scene.add(this.playerHeadlight.target);

    this.applyQualityPixelRatio();

    this.textures = createProceduralTextures(this.renderer);
    this.world = buildRavenCityWorld({
      onStatus: (msg) => this.notify(msg),
    });
    this.scene.add(this.world.root);

    this.interior = buildMansionInteriorSuite();
    this.scene.add(this.interior.root);

    this.beaconGroup = new THREE.Group();
    this.beaconGroup.name = 'MissionBeaconGroup';
    this.scene.add(this.beaconGroup);

    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.root);

    // Spawn Arjun inside the Raven City v3 Mansion Gate facing north toward the front porch
    this.px = RAVEN_KEY_LOCATIONS.playerSpawn.x;
    this.py = RAVEN_KEY_LOCATIONS.playerSpawn.y;
    this.pz = RAVEN_KEY_LOCATIONS.playerSpawn.z;
    this.pHeading = RAVEN_KEY_LOCATIONS.playerSpawn.heading;
    this.onFootCamYaw = this.pHeading;
    this.onFootTargetYaw = this.pHeading;
    _camSmoothedLook.set(this.px, this.py + 1.4, this.pz);
    _camPrevAnchor.set(this.px, this.py + 1.4, this.pz);

    // Build Player Character
    const charDef = getCharacterDef(initialSave.characterId);
    const outfitDef = getOutfitDef(initialSave.equippedOutfitId);
    this.pMaxHealth = charDef.healthBonus;
    this.pHealth = charDef.healthBonus;
    this.playerRig = buildPlayerFromDef(charDef, outfitDef, this.textures.contactShadow);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.protagonist = new ProtagonistController(this.playerRig, {
      onStatus: (msg) => this.notify(msg),
      initialAppearance: {
        skin: charDef.skinColor,
        hair: charDef.hairColor,
        shirt: outfitDef.shirtColor,
        pants: outfitDef.pantsColor,
        accent: outfitDef.accentColor,
        hasCap: outfitDef.hasCap,
      },
    });
    this.scene.add(this.playerRig.root);

    // Initialize Weapons, Explosives & Five-Star Police Systems
    this.pArmour = typeof initialSave.armour === 'number' ? initialSave.armour : 100;
    this.weaponMgr = new WeaponStateManager(initialSave.equippedWeaponId ?? 'pistol');
    this.attachEquippedWeaponMesh();
    this.fx = new ExplosionEffectsManager(this.scene, {
      onExplode: (impact) => this.handleExplosionImpact(impact),
      onBeep: () => this.audio.playBeepSfx(),
      checkSolid: (x, z, r, y) => this.checkCollision(x, z, r, y),
    });
    this.policeAI = new PoliceAIManager(this.scene, this.textures.contactShadow);
    this.npcPool = NpcModelPool.getShared(this.textures.contactShadow);
    void this.npcPool.preloadAll((msg) => this.notify(msg));
    this.detachMgr = new VehicleDetachmentManager(this.scene);
    this.vehFx = new VehicleEffectsManager(this.scene);

    // Spawn vehicles (parked + active traffic), NPCs, Pickups
    this.spawnInitialVehicles();
    this.spawnNpcs();
    this.syncCrewNpcs();
    this.spawnPickups();

    // Rain particles
    const rainCount = 750;
    const rPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rPos[i * 3] = (Math.random() - 0.5) * 80;
      rPos[i * 3 + 1] = Math.random() * 40;
      rPos[i * 3 + 2] = (Math.random() - 0.5) * 80;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    this.rainPoints = new THREE.Points(
      this.rainGeo,
      new THREE.PointsMaterial({ color: 0xcbe8ff, size: 0.28, transparent: true, opacity: 0.55, depthWrite: false })
    );
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);

    this.audio.setSettings(this.settings.volume, this.settings.muted);
    this.applyAtmosphere();

    // Event Listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.addEventListener('lostpointercapture', this.handlePointerCancel);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);

    this.lastTime = performance.now();
    this.loop();
  }

  private spawnInitialVehicles(): void {
    // 1. Personal Mansion Driveway Vehicles (inside the v3 mansion gate, clear of walls & fountain)
    RAVEN_KEY_LOCATIONS.mansionDrivewaySlots.forEach((slot, idx) => {
      const saveKey = `driveway_${slot.defId}_${idx}`;
      const saved = this.saveSnapshot.savedVehiclePositions[saveKey];
      const def = getVehicleDef(slot.defId);
      const color = this.saveSnapshot.vehicleColors[def.id] || def.defaultColor;
      const rig = buildDrivableVehicle(def, {
        colorOverride: color,
        truckSign: this.textures.truckBackSign,
        shadowTex: this.textures.contactShadow,
        playerLight: false,
      });
      rig.root.rotation.order = 'YXZ';
      if (def.category === 'Motorcycle' || def.category === 'Sports Bike') {
        applyExternalBikeModel(rig, {
          colorHex: this.saveSnapshot.vehicleColors[def.id],
          targetLength: rig.length,
          onStatus: (msg) => this.notify(msg),
        });
      } else {
        applyExternalVehicleModel(rig, def, {
          colorHex: this.saveSnapshot.vehicleColors[def.id],
          isPolice: def.category === 'Police Vehicle',
          onLoaded: (modelWrapper) => this.syncLoadedVehicleHierarchy(rig, modelWrapper),
        });
      }
      const x = saved ? saved.x : slot.x;
      const y = saved ? saved.y : 0.1;
      const z = saved ? saved.z : slot.z;
      const heading = saved ? saved.heading : slot.heading;
      rig.root.position.set(x, y, z);
      rig.root.rotation.y = heading;
      this.scene.add(rig.root);
      this.vehicles.push({
        id: saveKey,
        saveKey,
        def,
        rig,
        x,
        y,
        z,
        heading,
        speed: 0,
        steer: 0,
        health: def.maxHealth,
        isPlayerOwned: true,
        isNpcDriven: false,
        isParked: true,
        isPolice: false,
        headlights: false,
        engineOn: false,
        sirenPhase: 0,
      });
    });

    // 2. Player's primary parked sedan on the south road (unowned city demo parked vehicles removed)
    const carSpawn = RAVEN_KEY_LOCATIONS.carSpawn;
    const parkedDefs: Array<{ defId: string; x: number; y?: number; z: number; heading: number; owned?: boolean }> = [
      { defId: 'city_sedan', x: carSpawn.x, y: carSpawn.y, z: carSpawn.z, heading: carSpawn.heading, owned: true }, // south road facing west along road
    ];

    parkedDefs.forEach((p, idx) => {
      const saveKey = `world_v3_${idx}_${p.defId}`;
      const saved = this.saveSnapshot.savedVehiclePositions[saveKey];
      const def = getVehicleDef(p.defId);
      const color = this.saveSnapshot.vehicleColors[def.id] || def.defaultColor;
      const rig = buildDrivableVehicle(def, {
        colorOverride: color,
        truckSign: this.textures.truckBackSign,
        shadowTex: this.textures.contactShadow,
        playerLight: false,
      });
      rig.root.rotation.order = 'YXZ';
      if (def.category === 'Motorcycle' || def.category === 'Sports Bike') {
        applyExternalBikeModel(rig, {
          colorHex: this.saveSnapshot.vehicleColors[def.id],
          targetLength: rig.length,
          onStatus: (msg) => this.notify(msg),
        });
      } else {
        applyExternalVehicleModel(rig, def, {
          colorHex: this.saveSnapshot.vehicleColors[def.id],
          isPolice: def.category === 'Police Vehicle',
          onLoaded: (modelWrapper) => this.syncLoadedVehicleHierarchy(rig, modelWrapper),
        });
      }
      const x = saved ? saved.x : p.x;
      const y = saved ? saved.y : (p.y ?? 0);
      const z = saved ? saved.z : p.z;
      const heading = saved ? saved.heading : p.heading;
      rig.root.position.set(x, y, z);
      rig.root.rotation.y = heading;
      this.scene.add(rig.root);
      this.vehicles.push({
        id: saveKey,
        saveKey,
        def,
        rig,
        x,
        y,
        z,
        heading,
        speed: 0,
        steer: 0,
        health: def.maxHealth,
        isPlayerOwned: Boolean(p.owned),
        isNpcDriven: false,
        isParked: true,
        isPolice: def.category === 'Police Vehicle',
        headlights: false,
        engineOn: false,
        sirenPhase: 0,
      });
    });

    // Active NPC Traffic patrolling closed connected v3 square-grid loops (zero dead ends)
    const loopAssignments: Array<{ defId: string; loopId: string; startIdx: number; speed?: number }> = [
      { defId: 'city_sedan', loopId: 'outer_perimeter_loop', startIdx: 0, speed: 12.5 },
      { defId: 'cargo_truck', loopId: 'outer_perimeter_loop', startIdx: 2, speed: 10.5 },
      { defId: 'city_sedan', loopId: 'downtown_north_loop', startIdx: 0, speed: 11.5 },
      { defId: 'heritage_taxi', loopId: 'downtown_north_loop', startIdx: 2, speed: 11.5 },
      { defId: 'state_bus', loopId: 'central_station_loop', startIdx: 0, speed: 10.0 },
      { defId: 'auto_rickshaw', loopId: 'central_station_loop', startIdx: 2, speed: 9.0 },
      { defId: 'thar_suv', loopId: 'east_residential_loop', startIdx: 1, speed: 11.0 },
      { defId: 'bullet_350', loopId: 'west_avenue_loop', startIdx: 0, speed: 12.0 },
      { defId: 'activa_125', loopId: 'south_inner_loop', startIdx: 1, speed: 10.0 },
    ];

    loopAssignments.forEach((assign, idx) => {
      const loop = RAVEN_TRAFFIC_LOOPS.find((l) => l.id === assign.loopId);
      if (!loop || loop.points.length < 2) return;
      const curPt = loop.points[assign.startIdx % loop.points.length];
      const nextPt = loop.points[(assign.startIdx + 1) % loop.points.length];
      const segDx = nextPt.x - curPt.x;
      const segDz = nextPt.z - curPt.z;
      const segLen = Math.hypot(segDx, segDz) || 1;
      const tx = segDx / segLen;
      const tz = segDz / segLen;
      // Right-hand lane offset relative to forward direction
      const rx = -tz * loop.laneOffset;
      const rz = tx * loop.laneOffset;
      const startX = curPt.x + tx * Math.min(28, segLen * 0.25) + rx;
      const startZ = curPt.z + tz * Math.min(28, segLen * 0.25) + rz;
      const startHeading = Math.atan2(-tx, -tz);
      const speed = assign.speed ?? loop.speed;

      const def = getVehicleDef(assign.defId);
      const rig = buildDrivableVehicle(def, {
        truckSign: this.textures.truckBackSign,
        shadowTex: this.textures.contactShadow,
        playerLight: false,
      });
      rig.root.rotation.order = 'YXZ';
      if (def.category === 'Motorcycle' || def.category === 'Sports Bike') {
        applyExternalBikeModel(rig, { targetLength: rig.length });
      } else {
        applyExternalVehicleModel(rig, def, {
          isPolice: def.category === 'Police Vehicle',
          onLoaded: (modelWrapper) => this.syncLoadedVehicleHierarchy(rig, modelWrapper),
        });
      }
      this.scene.add(rig.root);
      this.vehicles.push({
        id: `ai_${idx}_${def.id}`,
        def,
        rig,
        x: startX,
        y: 0,
        z: startZ,
        heading: startHeading,
        speed,
        steer: 0,
        health: def.maxHealth,
        isPlayerOwned: false,
        isNpcDriven: true,
        isParked: false,
        isPolice: def.category === 'Police Vehicle',
        headlights: false,
        engineOn: true,
        aiBaseSpeed: speed,
        aiLoopPoints: loop.points,
        aiLoopIdx: (assign.startIdx + 1) % loop.points.length,
        aiLoopLaneOffset: loop.laneOffset,
        sirenPhase: 0,
      });
    });

    // Ensure every spawned vehicle receives modular damage/door/wheel/seat managers
    this.vehicles.forEach((v, idx) => {
      this.ensureVehicleModules(v, v.isNpcDriven, idx);
    });
  }

  private syncLoadedVehicleHierarchy(rig: DrivableVehicleRig, modelWrapper: THREE.Object3D): void {
    const v = this.vehicles.find((item) => item.rig === rig);
    if (!v || !v.modConfig) return;
    v.components?.bindHierarchy(modelWrapper, v.modConfig);
    v.seats?.syncAnchorsFromHierarchy(modelWrapper);
  }

  private ensureVehicleModules(v: VehicleEntity, spawnOccupants = false, seed = 0): void {
    if (v.modConfig) return;
    const cfg = buildVehicleModularConfig(v.def);
    v.modConfig = cfg;
    const hierarchyRoot = (v.rig.root.userData.externalModelRoot as THREE.Object3D | undefined) ?? v.rig.root;
    v.components = new VehicleComponentManager(hierarchyRoot, cfg);
    v.wheelMgr = new VehicleWheelManager(v.rig.wheels, v.rig.frontSteerNodes, cfg.wheelRadius);
    v.seats = new VehicleSeatManager(v.rig.root, cfg, this.npcPool);
    v.seats.syncAnchorsFromHierarchy(hierarchyRoot);
    v.fxAccum = 0;
    v.hornCooldown = 0;
    if (spawnOccupants && !cfg.archCategory.startsWith('aircraft')) {
      const includePax = !cfg.isTwoWheeler ? seed % 2 === 0 : seed % 3 === 0;
      v.seats.spawnDefaultOccupants(v.isPolice, seed, includePax);
    }
  }

  private attachEquippedWeaponMesh(): void {
    if (this.equippedMesh) {
      this.playerRig.weaponMount.remove(this.equippedMesh.group);
      this.equippedMesh.dispose();
      this.equippedMesh = null;
    }
    const wDef = this.weaponMgr.getDef();
    if (this.weaponMgr.equippedId !== 'fists') {
      this.equippedMesh = buildWeaponModel(this.weaponMgr.equippedId);
      this.playerRig.weaponMount.add(this.equippedMesh.group);
    }
    this.protagonist?.syncWeapon(wDef.id, wDef.kind);
  }

  private spawnNpcs(): void {
    // 10 distinct civilians (no two adjacent share a GLB model) + 2 police (strictly npc_police.glb)
    // Stays strictly within the 12 active NPC triangle budget (~60k tris each).
    const civPick = pickDistinctRosterSequence(NPC_CIVILIAN_ROSTER, 10);
    const polPick = NPC_POLICE_ROSTER.slice(0, 2);
    let civIdx = 0;
    let polIdx = 0;

    const addNpc = (
      role: NpcRole,
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      line: string,
      speed = 1.8,
      isMissionTarget = false
    ) => {
      const entry: NpcRosterEntry =
        role === 'police'
          ? polPick[polIdx++ % polPick.length]
          : civPick[civIdx++ % civPick.length];
      const actor = this.npcPool.acquire(entry);
      actor.root.position.set(x1, 0, z1);
      const heading = Math.atan2(-(x2 - x1), -(z2 - z1));
      actor.root.rotation.y = heading;
      this.scene.add(actor.root);
      this.npcs.push({
        id: entry.id,
        rosterId: entry.id,
        model: entry.model,
        role,
        actor,
        x: x1,
        z: z1,
        heading,
        hp: role === 'gang' ? 100 : role === 'police' ? 100 : 100,
        ko: false,
        koTimer: 0,
        state: speed === 0 ? 'idle' : 'patrol',
        stateTimer: 0,
        x1,
        z1,
        x2,
        z2,
        t: Math.random(),
        dir: Math.random() > 0.5 ? 1 : -1,
        speed,
        name: entry.name,
        line,
        punchCooldown: 0,
        isMissionTarget,
        reaction: createNpcReactionRecord(speed === 0 ? 'standing' : 'walking'),
        despawned: false,
      });
    };

    // Pedestrians near Mansion, South Road, Parks & Central Station (adjacent models guaranteed distinct)
    addNpc('pedestrian', -112, 148, -112, 160, 'Your sedan is parked on the South Road!', 1.7);
    addNpc('pedestrian', -48, 160, 48, 160, 'Heading past the South City Gate.', 1.7);
    addNpc('pedestrian', -28, -96, -28, -72, 'Calm afternoon inside Central Park.', 1.5);
    addNpc('pedestrian', -84, 16, -84, 40, 'Arjun Mansion sits right across the avenue!', 1.6);
    addNpc('pedestrian', 16, -4, 48, -4, 'Central Station trains are busy today.', 1.6);
    addNpc('shopkeeper', 28, 76, 28, 76, 'Welcome to South Park! Press [F].', 0);
    addNpc('shopkeeper', 24, -4, 24, -4, 'Raven Central Station — watch the piers!', 0);

    // Police Officers (ONLY role === 'police' uses police behaviour & npc_police.glb)
    addNpc('police', 6, -56, 36, -56, 'Keep Raven City clean.', 1.5);
    addNpc('police', -48, -56, -12, -56, 'Easy on the throttle near Central Park.', 1.6);

    // Gang Mission Targets near East Parking Plaza (distinct civilian roster models)
    addNpc('gang', 124, -36, 136, -36, 'Wrong block, outsider!', 1.5, true);
    addNpc('gang', 146, -24, 156, -24, 'We run this plaza.', 1.6, true);
    addNpc('gang', 132, -14, 148, -14, 'Step up if you own the city!', 1.4, true);
  }

  private spawnPickups(): void {
    const spots: Array<{ kind: 'cash' | 'medkit'; x: number; z: number; val: number }> = [
      { kind: 'cash', x: -112, z: 112, val: 650 }, // mansion courtyard
      { kind: 'cash', x: 24, z: -26, val: 850 }, // central station
      { kind: 'cash', x: -28, z: -84, val: 1000 }, // central park
      { kind: 'cash', x: 140, z: -28, val: 1200 }, // east parking plaza
      { kind: 'cash', x: 140, z: -112, val: 1400 }, // industrial yard
      { kind: 'medkit', x: -132, z: 116, val: 45 }, // mansion pool side
      { kind: 'medkit', x: 28, z: 84, val: 45 }, // south park
      { kind: 'cash', x: 0, z: -112, val: 1000 }, // downtown plaza
    ];

    spots.forEach((s, i) => {
      const mat = new THREE.MeshStandardMaterial({
        color: s.kind === 'cash' ? 0x22c55e : 0xef4444,
        emissive: s.kind === 'cash' ? 0x16a34a : 0xdc2626,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      });
      const geo = s.kind === 'cash' ? new THREE.BoxGeometry(0.9, 0.45, 0.55) : new THREE.BoxGeometry(0.85, 0.85, 0.85);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(s.x, 0.9, s.z);
      this.scene.add(mesh);
      this.pickups.push({
        id: `pk_${i}`,
        kind: s.kind,
        value: s.val,
        mesh,
        x: s.x,
        z: s.z,
        collected: false,
        respawnTimer: 0,
      });
    });
  }

  private showBeacon(x: number, z: number, colorHex: string, radius = 10): void {
    this.clearBeacon();
    const g = new THREE.Group();
    g.position.set(x, 0.12, z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.72, radius, 28),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.25, radius * 0.42, 24),
      new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.04;
    g.add(innerRing);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.16, radius * 0.46, 85, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
    );
    pillar.position.y = 42.5;
    g.add(pillar);
    // Floating rotating diamond marker visible across districts
    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(Math.max(1.8, Math.min(3.6, radius * 0.22)), 0),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 })
    );
    diamond.position.y = 14;
    g.add(diamond);
    this.beaconDiamond = diamond;
    this.beaconMesh = g;
    this.beaconGroup.add(g);
  }

  private clearBeacon(): void {
    if (this.beaconMesh) {
      this.beaconGroup.remove(this.beaconMesh);
      this.beaconMesh = null;
      this.beaconDiamond = null;
    }
  }

  // --- PUBLIC API ---
  public setScreen(screen: UiScreen): void {
    const prev = this.screen;
    this.screen = screen;
    this.audio.unlock();
    if (screen === 'playing') {
      this.lastTime = performance.now();
      if (prev === 'title' && !this.introPlayedOnce) {
        this.introActive = true;
        this.introTimer = 0;
        this.introPlayedOnce = true;
      }
    }
  }

  public skipIntro(): void {
    if (!this.introActive) return;
    this.introActive = false;
    this.notify('Welcome to Raven City v3! Mansion porch ahead, your car is on the South Road.');
  }

  public toggleGarageDoor(): void {
    this.mainGateOpen = !this.mainGateOpen;
    this.gates.mansionGate = this.mainGateOpen;
    this.audio.playSfx('garage_door');
    this.notify(this.mainGateOpen ? 'Mansion gate opened' : 'Mansion gate closed');
  }

  public toggleEngine(): void {
    if (!this.activeVehicle) return;
    this.activeVehicle.engineOn = !this.activeVehicle.engineOn;
    if (this.activeVehicle.engineOn) {
      this.audio.playSfx('engine_start');
      this.notify(`${this.activeVehicle.def.name} engine started`);
    } else {
      this.notify(`${this.activeVehicle.def.name} engine stopped`);
    }
  }

  public syncSave(save: SaveData): void {
    const charChanged = save.characterId !== this.saveSnapshot.characterId;
    const outfitChanged = save.equippedOutfitId !== this.saveSnapshot.equippedOutfitId;
    this.saveSnapshot = save;
    this.settings = { ...save.settings };
    this.audio.setSettings(this.settings.volume, this.settings.muted);
    this.applyQualityPixelRatio();
    this.applyAtmosphere();

    if (charChanged || outfitChanged) {
      const ch = getCharacterDef(save.characterId);
      const of = getOutfitDef(save.equippedOutfitId);
      this.pMaxHealth = ch.healthBonus;
      this.pHealth = Math.min(this.pHealth, this.pMaxHealth);
      this.playerRig.applyAppearance({
        skin: ch.skinColor,
        hair: ch.hairColor,
        shirt: of.shirtColor,
        pants: of.pantsColor,
        accent: of.accentColor,
        hasCap: of.hasCap,
      });
    }
    this.syncCrewNpcs();
  }

  private syncCrewNpcs(): void {
    const desired = Math.min(3, Math.max(0, Math.round(this.saveSnapshot.crewCount ?? 0)));
    const existing = this.npcs.filter((n) => n.isCrewBuddy);
    if (existing.length === desired) return;

    if (existing.length > desired) {
      let toRemove = existing.length - desired;
      this.npcs = this.npcs.filter((n) => {
        if (n.isCrewBuddy && toRemove > 0) {
          this.npcPool.release(n.actor);
          toRemove -= 1;
          return false;
        }
        return true;
      });
      return;
    }

    const activeIds = new Set(this.npcs.map((n) => n.rosterId));
    const crewCandidates = NPC_CIVILIAN_ROSTER.filter((e) => !activeIds.has(e.id));
    for (let i = existing.length; i < desired; i++) {
      const ang = (i / Math.max(1, desired)) * Math.PI * 2;
      const sx = this.px + Math.cos(ang) * 3.2;
      const sz = this.pz + Math.sin(ang) * 3.2;
      const entry = crewCandidates[i % crewCandidates.length] ?? NPC_CIVILIAN_ROSTER[(20 + i) % NPC_CIVILIAN_ROSTER.length];
      const actor = this.npcPool.acquire(entry);
      actor.root.position.set(sx, 0, sz);
      actor.root.rotation.y = this.pHeading;
      this.scene.add(actor.root);
      this.npcs.push({
        id: `crew_${entry.id}_${i}`,
        rosterId: entry.id,
        model: entry.model,
        role: 'gang',
        actor,
        x: sx,
        z: sz,
        heading: this.pHeading,
        hp: 140,
        ko: false,
        koTimer: 0,
        state: 'patrol',
        stateTimer: 0,
        x1: sx,
        z1: sz,
        x2: sx,
        z2: sz,
        t: 0,
        dir: 1,
        speed: 4.8,
        name: entry.name,
        line: 'Got your back, boss!',
        punchCooldown: 0,
        isCrewBuddy: true,
        reaction: createNpcReactionRecord('walking'),
      });
    }
  }

  public setTouchInput(partial: Partial<ControlInput>): void {
    Object.assign(this.touch, partial);
  }

  public spawnOwnedVehicle(defId: string, colorOverride?: string): void {
    const def = getVehicleDef(defId);
    if (def.category === 'Airplane' || defId === 'sky_plane') {
      this.notify('No runway in Raven City v3 — aircraft disabled.');
      return;
    }
    const sx = this.px - Math.sin(this.pHeading) * 5;
    const sz = this.pz - Math.cos(this.pHeading) * 5;
    const rig = buildDrivableVehicle(def, {
      colorOverride: colorOverride || this.saveSnapshot.vehicleColors[defId] || def.defaultColor,
      truckSign: this.textures.truckBackSign,
      shadowTex: this.textures.contactShadow,
      playerLight: false,
    });
    rig.root.rotation.order = 'YXZ';
    if (def.category === 'Motorcycle' || def.category === 'Sports Bike') {
      applyExternalBikeModel(rig, {
        colorHex: colorOverride || this.saveSnapshot.vehicleColors[defId],
        targetLength: rig.length,
        onStatus: (msg) => this.notify(msg),
      });
    } else {
      applyExternalVehicleModel(rig, def, {
        colorHex: colorOverride || this.saveSnapshot.vehicleColors[defId],
        isPolice: def.category === 'Police Vehicle',
        onLoaded: (modelWrapper) => this.syncLoadedVehicleHierarchy(rig, modelWrapper),
      });
    }
    rig.root.position.set(sx, 0, sz);
    rig.root.rotation.y = this.pHeading;
    this.scene.add(rig.root);
    const v: VehicleEntity = {
      id: `spawn_${Date.now()}_${defId}`,
      def,
      rig,
      x: sx,
      y: 0,
      z: sz,
      heading: this.pHeading,
      speed: 0,
      steer: 0,
      health: def.maxHealth,
      isPlayerOwned: true,
      isNpcDriven: false,
      isParked: true,
      isPolice: def.category === 'Police Vehicle',
      headlights: false,
      engineOn: false,
      sirenPhase: 0,
    };
    this.vehicles.push(v);
    this.notify(`${def.name} delivered near you!`);
  }

  public recolorVehicle(defId: string, hex: string): void {
    for (const v of this.vehicles) {
      if (v.def.id === defId && (v.isPlayerOwned || v === this.activeVehicle)) {
        v.rig.setColor(hex);
      }
    }
  }

  public fastTravel(x: number, z: number, heading = 0): void {
    if (this.activeVehicle) {
      this.activeVehicle.x = x;
      this.activeVehicle.z = z;
      this.activeVehicle.heading = heading;
      this.activeVehicle.speed = 0;
      this.activeVehicle.rig.root.position.set(x, 0, z);
      this.activeVehicle.rig.root.rotation.y = heading;
    }
    this.px = x;
    this.pz = z;
    this.pHeading = heading;
    this.onFootCamYaw = heading;
    this.camYawOffset = 0;
    this.playerRig.root.position.set(x, 0, z);
    this.notify(`Traveled to ${getDistrictName(x, z)}`);
  }

  public startMission(mission: MissionDef): void {
    this.audio.unlock();
    this.activeMission = mission;
    this.missionCpIdx = 0;
    this.missionTimer = mission.timeLimitSec;
    this.missionKills = 0;
    this.missionLootTaken = false;
    this.resultBanner = null;
    this.resultBannerTimer = 0;

    if (mission.spawnPos) {
      this.exitVehicleIfInside();
      this.px = mission.spawnPos.x;
      this.pz = mission.spawnPos.z;
      this.pHeading = mission.spawnPos.heading;
      this.onFootCamYaw = mission.spawnPos.heading;
      this.camYawOffset = 0;
      this.playerRig.root.position.set(this.px, 0, this.pz);
      if (mission.spawnVehicleId) {
        this.spawnOwnedVehicle(mission.spawnVehicleId);
      }
    }

    if (mission.wantedOnStart) {
      this.setWantedLevel(mission.wantedOnStart);
    }

    if (mission.kind === 'gang_rivalry') {
      // Revive gang targets
      for (const n of this.npcs) {
        if (n.role === 'gang') {
          n.ko = false;
          n.hp = 70;
          n.state = 'chase_player';
        }
      }
    }

    if (mission.checkpoints.length > 0) {
      const cp = mission.checkpoints[0];
      this.showBeacon(cp.x, cp.z, mission.kind === 'robbery' ? '#facc15' : '#f59e0b', cp.radius ?? 12);
    }
    this.notify(`Mission Started: ${mission.title}`);
    this.setScreen('playing');
  }

  public cancelMission(): void {
    this.activeMission = null;
    this.clearBeacon();
    this.notify('Mission cancelled');
  }

  public cycleCamera(): CameraMode {
    const next = ((this.settings.cameraMode + 1) % 5) as CameraMode;
    this.settings.cameraMode = next;
    this.camTargetPitch = next === 2 ? 0.02 : next === 4 ? 0.14 : next === 3 ? 0.16 : next === 1 ? 0.2 : 0.26;
    this.notify(CAMERA_MODE_LABELS[next]);
    return next;
  }

  public rotateCameraByDelta(dx: number, dy: number, isMouse = false): void {
    const baseSens = 0.0055 * (this.settings.cameraSensitivity || 1);
    const mult = isMouse ? (this.settings.mouseSensitivity || 1) : 1.15;
    const ySign = this.settings.invertY ? -1 : 1;
    const yawStep = dx * baseSens * mult;
    const pitchStep = dy * baseSens * mult * 0.72 * ySign;
    if (this.activeVehicle) {
      this.camTargetYawOffset = THREE.MathUtils.clamp(this.camTargetYawOffset - yawStep, -Math.PI, Math.PI);
    } else {
      this.onFootTargetYaw -= yawStep;
    }
    const minP = this.settings.cameraMode === 2 ? -0.38 : -0.22;
    const maxP = this.settings.cameraMode === 2 ? 0.55 : 1.05;
    this.camTargetPitch = THREE.MathUtils.clamp(this.camTargetPitch + pitchStep, minP, maxP);
    this.camLastUserLookTime = this.elapsed;
  }

  public zoomCamera(delta: number): void {
    this.camTargetZoomScale = THREE.MathUtils.clamp(this.camTargetZoomScale + delta, 0.58, 1.85);
  }

  public triggerEnterExit(): void {
    if (this.screen !== 'playing' || this.pDeadTimer > 0) return;
    if (this.carjack.active) return;
    if (this.activeVehicle) {
      this.exitVehicleIfInside();
      return;
    }
    if (this.nearbyVehicle) {
      const v = this.nearbyVehicle;
      this.ensureVehicleModules(v, v.isNpcDriven, 0);
      if (Math.abs(v.speed) > 11.5) {
        this.notify('Vehicle is moving too fast to steal!');
        return;
      }
      // Animated non-teleporting entry / carjacking sequence
      const doorPos = v.seats?.getDriverExitWorldPos(v.x, v.z, v.heading) ?? { x: v.x, z: v.z };
      const started = this.carjack.start({
        vehicleId: v.id,
        vehicleSpeedMs: v.speed,
        isOccupied: v.isNpcDriven || Boolean(v.seats?.hasDriver()),
        isTwoWheeler: Boolean(v.modConfig?.isTwoWheeler),
        playerX: this.px,
        playerZ: this.pz,
        doorX: doorPos.x,
        doorZ: doorPos.z,
      });
      if (started) {
        v.speed = Math.min(v.speed, 2.5);
        this.notify(v.isNpcDriven ? `Stopping ${v.def.name}...` : `Entering ${v.def.name}...`);
      } else {
        this.enterVehicle(v);
      }
    }
  }

  public triggerInteract(): void {
    if (this.screen !== 'playing' || this.interactCooldown > 0) return;
    this.interactCooldown = 0.6;

    // 1. Mission robbery safe interaction
    if (this.activeMission?.kind === 'robbery' && !this.missionLootTaken) {
      const cp = this.activeMission.checkpoints[0];
      if (Math.hypot(this.px - cp.x, this.pz - cp.z) < 14) {
        this.missionLootTaken = true;
        this.missionCpIdx = 1;
        this.setWantedLevel(3);
        this.audio.playSfx('alert');
        this.showBeacon(this.activeMission.checkpoints[1].x, this.activeMission.checkpoints[1].z, '#22c55e', 16);
        this.notify('Gold briefcase secured! Escape to your Safe House!');
        return;
      }
    }

    // 1b. Mansion Interior Exit Door -> step onto actual GLB Mansion Front Porch
    if (
      this.interior.isInside(this.px, this.py, this.pz) &&
      Math.hypot(this.px - this.interior.exitDoorPos.x, this.pz - this.interior.exitDoorPos.z) < 4.5
    ) {
      const porch = RAVEN_KEY_LOCATIONS.mansionFrontPorch;
      this.px = porch.x;
      this.py = porch.y;
      this.pz = porch.z;
      this.pHeading = porch.heading;
      this.onFootCamYaw = porch.heading;
      this.onFootTargetYaw = porch.heading;
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.audio.playSfx('door');
      this.notify('Exited to Arjun Mansion garden — garage on your left, city gate ahead!');
      return;
    }

    // 1c. Mansion Front Door (outside) -> Enter Interior Suite (heal, armour, refill, clear wanted)
    if (
      !this.interior.isInside(this.px, this.py, this.pz) &&
      Math.hypot(this.px - RAVEN_KEY_LOCATIONS.mansionFrontDoor.x, this.pz - RAVEN_KEY_LOCATIONS.mansionFrontDoor.z) < 5.5
    ) {
      this.px = this.interior.exitDoorPos.x;
      this.py = this.interior.exitDoorPos.y;
      this.pz = this.interior.exitDoorPos.z - 2.0;
      this.pHeading = 0;
      this.onFootCamYaw = 0;
      this.onFootTargetYaw = 0;
      this.pHealth = this.pMaxHealth;
      this.pArmour = this.pMaxArmour;
      this.weaponMgr.refillAll();
      this.setWantedLevel(0);
      this.audio.playSfx('door');
      this.notify('Entered Arjun Mansion — Health, Armour & Ammo restored!');
      return;
    }

    // 1d. Mansion Swimming Pool interaction
    if (Math.hypot(this.px - RAVEN_KEY_LOCATIONS.mansionPool.x, this.pz - RAVEN_KEY_LOCATIONS.mansionPool.z) < 12) {
      this.pHealth = this.pMaxHealth;
      this.pStamina = 100;
      this.audio.playSfx('cash');
      this.notify('Relaxed at the mansion pool — Stamina & Health restored!');
      return;
    }

    // 1e. Mansion Gate & South City Gate (animated GLB hinges + live rotating box colliders)
    if (Math.hypot(this.px - RAVEN_KEY_LOCATIONS.mansionGate.x, this.pz - RAVEN_KEY_LOCATIONS.mansionGate.z) < 14) {
      this.mainGateOpen = !this.mainGateOpen;
      this.gates.mansionGate = this.mainGateOpen;
      this.audio.playSfx('garage_door');
      this.notify(this.mainGateOpen ? 'Mansion gate opened' : 'Mansion gate closed');
      return;
    }
    if (Math.hypot(this.px - RAVEN_KEY_LOCATIONS.cityGate.x, this.pz - RAVEN_KEY_LOCATIONS.cityGate.z) < 16) {
      this.cityGateOpen = !this.cityGateOpen;
      this.gates.cityGate = this.cityGateOpen;
      this.audio.playSfx('garage_door');
      this.notify(this.cityGateOpen ? 'South City Gate opened' : 'South City Gate closed');
      return;
    }

    // 2. Landmark interactions (Mall / Safehouse / Mansion)
    for (const lm of LANDMARKS) {
      if (Math.hypot(this.px - lm.x, this.pz - lm.z) < 18) {
        if (lm.type === 'mall') {
          this.callbacks.onOpenModal('outfits');
          return;
        }
        if (lm.type === 'safehouse' || lm.type === 'mansion') {
          this.pHealth = this.pMaxHealth;
          this.pArmour = this.pMaxArmour;
          this.weaponMgr.refillAll();
          this.setWantedLevel(0);
          this.notify('Resting at home — Health, Armour & Ammo restored, Wanted cleared!');
          return;
        }
      }
    }

    // 3. Nearby NPC interaction
    for (const n of this.npcs) {
      if (n.ko) continue;
      if (Math.hypot(this.px - n.x, this.pz - n.z) < 4.5) {
        this.npcSpeech = `${n.name}: "${n.line}"`;
        this.speechTimer = 3.8;
        this.audio.playSfx('click');
        if (n.role === 'shopkeeper') {
          this.pHealth = Math.min(this.pMaxHealth, this.pHealth + 25);
        }
        return;
      }
    }
  }

  public triggerPunch(): void {
    if (this.screen !== 'playing' || this.activeVehicle || this.pDeadTimer > 0 || this.pPunchCooldown > 0) return;
    this.pPunchTimer = 0.28;
    this.pPunchCooldown = 0.42;
    this.protagonist.triggerPunch();
    this.audio.playSfx('punch');

    const ch = getCharacterDef(this.saveSnapshot.characterId);
    const fx = this.px - Math.sin(this.pHeading) * 1.6;
    const fz = this.pz - Math.cos(this.pHeading) * 1.6;

    for (const n of this.npcs) {
      if (n.ko) continue;
      if (Math.hypot(n.x - fx, n.z - fz) < 2.4) {
        n.hp -= ch.meleeBonus;
        this.audio.playSfx('hit');
        this.pShake = 0.22;
        if (n.hp <= 0) {
          n.ko = true;
          n.koTimer = 14;
          this.callbacks.onStat('knockouts', 1);
          this.callbacks.onCashDelta(n.role === 'gang' ? 450 : 120, n.role === 'gang' ? 40 : 10);
          this.notify(`Knocked out ${n.name}!`);
          if (n.role === 'gang' && this.activeMission?.kind === 'gang_rivalry') {
            this.missionKills += 1;
            if (this.missionKills >= (this.activeMission.targetCount ?? 3)) {
              this.finishMission(true, 'Red Cobra turf cleared!');
            }
          }
          if (n.role === 'police') {
            this.raiseWantedLevel(2);
          } else {
            this.raiseWantedLevel(1);
          }
        } else if (n.role === 'gang' || n.role === 'police' || n.role === 'guard') {
          n.state = 'chase_player';
        } else {
          n.state = 'flee';
          n.stateTimer = 8;
        }
        break;
      }
    }
  }

  public switchVehicleQuick(): void {
    const owned = this.saveSnapshot.ownedVehicles;
    if (owned.length === 0) return;
    const curId = this.activeVehicle?.def.id;
    const idx = curId ? owned.indexOf(curId) : -1;
    const nextId = owned[(idx + 1) % owned.length];
    if (this.activeVehicle) this.exitVehicleIfInside();
    this.spawnOwnedVehicle(nextId);
  }

  private enterVehicle(v: VehicleEntity): void {
    this.activeVehicle = v;
    v.isParked = false;
    v.engineOn = true;
    const wasNpcOwned = v.isNpcDriven;
    v.isNpcDriven = false;
    this.audio.playSfx('door');
    this.audio.playSfx('engine_start');
    this.playerRig.root.visible = false;
    this.px = v.x;
    this.py = v.y;
    this.pz = v.z;
    this.pHeading = v.heading;
    this.camYawOffset = 0;
    this.camTargetYawOffset = 0;
    this.camTargetPitch = this.settings.cameraMode === 2 ? 0.02 : 0.22;
    this.vehPrevSpeed = v.speed;
    this.vehSuspPitch = 0;
    this.vehSuspRoll = 0;

    if (wasNpcOwned || v.isPolice || v.def.category === 'Army Vehicle') {
      this.callbacks.onStat('vehiclesStolen', 1);
      this.raiseWantedLevel(v.isPolice || v.def.category === 'Army Vehicle' ? 2 : 1);
      this.notify(`Took control of ${v.def.name}! Police alerted.`);
      for (const n of this.npcs) {
        if (!n.ko && n.role === 'pedestrian' && Math.hypot(n.x - v.x, n.z - v.z) < 18) {
          n.state = 'flee';
          n.stateTimer = 7;
        }
      }
    } else if (v.rig.isAircraft) {
      this.notify(`${v.def.name} ready! Space = Climb, Z = Descend, K = Engine`);
    } else {
      this.notify(`Entered ${v.def.name} · K = Engine · G = Garage Door`);
    }
  }

  private exitVehicleIfInside(): void {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    if (v.rig.isAircraft && v.y > 4) {
      this.notify('Land closer to the ground before exiting!');
      return;
    }
    v.isParked = true;
    v.speed = 0;
    v.y = Math.max(0, v.y < 1.2 ? 0 : v.y);
    v.engineOn = false;
    v.rig.root.position.y = v.y;
    v.rig.root.rotation.x = 0;
    v.rig.root.rotation.z = 0;
    v.rig.setLights(v.headlights, false);
    this.playerHeadlight.intensity = 0;
    if (v.saveKey) {
      this.callbacks.onSaveVehiclePos?.(v.saveKey, { x: v.x, y: v.y, z: v.z, heading: v.heading });
    }
    const sideOff = v.rig.width * 0.5 + 1.15;
    const primaryExit = v.seats?.getDriverExitWorldPos(v.x, v.z, v.heading);
    const candidates: Array<[number, number]> = [
      ...(primaryExit ? ([[primaryExit.x, primaryExit.z]] as Array<[number, number]>) : []),
      [v.x + Math.cos(v.heading) * sideOff, v.z - Math.sin(v.heading) * sideOff],
      [v.x - Math.cos(v.heading) * sideOff, v.z + Math.sin(v.heading) * sideOff],
      [v.x + Math.sin(v.heading) * 3.4, v.z + Math.cos(v.heading) * 3.4],
      [v.x - Math.sin(v.heading) * 3.4, v.z - Math.cos(v.heading) * 3.4],
    ];
    let exitX = v.x;
    let exitZ = v.z;
    let foundExit = false;
    for (const [cx, cz] of candidates) {
      if (!this.checkCollision(cx, cz, 0.55, v.y) && !this.isPointInsideAnyVehicleOBB(cx, cz, 0.45, v)) {
        exitX = cx;
        exitZ = cz;
        foundExit = true;
        break;
      }
    }
    if (!foundExit) {
      const safe = this.world.findSafeClearPosition(v.x + sideOff, v.z, 0.55, v.y, 12);
      exitX = safe.x;
      exitZ = safe.z;
    }
    this.px = exitX;
    this.pz = exitZ;
    this.py = v.y;
    this.pHeading = v.heading;
    this.pVx = 0;
    this.pVz = 0;
    this.onFootCamYaw = v.heading;
    this.onFootTargetYaw = v.heading;
    this.camYawOffset = 0;
    this.camTargetYawOffset = 0;
    this.camTargetPitch = this.settings.cameraMode === 2 ? 0.02 : 0.24;
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.visible = true;
    this.activeVehicle = null;
    this.audio.playSfx('door');
  }

  // --- WEAPON & COMBAT PUBLIC API ---
  public selectWeapon(id: WeaponId): void {
    const changed = this.weaponMgr.equip(id);
    if (changed) {
      this.attachEquippedWeaponMesh();
      this.audio.playSfx('click');
      this.notify(`Equipped ${this.weaponMgr.getDef().name}`);
    }
  }

  public cycleWeapon(dir: 1 | -1 = 1): void {
    const id = this.weaponMgr.cycle(dir);
    this.attachEquippedWeaponMesh();
    this.audio.playSfx('click');
    this.notify(`Equipped ${this.weaponMgr.getDef(id).name}`);
  }

  public setAiming(aiming: boolean): void {
    this.isAimingKey = aiming;
  }

  public setWeaponWheelOpen(open: boolean): void {
    this.weaponWheelOpen = open;
    if (open) {
      this.isFiringMouse = false;
    }
  }

  public triggerReload(): void {
    if (this.screen !== 'playing' || this.activeVehicle) return;
    if (this.weaponMgr.startReload()) {
      this.audio.playReloadSfx();
      this.notify(`Reloading ${this.weaponMgr.getDef().shortName}...`);
    }
  }

  public triggerThrowGrenade(): void {
    if (this.screen !== 'playing' || this.activeVehicle) return;
    if (this.weaponMgr.equippedId !== 'grenade' && this.weaponMgr.equippedId !== 'sticky_bomb') {
      this.selectWeapon('grenade');
    }
    this.fireCurrentWeapon();
  }

  public triggerDetonateStickies(): void {
    const count = this.fx.detonateStickies();
    if (count > 0) {
      this.notify(`Detonated ${count} sticky charge${count > 1 ? 's' : ''}!`);
    }
  }

  public triggerWave(): void {
    if (this.screen !== 'playing' || this.activeVehicle || this.pDeadTimer > 0 || this.introActive) return;
    this.protagonist.triggerWave();
  }

  public triggerFireTap(): void {
    if (this.screen !== 'playing' || this.activeVehicle || this.pDeadTimer > 0) return;
    this.fireCurrentWeapon();
  }

  public refillAmmo(): void {
    this.weaponMgr.refillAll();
    this.audio.playReloadSfx();
    this.notify('All weapons reloaded & reserve ammo filled!');
  }

  private getAimOriginAndDir(): { origin: THREE.Vector3; dir: THREE.Vector3 } {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const origin = new THREE.Vector3(this.px, this.py + (this.pCrouch ? 1.15 : 1.52), this.pz);
    origin.addScaledVector(dir, 0.9);
    return { origin, dir };
  }

  private fireCurrentWeapon(): void {
    if (this.screen !== 'playing' || this.activeVehicle || this.introActive || this.weaponWheelOpen || this.pDeadTimer > 0) return;
    const def = this.weaponMgr.getDef();
    if (def.id === 'fists') {
      this.triggerPunch();
      return;
    }

    const res = this.weaponMgr.tryFire();
    if (res === 'empty') {
      this.audio.playEmptySfx();
      this.notify('Out of ammo! Visit Mansion / Safehouse to refill.');
      return;
    }
    if (res === 'reloading' || res === 'busy') return;

    this.protagonist.triggerShoot(this.pSpeed > 0.35);
    this.audio.playWeaponSfx(def.id);
    // Align player body smoothly with camera look direction when firing
    this.pHeading = this.onFootCamYaw;
    const { origin, dir } = this.getAimOriginAndDir();
    const upgradeLvl = Math.max(0, Math.min(3, this.saveSnapshot.weaponUpgrades?.[def.id] ?? 0));
    const dmgMult = 1 + upgradeLvl * 0.18;
    const scaledDamage = def.damage * dmgMult;

    if (def.id === 'rpg') {
      this.pShake = Math.max(this.pShake, 0.34);
      this.fx.spawnRpgRocket(origin, dir, scaledDamage, def.blastRadius ?? 12);
      this.raiseWantedLevel(3);
      return;
    }
    if (def.id === 'grenade') {
      this.fx.spawnThrowable('grenade', origin, dir, scaledDamage, def.blastRadius ?? 10);
      this.raiseWantedLevel(2);
      return;
    }
    if (def.id === 'sticky_bomb') {
      this.fx.spawnThrowable('sticky', origin, dir, scaledDamage, def.blastRadius ?? 11.5);
      this.raiseWantedLevel(2);
      this.notify('Sticky charge planted! Press [B] to detonate.');
      return;
    }

    // Hitscan projectile raycast for guns
    this.pShake = Math.max(this.pShake, def.id === 'sniper_rifle' ? 0.28 : def.id === 'shotgun' || def.id === 'revolver' ? 0.2 : 0.08);
    let anyHit = false;
    const targetsHeliAndPolice = this.policeAI.getDamageTargets();

    for (let p = 0; p < def.pellets; p++) {
      const sDir = dir.clone();
      if (def.spread > 0) {
        sDir.x += (Math.random() - 0.5) * def.spread;
        sDir.y += (Math.random() - 0.5) * def.spread * 0.7;
        sDir.z += (Math.random() - 0.5) * def.spread;
        sDir.normalize();
      }
      let bestDist = def.range;
      let hitKind: 'none' | 'npc' | 'police' | 'vehicle' | 'wall' = 'none';
      let hitNpc: NpcEntity | null = null;
      let hitPoliceId = '';
      let hitVeh: VehicleEntity | null = null;

      // Test NPCs
      for (const n of this.npcs) {
        if (n.ko || n.isCrewBuddy) continue;
        const toX = n.x - origin.x;
        const toY = 1.0 - origin.y;
        const toZ = n.z - origin.z;
        const proj = toX * sDir.x + toY * sDir.y + toZ * sDir.z;
        if (proj < 0.4 || proj > bestDist) continue;
        const cx = origin.x + sDir.x * proj;
        const cy = origin.y + sDir.y * proj;
        const cz = origin.z + sDir.z * proj;
        if (Math.hypot(cx - n.x, cz - n.z) < 0.85 && cy >= -0.2 && cy <= 2.3) {
          bestDist = proj;
          hitKind = 'npc';
          hitNpc = n;
        }
      }

      // Test active police vehicles & helicopters
      for (const t of targetsHeliAndPolice) {
        const toX = t.x - origin.x;
        const toY = t.y + (t.kind === 'heli' ? 1.2 : 1.0) - origin.y;
        const toZ = t.z - origin.z;
        const proj = toX * sDir.x + toY * sDir.y + toZ * sDir.z;
        if (proj < 0.5 || proj > bestDist) continue;
        const cx = origin.x + sDir.x * proj;
        const cy = origin.y + sDir.y * proj;
        const cz = origin.z + sDir.z * proj;
        if (Math.hypot(cx - t.x, cz - t.z) < t.radius && Math.abs(cy - (t.y + 1.1)) < (t.kind === 'heli' ? 2.6 : 1.9)) {
          bestDist = proj;
          hitKind = 'police';
          hitPoliceId = t.id;
        }
      }

      // Test city traffic & parked vehicles
      for (const v of this.vehicles) {
        if (v === this.activeVehicle) continue;
        const toX = v.x - origin.x;
        const toY = v.y + 1.0 - origin.y;
        const toZ = v.z - origin.z;
        const proj = toX * sDir.x + toY * sDir.y + toZ * sDir.z;
        if (proj < 0.8 || proj > bestDist) continue;
        const cx = origin.x + sDir.x * proj;
        const cy = origin.y + sDir.y * proj;
        const cz = origin.z + sDir.z * proj;
        if (Math.hypot(cx - v.x, cz - v.z) < v.rig.width * 0.72 + 0.5 && Math.abs(cy - (v.y + 1.0)) < 1.8) {
          bestDist = proj;
          hitKind = 'vehicle';
          hitVeh = v;
        }
      }

      // Quick wall step check for bullet sparks
      for (let d = 2.0; d < bestDist; d += 3.0) {
        const wx = origin.x + sDir.x * d;
        const wy = origin.y + sDir.y * d;
        const wz = origin.z + sDir.z * d;
        if (this.checkCollision(wx, wz, 0.25, wy)) {
          bestDist = d;
          hitKind = 'wall';
          break;
        }
      }

      const endPt = origin.clone().addScaledVector(sDir, bestDist);
      this.fx.spawnTracer(origin, endPt, def.id === 'sniper_rifle' ? 0x86efac : 0xfef08a);

      if (hitKind === 'npc' && hitNpc) {
        anyHit = true;
        this.handleFirearmHitOnNpc(hitNpc, `shot_${this.shotSeq}_${p}`);
        this.fx.spawnImpactSpark(endPt.x, endPt.y, endPt.z, 0xf87171);
      } else if (hitKind === 'police' && hitPoliceId) {
        anyHit = true;
        const destroyed = this.policeAI.damageUnit(hitPoliceId, scaledDamage);
        this.fx.spawnImpactSpark(endPt.x, endPt.y, endPt.z, 0xfbbf24);
        if (destroyed) {
          this.fx.triggerExplosion(endPt.x, endPt.y, endPt.z, 9.5, 95, 'grenade');
          this.callbacks.onCashDelta(650, 90);
          this.notify('Pursuit unit disabled! +₹650');
          this.raiseWantedLevel(Math.min(5, this.wantedLevel + 1));
        }
      } else if (hitKind === 'vehicle' && hitVeh) {
        anyHit = true;
        this.ensureVehicleModules(hitVeh);
        // If shooting an occupied traffic vehicle, stop the car, move driver outside the door, and play Death!
        if (hitVeh.seats?.hasDriver() && (hitVeh.isNpcDriven || hitVeh.seats.getDriver())) {
          const driver = hitVeh.seats.removeDriver();
          if (driver) {
            hitVeh.speed = 0;
            hitVeh.isNpcDriven = false;
            hitVeh.isParked = true;
            hitVeh.engineOn = false;
            hitVeh.components?.doors.setDoorOpen('doorFL', true);
            const exit = hitVeh.seats.getDriverExitWorldPos(hitVeh.x, hitVeh.z, hitVeh.heading);
            driver.actor.root.position.set(exit.x, 0, exit.z);
            driver.actor.root.rotation.y = hitVeh.heading + Math.PI * 0.5;
            driver.actor.root.visible = true;
            this.scene.add(driver.actor.root);
            driver.actor.triggerDeath();
            const deadRec = createNpcReactionRecord('dead');
            deadRec.hp = 0;
            deadRec.deathTimer = NPC_RESPAWN_AFTER_DEATH_SEC;
            this.npcs.push({
              id: `drv_${driver.rosterEntry.id}_${Date.now()}`,
              rosterId: driver.rosterEntry.id,
              model: driver.rosterEntry.model,
              role: driver.rosterEntry.role === 'police' ? 'police' : 'driver',
              actor: driver.actor,
              x: exit.x,
              z: exit.z,
              heading: hitVeh.heading + Math.PI * 0.5,
              hp: 0,
              ko: true,
              koTimer: NPC_RESPAWN_AFTER_DEATH_SEC,
              state: 'idle',
              stateTimer: 0,
              x1: exit.x,
              z1: exit.z,
              x2: exit.x,
              z2: exit.z,
              t: 0,
              dir: 1,
              speed: 0,
              name: driver.rosterEntry.name,
              line: '',
              punchCooldown: 0,
              reaction: deadRec,
              despawned: false,
              fromVehicle: true,
            });
            this.notify(`${driver.rosterEntry.name} down!`);
            this.raiseWantedLevel(driver.isPolice ? 2 : 1);
          }
        }
        const dmgRes = hitVeh.components?.applyLocalizedImpact('front', 8, 1, sDir.x, sDir.z, this.detachMgr, 12);
        hitVeh.health = Math.max(0, hitVeh.health - scaledDamage * 0.7);
        this.vehFx.emitSparks(endPt.x, endPt.y, endPt.z, 6);
        if ((dmgRes?.brokenGlass.length ?? 0) > 0) this.vehFx.emitGlass(endPt.x, endPt.y, endPt.z, 8);
        if ((hitVeh.health <= 0 || dmgRes?.becameCritical) && !hitVeh.isPlayerOwned) {
          hitVeh.health = 0;
          if (hitVeh.components) hitVeh.components.damage.exploded = true;
          this.fx.triggerExplosion(hitVeh.x, hitVeh.y + 0.8, hitVeh.z, 9, 100, 'grenade');
          this.raiseWantedLevel(2);
        }
      } else if (hitKind === 'wall') {
        this.fx.spawnImpactSpark(endPt.x, endPt.y, endPt.z, 0xe2e8f0);
      }
    }
    this.shotSeq += 1;

    if (anyHit) {
      this.hitMarkerTimer = 0.16;
      this.audio.playHitMarkerSfx();
    }

    // Gunshots alert nearby civilians & police (only role === 'police' uses police chase)
    for (const n of this.npcs) {
      if (!n.ko && !n.isCrewBuddy && Math.hypot(n.x - this.px, n.z - this.pz) < 34) {
        if (n.role === 'police' || n.role === 'gang') {
          n.state = 'chase_player';
        } else {
          n.state = 'flee';
          n.stateTimer = 8;
        }
      }
    }
    this.raiseWantedLevel(1);
  }

  private handleFirearmHitOnNpc(n: NpcEntity, projectileId: string): void {
    if (!n.reaction) n.reaction = createNpcReactionRecord();
    const outcome = applyFirearmHitToNpc(n.reaction, projectileId);
    if (!outcome.accepted) return;

    n.hp = outcome.newHealth;
    if (outcome.died) {
      n.ko = true;
      n.koTimer = NPC_RESPAWN_AFTER_DEATH_SEC;
      n.actor.triggerDeath();
      this.callbacks.onStat('knockouts', 1);
      this.callbacks.onCashDelta(n.role === 'gang' ? 450 : 120, n.role === 'gang' ? 40 : 10);
      this.notify(`${n.name} down!`);
      if (n.role === 'gang' && this.activeMission?.kind === 'gang_rivalry') {
        this.missionKills += 1;
        if (this.missionKills >= (this.activeMission.targetCount ?? 3)) {
          this.finishMission(true, 'Red Cobra turf cleared!');
        }
      }
      if (outcome.triggersWanted) {
        this.raiseWantedLevel(n.role === 'police' ? 2 : 1);
      }
    } else if (outcome.flee) {
      n.actor.triggerHitReact();
      n.state = n.role === 'police' ? 'chase_player' : 'flee';
      n.stateTimer = 14;
      if (outcome.triggersWanted && n.role === 'police') {
        this.raiseWantedLevel(2);
      }
    }
  }

  private damageNpc(n: NpcEntity, amount: number): void {
    if (n.ko) return;
    n.hp -= amount;
    if (n.hp <= 0) {
      n.ko = true;
      n.koTimer = NPC_RESPAWN_AFTER_DEATH_SEC;
      n.actor.triggerDeath();
      if (n.reaction) {
        n.reaction.hp = 0;
        n.reaction.lifeState = 'dead';
        n.reaction.deathTimer = NPC_RESPAWN_AFTER_DEATH_SEC;
      }
      this.callbacks.onStat('knockouts', 1);
      this.callbacks.onCashDelta(n.role === 'gang' ? 450 : 120, n.role === 'gang' ? 40 : 10);
      this.notify(`Knocked out ${n.name}!`);
      if (n.role === 'gang' && this.activeMission?.kind === 'gang_rivalry') {
        this.missionKills += 1;
        if (this.missionKills >= (this.activeMission.targetCount ?? 3)) {
          this.finishMission(true, 'Red Cobra turf cleared!');
        }
      }
      if (n.role === 'police') {
        this.raiseWantedLevel(2);
      } else {
        this.raiseWantedLevel(1);
      }
    } else {
      n.actor.triggerHitReact();
      if (n.role === 'gang' || n.role === 'police') {
        n.state = 'chase_player';
      } else {
        n.state = 'flee';
        n.stateTimer = 8;
      }
    }
  }

  private handleExplosionImpact(impact: ExplosionImpact): void {
    this.audio.playExplosionSfx(impact.radius / 10);
    const dPlayer = Math.hypot(this.px - impact.x, this.pz - impact.z);
    if (dPlayer < 95) {
      this.pShake = Math.max(this.pShake, Math.max(0.22, (1 - dPlayer / 95) * 0.95));
    }

    // Damage NPCs in blast radius
    for (const n of this.npcs) {
      if (n.ko || n.isCrewBuddy) continue;
      const d = Math.hypot(n.x - impact.x, n.z - impact.z);
      if (d < impact.radius) {
        const falloff = 1 - d / impact.radius;
        this.damageNpc(n, impact.damage * falloff);
      } else if (d < impact.radius * 3.5 && n.role === 'pedestrian') {
        n.state = 'flee';
        n.stateTimer = 10;
      }
    }

    // Damage police / army units & helicopters
    for (const t of this.policeAI.getDamageTargets()) {
      const d = Math.hypot(t.x - impact.x, t.z - impact.z);
      const dy = Math.abs(t.y - impact.y);
      if (d < impact.radius + t.radius && dy < impact.radius + 5) {
        const destroyed = this.policeAI.damageUnit(t.id, impact.damage * (1 - Math.min(0.8, d / (impact.radius + t.radius))));
        if (destroyed) {
          this.callbacks.onCashDelta(750, 120);
          this.notify(t.kind === 'heli' ? 'Chopper downed! +₹750' : 'Pursuit vehicle disabled! +₹750');
        }
      }
    }

    // Push & damage vehicles
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - impact.x, v.z - impact.z);
      if (d < impact.radius + 2.5) {
        const falloff = 1 - d / (impact.radius + 2.5);
        v.health = Math.max(v.isPlayerOwned ? 25 : 0, v.health - impact.damage * falloff * 0.65);
        if (v !== this.activeVehicle && d > 0.1) {
          v.x += ((v.x - impact.x) / d) * falloff * 2.4;
          v.z += ((v.z - impact.z) / d) * falloff * 2.4;
        }
      }
    }

    // Player self-damage if too close
    if (dPlayer < impact.radius * 0.72) {
      this.applyPlayerDamage(impact.damage * 0.25 * (1 - dPlayer / impact.radius), 'Caught in blast! Recovered at City Hospital.');
    }

    this.raiseWantedLevel(Math.max(2, this.wantedLevel >= 4 ? 5 : this.wantedLevel + 1));
  }

  private applyPlayerDamage(amount: number, wastedMsg?: string): void {
    if (amount <= 0 || this.pDeadTimer > 0) return;
    if (this.pArmour > 0) {
      const absorbed = Math.min(this.pArmour, amount * 0.72);
      this.pArmour = Math.max(0, this.pArmour - absorbed);
      amount -= absorbed;
    }
    this.pHealth = Math.max(0, this.pHealth - amount);
    if (this.pHealth <= 0) {
      this.handleBustedOrWasted(wastedMsg ?? 'Wasted! Recovered at City Hospital.');
    } else if (amount >= 2 && !this.activeVehicle) {
      this.protagonist.triggerHitReact();
    }
  }

  private raiseWantedLevel(minLevel: number): void {
    const increased = this.policeAI.reportDisturbance(this.px, this.pz, minLevel);
    this.wantedLevel = this.policeAI.wantedLevel;
    this.wantedCooldown = this.policeAI.wantedCooldown;
    if (increased) {
      this.audio.playSfx('alert');
      if (this.wantedLevel === 3) this.notify('WANTED ★★★ — Roadblocks deployed!');
      else if (this.wantedLevel === 4) this.notify('WANTED ★★★★ — SWAT & Police Chopper dispatched!');
      else if (this.wantedLevel === 5) this.notify('WANTED ★★★★★ — MAXIMUM ALERT: Army mobilized!');
    }
  }

  private setWantedLevel(lvl: number): void {
    this.policeAI.setWantedLevel(lvl, this.px, this.pz);
    this.wantedLevel = this.policeAI.wantedLevel;
    this.wantedCooldown = this.policeAI.wantedCooldown;
    this.policeChasing = this.policeAI.policeChasing;
  }

  private notify(msg: string): void {
    this.notification = msg;
    this.notifTimer = 3.2;
  }

  private applyQualityPixelRatio(): void {
    this.dynResScale = 1.0;
    this.fpsLowStreak = 0;
    this.fpsHighStreak = 0;
    const q = this.settings.quality;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      if (this.sunLight) {
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(512, 512);
      }
      return;
    }
    const budget = this.streaming.setQuality(q);
    const dpr = window.devicePixelRatio || 1;
    const cap = Math.min(dpr, budget.maxDpr);
    this.renderer.setPixelRatio(cap);
    this.renderer.toneMappingExposure = budget.exposure;
    if ('environmentIntensity' in this.scene) {
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = budget.envIntensity;
    }
    if (this.sunLight) {
      // Keep shadows enabled across every preset while scaling resolution & frustum for smooth FPS
      this.sunLight.castShadow = true;
      const sz = budget.shadowMapSize;
      if (this.sunLight.shadow.mapSize.width !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      const d = budget.shadowRadius;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    const size = this.renderer.getSize(new THREE.Vector2());
    // Reserve multi-pass post-processing (half-res bloom + color grade) for Ultra preset only
    if (q === 'ultra' && !this.isSoftwareGl) {
      if (!this.postFx) this.postFx = createPostFx(this.renderer, this.scene, this.camera);
      this.postFx.resize(size.x, size.y);
    } else if (this.postFx) {
      this.postFx.dispose();
      this.postFx = undefined;
    }
  }

  private applyAtmosphere(dt = 0.016): void {
    const h = ((this.settings.timeOfDay % 24) + 24) % 24;
    const nf = h >= 7.5 && h <= 17.5 ? 0 : h >= 20 || h <= 5.2 ? 1 : h > 17.5 ? (h - 17.5) / 2.5 : (7.5 - h) / 2.3;
    const isRain = this.settings.weather === 'rain';
    const isFog = this.settings.weather === 'fog';
    const isHaze = this.settings.weather === 'haze';

    const sky = this._skyColor.set('#84a9c4');
    if (h > 15.8 && h < 19.6) sky.lerp(this._skySunset, Math.max(0, 1 - Math.abs(h - 17.7) / 1.9) * 0.85);
    if (h > 5.2 && h < 8.4) sky.lerp(this._skySunrise, Math.max(0, 1 - Math.abs(h - 6.8) / 1.6) * 0.72);
    sky.lerp(this._skyNight, nf * 0.96);
    if (isRain) sky.lerp(this._skyRain, 0.55);
    if (isHaze) sky.lerp(this._skyHaze, 0.45);
    if (isFog) sky.lerp(this._skyFog, 0.62);

    this.scene.background = sky;
    this.fog.color.copy(sky);
    const fogScale = this.streaming.getBudget().fogScale;
    this.fog.density = (isFog ? 0.0068 : isRain ? 0.0028 : isHaze ? 0.0021 : 0.00118) * fogScale;
    const sunAngle = ((h - 6) / 12) * Math.PI;
    this._sunDir.set(Math.cos(sunAngle) * 0.82, Math.max(0.18, Math.sin(sunAngle)), 0.42).normalize();
    this.sunLight.intensity = (1 - nf * 0.82) * (isRain ? 1.1 : 2.95);
    this.sunLight.color.set(
      nf > 0.7 ? '#b7c9ec' : h > 16 && h < 19.5 ? '#ffcf98' : h > 5.5 && h < 8.5 ? '#ffdfb4' : '#fff2d8'
    );
    const sunElevY = nf > 0.65 ? 78 : Math.max(32, Math.sin(sunAngle) * 105);
    const sunOffX = nf > 0.65 ? -48 : Math.cos(sunAngle) * 82;
    const sunOffZ = 44;
    this.sunLight.position.set(this.px + sunOffX, sunElevY, this.pz + sunOffZ);
    this.sunLight.target.position.set(this.px, 0, this.pz);
    this.hemiLight.intensity = 0.46 + (1 - nf) * 0.48;
    this.rainPoints.visible = isRain;
    this.skyDome.update(this.settings.timeOfDay, this.settings.weather, this.elapsed, this.px, this.pz);

    this.gates.cityGate = this.cityGateOpen;
    this.gates.mansionGate = this.mainGateOpen;
    this.world.update(dt, this.elapsed, nf, this.gates, this.px, this.pz, this.streaming.getBudget().activeDetailDist);
    this.interior.update(this.elapsed);
  }

  private notifyFenceHit(): void {
    if (this.elapsed - this.lastFenceNotifyAt > 2.2) {
      this.lastFenceNotifyAt = this.elapsed;
      this.notify('City perimeter wire net reached.');
    }
  }

  private isOutsideFence(x: number, z: number, r: number): boolean {
    if (this.interior.isInside(this.px, this.py, this.pz)) return false;
    return isOutsideRavenBoundary(x, z, r);
  }

  private checkCollision(x: number, z: number, r: number, y = this.py): boolean {
    // Playable Mansion Interior Suite uses its own exact room/furniture colliders
    if (y < -10 || this.interior.isInside(x, y, z)) {
      for (let i = 0; i < this.interior.colliders.length; i++) {
        const c = this.interior.colliders[i];
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return true;
      }
      return false;
    }
    // Actual Raven City v3 WireNet perimeter is solid on all 4 sides (+/-180 m)
    if (isOutsideRavenBoundary(x, z, r)) return true;
    // Skip ground building collisions while flying high above them
    if (y > 28) return false;
    return this.world.checkCollision(x, z, r, y);
  }

  /**
   * Accurate oriented-bounding-box check against every grounded vehicle body so players & NPCs
   * cannot walk through parked or stopped cars, bikes, buses, or trucks.
   */
  private isPointInsideAnyVehicleOBB(x: number, z: number, radius: number, ignoreVeh?: VehicleEntity | null): boolean {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v === ignoreVeh || v.y > 2.2) continue;
      const dx = x - v.x;
      const dz = z - v.z;
      const maxReach = Math.max(v.rig.width, v.rig.length) * 0.65 + radius;
      if (Math.abs(dx) > maxReach || Math.abs(dz) > maxReach) continue;

      const cos = Math.cos(v.heading);
      const sin = Math.sin(v.heading);
      // Transform point into vehicle's local XZ frame (forward = -Z)
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const halfW = v.rig.width * 0.5 + radius;
      const halfL = v.rig.length * 0.48 + radius;
      if (Math.abs(lx) < halfW && Math.abs(lz) < halfL) {
        return true;
      }
    }
    return false;
  }

  private isCharacterBlocked(x: number, z: number, radius: number, y = this.py, ignoreVeh?: VehicleEntity | null): boolean {
    if (this.checkCollision(x, z, radius, y)) return true;
    if (y < 2.2 && !this.interior.isInside(x, y, z) && this.isPointInsideAnyVehicleOBB(x, z, radius, ignoreVeh)) {
      return true;
    }
    return false;
  }

  private loop = () => {
    if (this.disposed) return;
    if (document.hidden) {
      this.lastTime = performance.now();
      this.frameId = this.isSoftwareGl ? window.setTimeout(this.loop, 250) : requestAnimationFrame(this.loop);
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // Cycle traffic signal state cleanly
    const sigPhase = this.elapsed % 16;
    this.signalState = sigPhase < 6 ? 'ns_green' : sigPhase < 8 ? 'ns_yellow' : sigPhase < 14 ? 'ew_green' : 'ew_yellow';

    const h = ((this.settings.timeOfDay % 24) + 24) % 24;
    const nf = h >= 7.5 && h <= 17.5 ? 0 : h >= 20 || h <= 5.2 ? 1 : h > 17.5 ? (h - 17.5) / 2.5 : (7.5 - h) / 2.3;
    this.gates.cityGate = this.cityGateOpen;
    this.gates.mansionGate = this.mainGateOpen;
    this.sunLight.position.set(this.px + 65, 95, this.pz + 45);
    this.sunLight.target.position.set(this.px, 0, this.pz);
    this.world.update(dt, this.elapsed, nf, this.gates, this.px, this.pz, this.streaming.getBudget().activeDetailDist);
    this.interior.update(this.elapsed);
    this.skyDome.update(this.settings.timeOfDay, this.settings.weather, this.elapsed, this.px, this.pz);
    this.streaming.update(dt, this.px, this.pz);

    if (this.screen === 'playing') {
      if (this.settings.autoDayNight) {
        this.settings.timeOfDay = (this.settings.timeOfDay + dt * 0.04) % 24;
      }
      this.applyAtmosphere(dt);
      if (this.introActive) {
        this.introTimer += dt;
        this.updateIntroCamera(dt);
        this.updateTrafficVehicles(dt);
        this.updateNpcs(dt);
        if (this.introTimer >= 8.6) {
          this.introActive = false;
          this.notify('Welcome to Raven City v3! Mansion porch ahead, your car is on the South Road.');
        }
      } else {
        this.updatePlayerOrVehicle(dt);
        this.updateTrafficVehicles(dt);
        this.updatePolice(dt);
        this.updateNpcs(dt);
        this.updatePickups(dt);
        this.updateMission(dt);
        this.updateRain(dt);
        this.updatePassiveIncome(dt);
        this.updateWeaponsAndFx(dt);
        this.updatePlayCamera(dt);
      }
    } else {
      this.updateTrafficVehicles(dt);
      this.updateNpcs(dt);
      this.updateTitleCamera(dt);
      this.audio.update({ inVehicle: false, engineStyle: 'car', speedRatio: 0, throttle: false, horn: false, wantedLevel: 0, dt });
    }

    if (this.notifTimer > 0) {
      this.notifTimer -= dt;
      if (this.notifTimer <= 0) this.notification = null;
    }
    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
      if (this.speechTimer <= 0) this.npcSpeech = null;
    }
    if (this.resultBannerTimer > 0) {
      this.resultBannerTimer -= dt;
      if (this.resultBannerTimer <= 0) this.resultBanner = null;
    }
    this.interactCooldown = Math.max(0, this.interactCooldown - dt);

    if (this.postFx) this.postFx.render();
    else this.renderer.render(this.scene, this.camera);

    // Lightweight adaptive FPS governor: smooths DPR and shadows to hold steady FPS on laptops & phones
    if (!this.isSoftwareGl && this.screen === 'playing') {
      this.fpsSampleTime += dt;
      this.fpsFrameCount += 1;
      if (this.fpsSampleTime >= 1.25) {
        const avgFps = this.fpsFrameCount / this.fpsSampleTime;
        this.fpsSampleTime = 0;
        this.fpsFrameCount = 0;
        if (avgFps < 34) {
          this.fpsLowStreak += 1;
          this.fpsHighStreak = 0;
          if (this.fpsLowStreak >= 2) {
            this.fpsLowStreak = 0;
            const nextScale = Math.max(0.72, +(this.dynResScale - 0.12).toFixed(2));
            if (nextScale !== this.dynResScale) {
              this.dynResScale = nextScale;
              this.applyDynamicScale();
            } else if (this.postFx) {
              this.postFx.dispose();
              this.postFx = undefined;
            } else if (this.sunLight.shadow.mapSize.width > 512) {
              this.sunLight.shadow.mapSize.set(512, 512);
              this.sunLight.shadow.map?.dispose();
              this.sunLight.shadow.map = null;
            }
          }
        } else if (avgFps > 54) {
          this.fpsHighStreak += 1;
          this.fpsLowStreak = 0;
          if (this.fpsHighStreak >= 3 && this.dynResScale < 1.0) {
            this.fpsHighStreak = 0;
            this.dynResScale = Math.min(1.0, +(this.dynResScale + 0.1).toFixed(2));
            this.applyDynamicScale();
          }
        } else {
          this.fpsLowStreak = 0;
          this.fpsHighStreak = 0;
        }
      }
    }

    this.hudTimer += dt;
    if (this.screen === 'playing' && this.hudTimer >= 0.075) {
      this.hudTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private applyDynamicScale(): void {
    const q = this.settings.quality;
    const dpr = window.devicePixelRatio || 1;
    const baseCap =
      q === 'ultra' ? Math.min(dpr, 2) : q === 'high' ? Math.min(dpr, 1.5) : q === 'medium' ? Math.min(dpr, 1.25) : 1;
    this.renderer.setPixelRatio(Math.max(0.7, baseCap * this.dynResScale));
    const size = this.renderer.getSize(new THREE.Vector2());
    this.postFx?.resize(size.x, size.y);
  }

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
      if (state === gl.UNSIGNALED) this.frameId = window.setTimeout(poll, 5);
      else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateTitleCamera(dt: number): void {
    // Showcase the actual Raven City v3 Mansion Estate & skyline
    const a = this.elapsed * 0.14 - 0.35;
    _camDesired.set(-112 + Math.cos(a) * 52, 22, 118 + Math.sin(a) * 44);
    this.camera.position.lerp(_camDesired, 1 - Math.exp(-3 * dt));
    _camLook.set(-112, 8.0, 96);
    this.camera.lookAt(_camLook);
  }

  private updateIntroCamera(dt: number): void {
    const t = this.introTimer;
    if (t < 2.8) {
      // 1. Exterior Raven City v3 Mansion & skyline establishing shot
      const k = t / 2.8;
      _camDesired.set(-72 - k * 24, 24 - k * 6, 166 - k * 14);
      _camLook.set(-112, 7.0, 102);
    } else if (t < 5.6) {
      // 2. Sweep past Mansion Gate, Fountain, Pool & Side Garage
      const k = (t - 2.8) / 2.8;
      _camDesired.set(-112 + k * 16, 8.5 - k * 3.0, 152 - k * 14);
      _camLook.set(-112, 3.0, 104);
    } else {
      // 3. Settle behind Arjun right inside the Mansion Gate
      _camDesired.set(this.px, this.py + 2.8, this.pz + 6.4);
      _camLook.set(this.px, this.py + 1.5, this.pz - 12);
    }
    this.camera.position.lerp(_camDesired, 1 - Math.exp(-4.5 * dt));
    this.camera.lookAt(_camLook);
  }

  private updatePlayCamera(dt: number): void {
    const mode = this.settings.cameraMode;
    const smoothK = Math.max(0.35, this.settings.cameraSmoothing || 1.0);
    const distMult = Math.max(0.6, this.settings.cameraDistance || 1.0);
    const heightMult = Math.max(0.6, this.settings.cameraHeight || 1.0);
    const timeSinceLook = this.elapsed - this.camLastUserLookTime;

    // Gentle GTA-style auto-follow re-centering when moving without dragging
    if (this.settings.autoFollow && !this.isDraggingCam && timeSinceLook > 1.05) {
      if (this.activeVehicle && Math.abs(this.activeVehicle.speed) > 1.8) {
        this.camTargetYawOffset = THREE.MathUtils.damp(this.camTargetYawOffset, 0, 2.2 * smoothK, dt);
      } else if (!this.activeVehicle && this.pSpeed > 1.6) {
        const diff = wrapAngleDiff(this.pHeading - this.onFootTargetYaw);
        if (Math.abs(diff) < Math.PI * 0.72) {
          this.onFootTargetYaw += diff * Math.min(1, dt * 0.85 * smoothK);
        }
      }
    }

    // Smooth yaw, pitch & zoom damping (delta-time independent)
    const rotRate = 13.5 * smoothK;
    this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, this.camTargetYawOffset, rotRate, dt);
    this.onFootCamYaw += wrapAngleDiff(this.onFootTargetYaw - this.onFootCamYaw) * (1 - Math.exp(-rotRate * dt));
    this.camPitch = THREE.MathUtils.damp(this.camPitch, this.camTargetPitch, rotRate, dt);
    this.camZoomScale = THREE.MathUtils.damp(this.camZoomScale, this.camTargetZoomScale, 9.0, dt);

    const activeYaw = this.activeVehicle ? this.activeVehicle.heading + this.camYawOffset : this.onFootCamYaw;
    const sin = Math.sin(activeYaw);
    const cos = Math.cos(activeYaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);

    // Compute anchor (head/hood look target) & desired camera position per mode
    let ax = this.px;
    let ay = this.py + 1.5;
    let az = this.pz;
    let baseDist = 6.2;
    let baseHeight = 2.4;

    if (this.activeVehicle) {
      // No sitting animation in protagonist GLB: keep character hidden while seated across all camera modes
      this.playerRig.root.visible = false;
      const v = this.activeVehicle;
      const isBig = v.def.category === 'Bus' || v.def.category === 'Truck' || v.rig.isAircraft;
      const isBike = v.rig.isTwoWheeler;
      ax = v.x;
      ay = v.y + (isBig ? 2.15 : isBike ? 1.15 : 1.35);
      az = v.z;

      if (mode === 2) {
        // FIRST PERSON cockpit/rider camera
        const so = v.rig.seatOffset;
        const vSin = Math.sin(v.heading);
        const vCos = Math.cos(v.heading);
        const fpX = v.x + vCos * so.x + vSin * so.z;
        const fpZ = v.z - vSin * so.x + vCos * so.z;
        const fpY = v.y + so.y + (isBike ? 0.56 : 0.42);
        _camTargetPos.set(fpX, fpY, fpZ);
        const lookYaw = v.heading + this.camYawOffset * 0.65;
        _camLook.set(
          fpX - Math.sin(lookYaw) * 18 * cosP,
          fpY - sinP * 12,
          fpZ - Math.cos(lookYaw) * 18 * cosP
        );
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-22 * dt));
        _camSmoothedLook.lerp(_camLook, 1 - Math.exp(-20 * dt));
        this.camera.lookAt(_camSmoothedLook);
        this.playerRig.root.visible = false;
        return;
      }

      if (mode === 0) {
        // THIRD PERSON (standard GTA)
        baseDist = isBig ? 13.8 : isBike ? 6.4 : 8.4;
        baseHeight = isBig ? 4.4 : isBike ? 1.9 : 2.55;
      } else if (mode === 1) {
        // CLOSE THIRD PERSON
        baseDist = isBig ? 9.6 : isBike ? 4.1 : 5.4;
        baseHeight = isBig ? 3.2 : isBike ? 1.45 : 1.85;
      } else if (mode === 4) {
        // VEHICLE REAR (tight low bumper/rider chase view)
        baseDist = isBig ? 8.2 : isBike ? 3.6 : 4.65;
        baseHeight = isBig ? 2.4 : isBike ? 1.15 : 1.35;
      } else {
        // CINEMATIC (wide sweeping low-to-high follow)
        const drift = Math.sin(this.elapsed * 0.32) * 0.42;
        const cYaw = v.heading + this.camYawOffset + drift;
        const cSin = Math.sin(cYaw);
        const cCos = Math.cos(cYaw);
        baseDist = (isBig ? 19.5 : 13.6) * distMult * this.camZoomScale;
        baseHeight = (isBig ? 5.6 : 3.2 + Math.sin(this.elapsed * 0.25) * 0.8) * heightMult;
        _camDesired.set(ax + cSin * baseDist, Math.max(1.1, ay + baseHeight), az + cCos * baseDist);
        _camLook.set(v.x - Math.sin(v.heading) * 5, ay, v.z - Math.cos(v.heading) * 5);
      }

      if (mode !== 3) {
        const effDist = baseDist * distMult * this.camZoomScale;
        const effH = baseHeight * heightMult;
        _camDesired.set(
          ax + sin * effDist * cosP,
          Math.max(0.75, ay + effH * 0.42 + effDist * sinP * 0.72),
          az + cos * effDist * cosP
        );
        // Frame slightly ahead of vehicle so player sees the road
        _camLook.set(ax - sin * 3.8, ay + 0.12, az - cos * 3.8);
      }
    } else {
      // ON-FOOT CAMERA
      ay = this.py + (this.pCrouch ? 1.15 : 1.52);
      if (mode === 2) {
        // FIRST PERSON on-foot eye view
        const fpX = this.px - sin * 0.24;
        const fpZ = this.pz - cos * 0.24;
        const fpY = this.py + (this.pCrouch ? 1.25 : 1.66);
        _camTargetPos.set(fpX, fpY, fpZ);
        _camLook.set(fpX - sin * 14 * cosP, fpY - sinP * 10, fpZ - cos * 14 * cosP);
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-22 * dt));
        _camSmoothedLook.lerp(_camLook, 1 - Math.exp(-22 * dt));
        this.camera.lookAt(_camSmoothedLook);
        this.playerRig.root.visible = false;
        return;
      }
      this.playerRig.root.visible = true;

      if (mode === 0) {
        baseDist = 5.9;
        baseHeight = 1.6;
      } else if (mode === 1 || mode === 4) {
        baseDist = mode === 4 ? 2.9 : 3.3;
        baseHeight = mode === 4 ? 1.05 : 1.15;
      } else {
        const drift = Math.sin(this.elapsed * 0.28) * 0.35;
        const cYaw = this.onFootCamYaw + drift;
        baseDist = 10.6 * distMult * this.camZoomScale;
        baseHeight = 2.8 * heightMult;
        _camDesired.set(ax + Math.sin(cYaw) * baseDist, Math.max(this.py + 0.9, ay + baseHeight), az + Math.cos(cYaw) * baseDist);
        _camLook.set(ax - sin * 1.4, ay - 0.15, az - cos * 1.4);
      }

      if (mode !== 3) {
        const effDist = baseDist * distMult * this.camZoomScale;
        const effH = baseHeight * heightMult;
        // Subtle GTA over-the-shoulder right offset on foot
        const shoulderOffset = mode === 1 ? 0.42 : 0.28;
        _camDesired.set(
          ax + sin * effDist * cosP + cos * shoulderOffset,
          Math.max(this.py + 0.55, ay + effH * 0.28 + effDist * sinP * 0.65),
          az + cos * effDist * cosP - sin * shoulderOffset
        );
        _camLook.set(ax - sin * 1.6 + cos * shoulderOffset * 0.65, ay + 0.05, az - cos * 1.6 - sin * shoulderOffset * 0.65);
      }
    }

    // Spring-arm camera collision avoidance (fast push-in, smooth recovery, zero jitter)
    const dirX = _camDesired.x - ax;
    const dirY = _camDesired.y - ay;
    const dirZ = _camDesired.z - az;
    const fullDist = Math.hypot(dirX, dirY, dirZ);
    let safeDist = fullDist;
    if (fullDist > 0.4) {
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const cx = ax + dirX * t;
        const cy = ay + dirY * t;
        const cz = az + dirZ * t;
        if (this.checkCollision(cx, cz, 0.36, cy)) {
          safeDist = Math.max(0.9, fullDist * Math.max(0.18, (i - 0.9) / steps));
          break;
        }
      }
    }
    const pushRate = safeDist < this.camSpringDist ? 24 : 6.5 * smoothK;
    this.camSpringDist = THREE.MathUtils.damp(this.camSpringDist, safeDist, pushRate, dt);
    const scale = fullDist > 0.001 ? Math.min(1, this.camSpringDist / fullDist) : 1;
    _camTargetPos.set(ax + dirX * scale, Math.max(this.py + 0.48, ay + dirY * scale), az + dirZ * scale);
    if (this.interior.isInside(this.px, this.py, this.pz)) {
      const b = this.interior.bounds;
      _camTargetPos.x = THREE.MathUtils.clamp(_camTargetPos.x, b.minX + 0.65, b.maxX - 0.65);
      _camTargetPos.z = THREE.MathUtils.clamp(_camTargetPos.z, b.minZ + 0.65, b.maxZ - 0.65);
      _camTargetPos.y = Math.min(_camTargetPos.y, b.floorY + 3.9);
    }

    // Over-shoulder aiming zoom & sniper scope FOV boost
    const isAim = Boolean(!this.activeVehicle && (this.isAimingKey || this.touch.aim));
    const isSniper = isAim && this.weaponMgr.equippedId === 'sniper_rifle';
    const kmh = this.activeVehicle ? Math.abs(this.activeVehicle.speed) * 3.6 : 0;
    const targetFov = isSniper
      ? 26
      : isAim
      ? 48
      : mode === 3
      ? 58
      : Math.min(73, 62 + Math.max(0, kmh - 32) * 0.068);
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, isAim ? 10.5 : 4.5, dt);
      this.camera.updateProjectionMatrix();
    }

    if (!this.camLookInitialized) {
      _camSmoothedLook.copy(_camLook);
      this.camera.position.copy(_camTargetPos);
      this.camLookInitialized = true;
    } else {
      const posRate = 10.5 * smoothK;
      const lookRate = 14.0 * smoothK;
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-posRate * dt));
      _camSmoothedLook.lerp(_camLook, 1 - Math.exp(-lookRate * dt));
    }

    if (this.pShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.pShake;
      this.camera.position.y += (Math.random() - 0.5) * this.pShake * 0.55;
      this.pShake = Math.max(0, this.pShake - dt * 2.8);
    }
    this.camera.lookAt(_camSmoothedLook);
  }

  private getCombinedInput(): { mx: number; my: number; sprint: boolean; jump: boolean; horn: boolean; handbrake: boolean } {
    if (this.pDeadTimer > 0) {
      return { mx: 0, my: 0, sprint: false, jump: false, horn: false, handbrake: false };
    }
    const mx = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.touch.moveX ?? 0);
    const my = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) + (this.touch.moveY ?? 0);
    return {
      mx: THREE.MathUtils.clamp(mx, -1, 1),
      my: THREE.MathUtils.clamp(my, -1, 1),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Boolean(this.touch.sprint),
      jump: this.keys.has('Space') || Boolean(this.touch.jump),
      horn: this.keys.has('KeyH') || Boolean(this.touch.horn),
      handbrake: this.keys.has('Space') || Boolean(this.touch.handbrake),
    };
  }

  private updatePlayerOrVehicle(dt: number): void {
    const inp = this.getCombinedInput();
    this.pPunchTimer = Math.max(0, this.pPunchTimer - dt);
    this.pPunchCooldown = Math.max(0, this.pPunchCooldown - dt);

    if (this.pDeadTimer > 0) {
      this.pDeadTimer -= dt;
      this.pSpeed = 0;
      this.pVx = 0;
      this.pVz = 0;
      this.isFiringMouse = false;
      this.isAimingKey = false;
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pHeading;
      this.playerRig.animate({
        speed: 0,
        sprinting: false,
        crouching: false,
        airborne: false,
        punchTimer: 0,
        ko: true,
        aiming: false,
        seatedKind: null,
        time: this.elapsed,
        dt,
      });
      if (this.pDeadTimer <= 0) {
        this.finishRespawn();
      }
      return;
    }

    // Active non-teleporting carjacking sequence
    if (this.carjack.active) {
      const targetVeh = this.vehicles.find((veh) => veh.id === this.carjack.active?.vehicleId);
      const step = this.carjack.update(dt);
      if (targetVeh) {
        targetVeh.speed = THREE.MathUtils.damp(targetVeh.speed, 0, 8, dt);
        if (step.shouldOpenDoor) {
          targetVeh.components?.doors.setDoorOpen('doorFL', true);
          this.audio.playSfx('door');
        }
        if (step.shouldPullDriver && targetVeh.seats?.hasDriver()) {
          const occ = targetVeh.seats.removeDriver();
          if (occ) {
            const exit = targetVeh.seats.getDriverExitWorldPos(targetVeh.x, targetVeh.z, targetVeh.heading);
            occ.actor.root.position.set(exit.x, 0, exit.z);
            occ.actor.root.rotation.y = targetVeh.heading;
            occ.actor.root.visible = true;
            this.scene.add(occ.actor.root);
            this.npcs.push({
              id: `jacked_${occ.rosterEntry.id}_${Date.now()}`,
              rosterId: occ.rosterEntry.id,
              model: occ.rosterEntry.model,
              role: occ.rosterEntry.role === 'police' ? 'police' : 'driver',
              actor: occ.actor,
              x: exit.x,
              z: exit.z,
              heading: targetVeh.heading,
              hp: 100,
              ko: false,
              koTimer: 0,
              state: occ.rosterEntry.role === 'police' ? 'chase_player' : 'flee',
              stateTimer: 12,
              x1: exit.x,
              z1: exit.z,
              x2: exit.x,
              z2: exit.z,
              t: 0,
              dir: 1,
              speed: 0,
              name: occ.rosterEntry.name,
              line: 'Hey! My vehicle!',
              punchCooldown: 1,
              reaction: createNpcReactionRecord('frightened'),
              despawned: false,
              fromVehicle: true,
            });
          }
        }
        if (step.shouldCloseDoor) {
          targetVeh.components?.doors.setDoorOpen('doorFL', false);
        }
        targetVeh.components?.update(dt);
      }
      const hideWhileEntering = step.phase === 'player_entering' || step.phase === 'closing_door';
      this.playerRig.root.visible = !hideWhileEntering;
      if (step.playerPos && !hideWhileEntering) {
        this.px = step.playerPos.x;
        this.pz = step.playerPos.z;
        this.playerRig.root.position.set(this.px, 0, this.pz);
        this.playerRig.animate({ speed: 2.2, sprinting: false, crouching: false, airborne: false, punchTimer: 0, ko: false, time: this.elapsed, dt });
      }
      if (step.finishedVehicleId && targetVeh) {
        this.enterVehicle(targetVeh);
      }
      return;
    }

    if (this.activeVehicle) {
      this.playerRig.root.visible = false;
      const v = this.activeVehicle;
      const maxMs = v.def.topSpeedKmh / 3.6;
      const boost = inp.sprint ? 1.25 : 1;

      if (v.rig.isAircraft) {
        const isHeli = v.def.category === 'Helicopter';
        const descend = this.keys.has('KeyZ') || this.keys.has('ControlLeft');
        const ascend = inp.jump;

        if (v.engineOn) {
          if (v.rig.mainRotor) v.rig.mainRotor.rotation.y += dt * 18;
          if (v.rig.tailRotor) v.rig.tailRotor.rotation.x += dt * 26;
          if (v.rig.propeller) v.rig.propeller.rotation.z += dt * 28;
          if (inp.my > 0.05) {
            v.speed = Math.min(maxMs * boost, v.speed + v.def.acceleration * inp.my * dt);
          } else if (inp.my < -0.05) {
            v.speed = Math.max(isHeli ? -14 : 0, v.speed + (isHeli ? 14 : v.def.braking) * inp.my * dt);
          } else {
            v.speed *= 1 - Math.min(0.9, (isHeli ? 1.2 : 0.25) * dt);
          }
          if (isHeli) {
            if (ascend) v.y = Math.min(115, v.y + 13 * dt);
            else if (descend) v.y = Math.max(0, v.y - 12 * dt);
            v.heading += inp.mx * 1.65 * dt;
          } else {
            // Airplane takes off once rolling fast enough
            if (ascend && v.speed > 14) v.y = Math.min(140, v.y + (v.speed * 0.42) * dt);
            else if (descend) v.y = Math.max(0, v.y - 16 * dt);
            else if (v.y > 0.2 && v.speed < 12) v.y = Math.max(0, v.y - 6 * dt);
            v.heading += inp.mx * (v.y > 1 ? 1.25 : 0.85) * dt;
          }
        } else {
          v.speed *= 1 - Math.min(0.95, 0.8 * dt);
          v.y = Math.max(0, v.y - 9.8 * dt);
        }

        const nx = v.x - Math.sin(v.heading) * v.speed * dt;
        const nz = v.z - Math.cos(v.heading) * v.speed * dt;
        if (!this.checkCollision(nx, nz, 2.2, v.y)) {
          this.distanceAccum += Math.hypot(nx - v.x, nz - v.z) / 1000;
          v.x = nx;
          v.z = nz;
        } else {
          v.speed *= 0.2;
        }

        v.rig.root.position.set(v.x, v.y, v.z);
        v.rig.root.rotation.y = v.heading;
        v.rig.root.rotation.x = isHeli ? -Math.min(0.22, Math.max(-0.22, v.speed * 0.008)) : ascend && v.y > 0.5 ? 0.16 : descend && v.y > 0.5 ? -0.14 : 0;
        v.rig.root.rotation.z = THREE.MathUtils.damp(v.rig.root.rotation.z, inp.mx * (v.y > 1 ? 0.28 : 0.05), 5, dt);
      } else {
        const perf = v.components?.damage.getPerformanceMultipliers();
        const isDrivable = perf ? perf.isDrivable : true;
        const effMaxMs = maxMs * (perf ? perf.speedMult : 1);
        const effAccel = v.def.acceleration * (perf ? perf.accelMult : 1);

        if (v.engineOn && isDrivable && inp.my > 0.05) {
          v.speed = Math.min(effMaxMs * boost, v.speed + effAccel * boost * inp.my * dt);
        } else if (v.engineOn && isDrivable && inp.my < -0.05) {
          if (v.speed > 1) v.speed = Math.max(0, v.speed - v.def.braking * dt);
          else v.speed = Math.max(-10 * (perf ? Math.max(0.45, perf.speedMult) : 1), v.speed + 9.5 * inp.my * dt);
        } else {
          v.speed *= 1 - Math.min(0.95, (isDrivable ? 0.55 : 2.8) * dt);
          if (Math.abs(v.speed) < 0.15) v.speed = 0;
        }

        if (inp.handbrake) {
          v.speed *= 1 - Math.min(0.96, (v.rig.isTwoWheeler ? 3.2 : 2.55) * dt);
          if (Math.abs(v.speed) > 9 && Math.abs(inp.mx) > 0.2) {
            this.pShake = Math.max(this.pShake, 0.07);
          }
        }

        // Speed-sensitive steering (agile low-speed turning, stable highway steering)
        const steerSens = this.settings.steeringSensitivity || 1.0;
        const absSpd = Math.abs(v.speed);
        const lowSpdGain = Math.min(1, absSpd / 4.2);
        const highSpdDamp = 1 / (1 + Math.max(0, absSpd - 18) * 0.02);
        const wheelPull = perf ? perf.steeringPull * Math.min(1, absSpd / 12) : 0;
        const steerDir = (inp.mx + wheelPull) * (v.speed >= 0 ? 1 : -1);
        v.steer = THREE.MathUtils.damp(v.steer, THREE.MathUtils.clamp(inp.mx + wheelPull * 0.6, -1, 1) * 0.48, 11, dt);
        const turnRate = (v.rig.isTwoWheeler ? 2.65 : 2.25) * v.def.handling * steerSens * lowSpdGain * highSpdDamp;
        v.heading += steerDir * turnRate * (inp.handbrake ? 1.48 : 1) * dt;

        // Suspension body pitch (wheelie lift on bike boost, squat on accel, nose-dive on brake) & cornering roll
        const accel = (v.speed - this.vehPrevSpeed) / Math.max(0.008, dt);
        this.vehPrevSpeed = v.speed;
        const bikeWheelie =
          v.rig.isTwoWheeler && inp.sprint && inp.my > 0.2 && v.speed > 6 && v.speed < effMaxMs * 0.92 ? 0.14 : 0;
        const targetPitch = v.rig.isTwoWheeler
          ? THREE.MathUtils.clamp(-accel * 0.005 + bikeWheelie, -0.09, 0.19)
          : THREE.MathUtils.clamp(-accel * 0.0065, -0.085, 0.075);
        const targetRoll = v.rig.isTwoWheeler
          ? inp.mx * Math.min(0.46, absSpd * 0.022)
          : -inp.mx * Math.min(0.09, absSpd * 0.0034);
        this.vehSuspPitch = THREE.MathUtils.damp(this.vehSuspPitch, targetPitch, 8.0, dt);
        this.vehSuspRoll = THREE.MathUtils.damp(this.vehSuspRoll, targetRoll, v.rig.isTwoWheeler ? 9.5 : 7.2, dt);

        const nx = v.x - Math.sin(v.heading) * v.speed * dt;
        const nz = v.z - Math.cos(v.heading) * v.speed * dt;
        const vehR = Math.max(0.65, Math.min(2.1, v.rig.width * 0.56));
        const sweep = this.world.checkCollisionSweep(v.x, v.z, nx, nz, vehR, 0, 0.45);
        if (sweep.hit || isOutsideRavenBoundary(nx, nz, vehR)) {
          if (this.isOutsideFence(nx, nz, vehR)) {
            this.notifyFenceHit();
          }
          // Stop safely right at contact point (zero tunneling through walls, gates, pool, or tree trunks!)
          v.x = sweep.safeX;
          v.z = sweep.safeZ;
          // Try glancing slide along X or Z axis when brushing a wall at a shallow angle
          if (!this.checkCollision(nx, v.z, vehR, 0) && !isOutsideRavenBoundary(nx, v.z, vehR)) {
            v.x = v.x + (nx - v.x) * 0.55;
            v.speed *= 0.84;
          } else if (!this.checkCollision(v.x, nz, vehR, 0) && !isOutsideRavenBoundary(v.x, nz, vehR)) {
            v.z = v.z + (nz - v.z) * 0.55;
            v.speed *= 0.84;
          } else {
            if (Math.abs(v.speed) > 5) {
              const impactSpd = Math.abs(v.speed);
              const side = v.speed >= 0 ? 'front' : 'rear';
              const fwdX = -Math.sin(v.heading);
              const fwdZ = -Math.cos(v.heading);
              const res = v.components?.applyLocalizedImpact(
                side,
                impactSpd,
                1.0,
                v.speed >= 0 ? -fwdX : fwdX,
                v.speed >= 0 ? -fwdZ : fwdZ,
                this.detachMgr
              );
              this.vehFx.emitSparks(nx, 0.85, nz, 7);
              if ((res?.brokenGlass.length ?? 0) > 0) {
                this.vehFx.emitGlass(nx, 1.15, nz, 8);
              }
              this.audio.playSfx('hit');
              this.pShake = Math.min(0.65, 0.25 + impactSpd * 0.015);
              v.health = res
                ? Math.max(0, v.def.maxHealth * (1 - res.totalDamagePct / 100))
                : Math.max(10, v.health - impactSpd * 0.45);
            }
            v.speed *= -0.22;
          }
        } else {
          this.distanceAccum += Math.hypot(nx - v.x, nz - v.z) / 1000;
          v.x = nx;
          v.z = nz;
        }

        v.rig.root.position.set(v.x, 0, v.z);
        v.rig.root.rotation.y = v.heading;
        v.rig.root.rotation.x = this.vehSuspPitch;
        v.rig.root.rotation.z = this.vehSuspRoll;
        for (const w of v.rig.wheels) w.rotation.x -= v.speed * dt * 2.2;
        for (const st of v.rig.frontSteerNodes) st.rotation.y = v.steer;
        if (v.components?.steeringWheel) {
          const sw = v.components.steeringWheel;
          if (sw.userData.baseRotZ === undefined) sw.userData.baseRotZ = sw.rotation.z;
          sw.rotation.z = (sw.userData.baseRotZ as number) + v.steer * 2.2;
        }
      }

      const night = this.settings.timeOfDay < 6.5 || this.settings.timeOfDay > 18;
      const headMult = v.components?.damage.getPerformanceMultipliers().headlightMult ?? 1;
      const lightsOn = (v.headlights || night) && headMult > 0;
      v.rig.setLights(lightsOn, inp.my < -0.1 && v.speed > 0.5);
      if (lightsOn) {
        const fwdX = -Math.sin(v.heading);
        const fwdZ = -Math.cos(v.heading);
        const off = v.rig.length * 0.45;
        this.playerHeadlight.position.set(v.x + fwdX * off, v.y + 1.0, v.z + fwdZ * off);
        this.playerHeadlight.target.position.set(v.x + fwdX * (off + 26), Math.max(0, v.y), v.z + fwdZ * (off + 26));
        this.playerHeadlight.intensity = 22 * headMult;
      } else {
        this.playerHeadlight.intensity = 0;
      }

      this.px = v.x;
      this.py = v.y;
      this.pz = v.z;
      this.pHeading = v.heading;
      this.pSpeed = v.speed;

      const kmh = Math.abs(v.speed) * 3.6;
      if (kmh > this.saveSnapshot.stats.topSpeedKmh) {
        this.callbacks.onStat('topSpeedKmh', kmh, true);
      }

      this.audio.update({
        inVehicle: true,
        engineOn: v.engineOn,
        engineStyle: v.def.engineStyle,
        speedRatio: kmh / Math.max(1, v.def.topSpeedKmh),
        throttle: inp.my > 0.1 || (v.rig.isAircraft && inp.jump),
        horn: inp.horn,
        wantedLevel: this.wantedLevel,
        dt,
      });
    } else {
      // ON-FOOT THIRD-PERSON CHARACTER CONTROLLER (Smooth accel/decel, camera-relative, diagonal normalized!)
      const ch = getCharacterDef(this.saveSnapshot.characterId);
      const mag = Math.hypot(inp.mx, inp.my);
      const isMoving = mag > 0.08;
      const isSprint = inp.sprint && isMoving && !this.pCrouch && this.pStamina > 2;
      if (isSprint) this.pStamina = Math.max(0, this.pStamina - dt * 22);
      else this.pStamina = Math.min(100, this.pStamina + dt * 16);

      const maxSpd = (this.pCrouch ? 3.2 : isSprint ? 10.8 : 6.1) * ch.speedBonus;
      let targetVx = 0;
      let targetVz = 0;
      if (isMoving) {
        const clampedMag = Math.min(1, mag);
        const nxIn = (inp.mx / mag) * clampedMag;
        const nyIn = (inp.my / mag) * clampedMag;
        const camYaw = this.onFootCamYaw;
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -cosAngle(camYaw);
        const rightX = Math.cos(camYaw);
        const rightZ = -Math.sin(camYaw);
        targetVx = (fwdX * nyIn - rightX * nxIn) * maxSpd;
        targetVz = (fwdZ * nyIn - rightZ * nxIn) * maxSpd;
      }

      const accelRate = isMoving ? 15.0 : 12.5;
      this.pVx = THREE.MathUtils.damp(this.pVx, targetVx, accelRate, dt);
      this.pVz = THREE.MathUtils.damp(this.pVz, targetVz, accelRate, dt);
      this.pSpeed = Math.hypot(this.pVx, this.pVz);

      if (this.pSpeed > 0.06) {
        const stepX = this.px + this.pVx * dt;
        const stepZ = this.pz + this.pVz * dt;
        if (!this.isCharacterBlocked(stepX, stepZ, 0.55, this.py)) {
          this.distanceAccum += Math.hypot(stepX - this.px, stepZ - this.pz) / 1000;
          this.px = stepX;
          this.pz = stepZ;
        } else {
          if (this.isOutsideFence(stepX, stepZ, 0.55)) {
            this.notifyFenceHit();
          }
          if (!this.isCharacterBlocked(stepX, this.pz, 0.55, this.py)) {
            this.px = stepX;
            this.pVz = 0;
          } else if (!this.isCharacterBlocked(this.px, stepZ, 0.55, this.py)) {
            this.pz = stepZ;
            this.pVx = 0;
          } else {
            this.pVx *= 0.2;
            this.pVz *= 0.2;
          }
        }
        const desiredHeading = Math.atan2(-this.pVx, -this.pVz);
        this.pHeading += wrapAngleDiff(desiredHeading - this.pHeading) * (1 - Math.exp(-12.5 * dt));
      } else {
        this.pSpeed = 0;
      }

      const floorY = this.interior.isInside(this.px, this.py, this.pz)
        ? this.interior.bounds.floorY
        : 0.22;
      if (inp.jump && !this.pAirborne) {
        this.pVy = 7.4;
        this.pAirborne = true;
        this.audio.playSfx('jump');
      }
      if (this.pAirborne) {
        this.pVy -= 19.5 * dt;
        this.py += this.pVy * dt;
        if (this.py <= floorY) {
          this.py = floorY;
          this.pVy = 0;
          this.pAirborne = false;
        }
      } else {
        this.py = THREE.MathUtils.damp(this.py, floorY, 18, dt);
      }

      const isAimNow = this.isAimingKey || Boolean(this.touch.aim);
      const wDef = this.weaponMgr.getDef();
      if (isAimNow) {
        this.pHeading += wrapAngleDiff(this.onFootCamYaw - this.pHeading) * (1 - Math.exp(-16 * dt));
      }

      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pHeading;
      this.playerRig.animate({
        speed: this.pSpeed,
        sprinting: isSprint && !isAimNow,
        crouching: this.pCrouch,
        airborne: this.pAirborne,
        punchTimer: this.pPunchTimer,
        ko: false,
        aiming: isAimNow,
        reloading: this.weaponMgr.isReloading,
        weaponRecoil: this.weaponMgr.recoil,
        weaponKind: wDef.kind,
        turning: Math.abs(inp.mx) > 0.25 && this.pSpeed < 1.2,
        seatedKind: null,
        time: this.elapsed,
        dt,
      });

      this.audio.update({
        inVehicle: false,
        engineStyle: 'bike',
        speedRatio: 0,
        throttle: false,
        horn: false,
        wantedLevel: this.wantedLevel,
        heliNearby: this.policeAI.heliNearby,
        dt,
      });
    }

    // Track nearest enterable vehicle
    this.nearbyVehicle = null;
    if (!this.activeVehicle) {
      let best = 4.6;
      for (const v of this.vehicles) {
        if (!v.rig.root.visible) continue;
        const d = Math.hypot(v.x - this.px, v.z - this.pz);
        if (d < best) {
          best = d;
          this.nearbyVehicle = v;
        }
      }
    }

    if (this.distanceAccum >= 0.15) {
      this.callbacks.onStat('distanceKm', this.distanceAccum);
      this.distanceAccum = 0;
    }
  }

  private updateTrafficVehicles(dt: number): void {
    this.detachMgr.update(dt);
    this.vehFx.update(dt);

    // Update modular vehicle components, wheels, occupants, and smoke/fire FX
    for (const v of this.vehicles) {
      this.ensureVehicleModules(v);
      v.components?.update(dt);
      const distV = Math.hypot(this.px - v.x, this.pz - v.z);
      v.seats?.update(dt, v.steer, distV);

      if (v.components) {
        const perf = v.components.damage.getPerformanceMultipliers();
        v.fxAccum = (v.fxAccum ?? 0) + dt;
        if (v.fxAccum > 0.14) {
          v.fxAccum = 0;
          const hoodX = v.x - Math.sin(v.heading) * (v.rig.length * 0.34);
          const hoodZ = v.z - Math.cos(v.heading) * (v.rig.length * 0.34);
          if (perf.emitSmoke) this.vehFx.emitSmoke(hoodX, v.y + 0.9, hoodZ);
          if (perf.emitFire) {
            this.vehFx.emitFire(hoodX, v.y + 0.85, hoodZ);
            v.components.damage.criticalTimer += 0.14;
            if (v.components.damage.criticalTimer > 4.5 && !v.components.damage.exploded) {
              v.components.damage.exploded = true;
              v.engineOn = false;
              v.speed = 0;
              this.fx.triggerExplosion(v.x, v.y + 0.9, v.z, 9.5, 95, 'grenade');
              if (this.activeVehicle === v) this.exitVehicleIfInside();
            }
          }
        }
        v.wheelMgr?.update({
          speed: v.speed,
          steerAngle: v.steer,
          dt,
          damagedWheelMask: [
            v.components.damage.getComponentPct('wheelFL') > 60,
            v.components.damage.getComponentPct('wheelFR') > 60,
            v.components.damage.getComponentPct('wheelRL') > 60,
            v.components.damage.getComponentPct('wheelRR') > 60,
          ],
          suspensionOffset: Math.sin(this.elapsed * 8 + v.x) * (Math.abs(v.speed) > 1 ? 0.015 : 0),
        });
      }
    }

    // Smart traffic AI: closed square-grid waypoint loops, smooth cornering, spacing, emergency braking
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || !v.isNpcDriven || v.isParked) continue;
      if (v.components && !v.components.damage.getPerformanceMultipliers().isDrivable) {
        v.speed = THREE.MathUtils.damp(v.speed, 0, 6, dt);
        continue;
      }

      if (v.aiLoopPoints && v.aiLoopPoints.length >= 2) {
        const pts = v.aiLoopPoints;
        const idx = v.aiLoopIdx ?? 0;
        const prevPt = pts[(idx - 1 + pts.length) % pts.length];
        const nextPt = pts[idx % pts.length];
        const segDx = nextPt.x - prevPt.x;
        const segDz = nextPt.z - prevPt.z;
        const segLen = Math.hypot(segDx, segDz) || 1;
        const ux = segDx / segLen;
        const uz = segDz / segLen;
        const laneOff = v.aiLoopLaneOffset ?? 2.8;
        const targetX = nextPt.x - uz * laneOff;
        const targetZ = nextPt.z + ux * laneOff;
        const toX = targetX - v.x;
        const toZ = targetZ - v.z;
        const dist = Math.hypot(toX, toZ);
        if (dist < 6.5) {
          v.aiLoopIdx = (idx + 1) % pts.length;
        }
        const desiredHeading = Math.atan2(-toX, -toZ);
        const headingDiff = wrapAngleDiff(desiredHeading - v.heading);
        v.heading += headingDiff * (1 - Math.exp(-5.0 * dt));
        v.steer = THREE.MathUtils.clamp(headingDiff * 0.7, -0.45, 0.45);

        let stop = false;
        const dPlayer = Math.hypot(v.x - this.px, v.z - this.pz);
        if (dPlayer < 7.5 && !this.activeVehicle) stop = true;
        const fwdX = -Math.sin(v.heading);
        const fwdZ = -Math.cos(v.heading);
        if (!stop) {
          for (const other of this.vehicles) {
            if (other === v) continue;
            const ox = other.x - v.x;
            const oz = other.z - v.z;
            const ahead = ox * fwdX + oz * fwdZ;
            const lat = Math.abs(ox * -fwdZ + oz * fwdX);
            if (ahead > 0 && ahead < 11.0 && lat < 3.0) {
              stop = true;
              break;
            }
          }
        }

        const turnFactor = Math.abs(headingDiff) > 0.35 ? 0.58 : 1.0;
        const targetSpd = stop ? 0 : (v.aiBaseSpeed ?? 12) * turnFactor;
        v.speed = THREE.MathUtils.damp(v.speed, targetSpd, 3.8, dt);
        const aiNx = v.x + fwdX * v.speed * dt;
        const aiNz = v.z + fwdZ * v.speed * dt;
        const aiVehR = Math.max(0.65, Math.min(2.0, v.rig.width * 0.52));
        if (!this.checkCollision(aiNx, aiNz, aiVehR, 0)) {
          v.x = aiNx;
          v.z = aiNz;
        } else {
          v.speed *= 0.1;
        }

        v.rig.root.position.set(v.x, 0, v.z);
        v.rig.root.rotation.y = v.heading;
        v.rig.setLights(this.settings.timeOfDay > 18 || this.settings.timeOfDay < 6, stop);
        continue;
      }

      if (!v.aiAxis) continue;
      let stop = false;
      if (Math.abs(v.x) < 130 && Math.abs(v.z) < 130) {
        if (v.aiAxis === 'z' && this.signalState !== 'ns_green' && Math.abs(v.z - (v.aiDir! < 0 ? 16 : -16)) < 6) stop = true;
        if (v.aiAxis === 'x' && this.signalState !== 'ew_green' && Math.abs(v.x - (v.aiDir! > 0 ? -16 : 16)) < 6) stop = true;
      }

      const dPlayer = Math.hypot(v.x - this.px, v.z - this.pz);
      if (dPlayer < 7.5 && !this.activeVehicle) stop = true;

      for (const other of this.vehicles) {
        if (other === v) continue;
        if (v.aiAxis === 'z' && Math.abs(other.x - v.x) < 2.6) {
          const ahead = (other.z - v.z) * v.aiDir!;
          if (ahead > 0 && ahead < 10.5) {
            stop = true;
            break;
          }
        } else if (v.aiAxis === 'x' && Math.abs(other.z - v.z) < 2.6) {
          const ahead = (other.x - v.x) * v.aiDir!;
          if (ahead > 0 && ahead < 10.5) {
            stop = true;
            break;
          }
        }
      }

      v.speed = THREE.MathUtils.damp(v.speed, stop ? 0 : v.aiBaseSpeed ?? 12, 3.8, dt);
      if (v.aiAxis === 'z') {
        v.z += v.aiDir! * v.speed * dt;
        if (v.aiDir! > 0 && v.z > v.aiMax!) v.z = v.aiMin!;
        if (v.aiDir! < 0 && v.z < v.aiMin!) v.z = v.aiMax!;
      } else {
        v.x += v.aiDir! * v.speed * dt;
        if (v.aiDir! > 0 && v.x > v.aiMax!) v.x = v.aiMin!;
        if (v.aiDir! < 0 && v.x < v.aiMin!) v.x = v.aiMax!;
      }

      v.rig.root.position.set(v.x, 0, v.z);
      v.rig.root.rotation.y = v.heading;
      v.rig.setLights(this.settings.timeOfDay > 18 || this.settings.timeOfDay < 6, stop);
    }

    // Mass-weighted vehicle-to-vehicle collisions with localized component damage & detachment
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      if (!a.modConfig) continue;
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        if (!b.modConfig) continue;
        // Broad-phase fast distance cull
        if (Math.abs(a.x - b.x) > 12 || Math.abs(a.z - b.z) > 12) continue;

        const out = solveVehicleCollision(
          { x: a.x, z: a.z, heading: a.heading, speed: a.speed, massKg: a.modConfig.massKg, width: a.rig.width, length: a.rig.length },
          { x: b.x, z: b.z, heading: b.heading, speed: b.speed, massKg: b.modConfig.massKg, width: b.rig.width, length: b.rig.length }
        );
        if (!out) continue;

        // Separate overlapping bodies cleanly
        const push = out.overlap * 0.52;
        a.x -= out.normalX * push;
        a.z -= out.normalZ * push;
        b.x += out.normalX * push;
        b.z += out.normalZ * push;

        if (out.relativeSpeedMs > 2.2) {
          a.speed = out.newSpeedA;
          b.speed = out.newSpeedB;
          a.heading += out.yawKickA;
          b.heading += out.yawKickB;

          const resA = a.components?.applyLocalizedImpact(out.sideOnA, out.relativeSpeedMs, out.massRatioForA, -out.normalX, -out.normalZ, this.detachMgr);
          const resB = b.components?.applyLocalizedImpact(out.sideOnB, out.relativeSpeedMs, out.massRatioForB, out.normalX, out.normalZ, this.detachMgr);
          a.health = Math.max(0, a.def.maxHealth * (1 - (resA?.totalDamagePct ?? 0) / 100));
          b.health = Math.max(0, b.def.maxHealth * (1 - (resB?.totalDamagePct ?? 0) / 100));

          const midX = (a.x + b.x) * 0.5;
          const midZ = (a.z + b.z) * 0.5;
          this.vehFx.emitSparks(midX, 0.85, midZ, 8);
          if ((resA?.brokenGlass.length ?? 0) > 0 || (resB?.brokenGlass.length ?? 0) > 0) {
            this.vehFx.emitGlass(midX, 1.15, midZ, 9);
          }

          if (a === this.activeVehicle || b === this.activeVehicle) {
            this.audio.playSfx('hit');
            this.pShake = Math.min(0.65, 0.25 + out.relativeSpeedMs * 0.02);
          }
        }
      }
    }

    // Vehicle-to-NPC collisions: NEVER increase wanted level (explicit design rule!)
    for (const v of this.vehicles) {
      if (Math.abs(v.speed) < 2.2) continue;
      for (const n of this.npcs) {
        if (n.ko || n.despawned || n.isCrewBuddy) continue;
        if (Math.abs(v.x - n.x) > 4 || Math.abs(v.z - n.z) > 4) continue;
        if (Math.hypot(v.x - n.x, v.z - n.z) < v.rig.width * 0.55 + 0.55) {
          if (!n.reaction) n.reaction = createNpcReactionRecord();
          const outcome = applyVehicleCollisionToNpc(n.reaction, Math.abs(v.speed));
          if (outcome.accepted) {
            n.hp = outcome.newHealth;
            if (outcome.died) {
              n.ko = true;
              n.koTimer = NPC_RESPAWN_AFTER_DEATH_SEC; // 20s before pool recycle & respawn; triggersWanted is ALWAYS false
              n.actor.triggerDeath();
              this.notify(`${n.name} struck by vehicle.`);
            } else {
              n.actor.triggerHitReact();
              n.state = 'flee';
              n.stateTimer = 8;
            }
          }
        }
      }
    }
  }

  private updateWeaponsAndFx(dt: number): void {
    const { reloadFinished } = this.weaponMgr.update(dt);
    if (reloadFinished) {
      this.audio.playReloadSfx();
    }
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);

    if (this.equippedMesh?.muzzleFlash) {
      this.equippedMesh.muzzleFlash.visible = this.weaponMgr.muzzleFlashTimer > 0;
      if (this.equippedMesh.muzzleFlash.visible) {
        this.equippedMesh.muzzleFlash.rotation.z += dt * 40;
      }
    }

    // Auto-fire for automatic weapons or held Fire button
    const wantsFire = Boolean(!this.activeVehicle && !this.weaponWheelOpen && (this.isFiringMouse || this.touch.fire));
    if (wantsFire) {
      const def = this.weaponMgr.getDef();
      if (def.automatic || this.firePressedOnce) {
        this.firePressedOnce = false;
        this.fireCurrentWeapon();
      }
    }

    // Collect sticky/RPG collision targets
    const targets: Array<{ x: number; y: number; z: number; radius: number }> = [];
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;
      targets.push({ x: v.x, y: v.y, z: v.z, radius: v.rig.width * 0.65 });
    }
    for (const t of this.policeAI.getDamageTargets()) {
      targets.push({ x: t.x, y: t.y, z: t.z, radius: t.radius });
    }
    this.fx.update(dt, targets);
  }

  private updatePolice(dt: number): void {
    this.policeAI.update({
      dt,
      elapsed: this.elapsed,
      px: this.px,
      py: this.py,
      pz: this.pz,
      pSpeed: this.pSpeed,
      inVehicle: Boolean(this.activeVehicle),
      activeVehicleId: this.activeVehicle?.id,
      checkCollision: (x, z, r, y = 0) => this.checkCollision(x, z, r, y),
      onPlayerDamage: (amount, msg) => this.applyPlayerDamage(amount, msg),
      onStarDecay: (newLvl) => {
        this.wantedLevel = newLvl;
        this.notify(`Evading pursuit — Wanted lowered to ${newLvl}★`);
      },
      onEscaped: () => {
        this.wantedLevel = 0;
        this.callbacks.onStat('escapes', 1);
        this.callbacks.onCashDelta(900, 120);
        this.notify('Escaped the police! +₹900 bonus');
      },
    });
    this.wantedLevel = this.policeAI.wantedLevel;
    this.wantedCooldown = this.policeAI.wantedCooldown;
    this.policeChasing = this.policeAI.policeChasing;
  }

  private handleBustedOrWasted(msg: string): void {
    if (this.pDeadTimer > 0) return;
    this.exitVehicleIfInside();
    this.pDeadTimer = 2.2;
    this.pPendingWastedMsg = msg;
    this.isFiringMouse = false;
    this.isAimingKey = false;
    this.pCrouch = false;
    this.pSpeed = 0;
    this.pVx = 0;
    this.pVz = 0;
    this.protagonist.triggerDeath();
    this.notify('Wasted...');
  }

  private finishRespawn(): void {
    const porch = RAVEN_KEY_LOCATIONS.mansionFrontPorch;
    this.pDeadTimer = 0;
    this.pHealth = this.pMaxHealth;
    this.pArmour = Math.max(this.pArmour, 50);
    this.setWantedLevel(0);
    this.px = porch.x;
    this.pz = porch.z;
    this.py = porch.y;
    this.pHeading = porch.heading;
    this.pVy = 0;
    this.pAirborne = false;
    this.onFootCamYaw = porch.heading;
    this.onFootTargetYaw = porch.heading;
    this.camYawOffset = 0;
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.protagonist.resetFromDeath();
    this.notify(this.pPendingWastedMsg || 'Recovered at Arjun Mansion.');
    this.pPendingWastedMsg = '';
  }

  private respawnNpcWithDifferentName(n: NpcEntity): void {
    const activeIds = new Set(this.npcs.filter((o) => o !== n && !o.despawned).map((o) => o.rosterId));
    const nearbyModels = new Set<NpcModelFile>();
    for (const o of this.npcs) {
      if (o === n || o.despawned) continue;
      if (Math.hypot(o.x - n.x1, o.z - n.z1) < 28) nearbyModels.add(o.model);
    }
    const preferredRole = n.role === 'police' ? 'police' : 'civilian';
    const nextEntry = pickReplacementRosterEntry(n.rosterId, n.name, activeIds, preferredRole, nearbyModels);

    // Return old actor to pool and acquire one matching the new roster entry model
    this.npcPool.release(n.actor);
    const nextActor = this.npcPool.acquire(nextEntry);
    nextActor.root.position.set(n.x1, 0, n.z1);
    nextActor.root.rotation.y = n.heading;
    this.scene.add(nextActor.root);

    n.actor = nextActor;
    n.rosterId = nextEntry.id;
    n.name = nextEntry.name;
    n.model = nextEntry.model;
    n.x = n.x1;
    n.z = n.z1;
    n.hp = 100;
    n.ko = false;
    n.koTimer = 0;
    n.despawned = false;
    n.state = n.speed === 0 ? 'idle' : 'patrol';
    n.stateTimer = 0;
    n.reaction = createNpcReactionRecord(n.speed === 0 ? 'standing' : 'walking');
  }

  private updateNpcs(dt: number): void {
    let activeCount = 0;
    const maxDist = Math.min(NPC_DESPAWN_DIST_M, this.streaming.getBudget().npcActiveDist);

    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.despawned) {
        n.actor.root.visible = false;
        continue;
      }

      const dPlayer = Math.hypot(this.px - n.x, this.pz - n.z);

      if (n.ko) {
        if (n.reaction) {
          stepNpcReaction(n.reaction, dt);
          n.koTimer = Math.max(0, n.reaction.deathTimer);
        } else {
          n.koTimer -= dt;
        }
        n.actor.root.visible = dPlayer <= maxDist;
        if (n.actor.root.visible) {
          n.actor.update({ dt, speed: 0, sprinting: false, distToPlayer: dPlayer });
        }
        if (n.koTimer <= 0) {
          if (n.fromVehicle || n.isCrewBuddy) {
            this.npcPool.release(n.actor);
            this.npcs.splice(i, 1);
          } else {
            this.respawnNpcWithDifferentName(n);
          }
        }
        continue;
      }

      n.punchCooldown = Math.max(0, n.punchCooldown - dt);

      // Despawn beyond 80 m and cap active on-foot NPCs at 12 (~60k tris each)
      const isPriority = Boolean(n.isCrewBuddy || n.isMissionTarget || n.state === 'chase_player');
      if ((!isPriority && dPlayer > maxDist) || (!isPriority && activeCount >= NPC_ACTIVE_LIMIT)) {
        n.actor.root.visible = false;
        continue;
      }
      activeCount += 1;
      n.actor.root.visible = true;

      let curSpeed = 0;
      let sprinting = false;

      // Friendly Gang Crew Buddy AI: follow player & attack nearby hostiles
      if (n.isCrewBuddy) {
        let target: NpcEntity | null = null;
        let bestTargetD = 22;
        for (const other of this.npcs) {
          if (other === n || other.isCrewBuddy || other.ko) continue;
          if (other.state === 'chase_player' || (other.role === 'police' && this.wantedLevel > 0)) {
            const d = Math.hypot(other.x - n.x, other.z - n.z);
            if (d < bestTargetD) {
              bestTargetD = d;
              target = other;
            }
          }
        }
        if (target && !this.activeVehicle) {
          const toH = Math.atan2(-(target.x - n.x), -(target.z - n.z));
          n.heading = toH;
          if (bestTargetD > 1.9) {
            const nx = n.x - Math.sin(toH) * 5.1 * dt;
            const nz = n.z - Math.cos(toH) * 5.1 * dt;
            if (!this.checkCollision(nx, nz, 0.5)) {
              n.x = nx;
              n.z = nz;
            }
            curSpeed = 5.1;
            sprinting = true;
          } else if (n.punchCooldown <= 0) {
            n.punchCooldown = 0.9;
            this.damageNpc(target, 22);
          }
        } else {
          if (dPlayer > 28) {
            const side = n.id.charCodeAt(n.id.length - 1) % 3;
            n.x = this.px + (side - 1) * 2.6;
            n.z = this.pz + 2.8;
          } else if (dPlayer > 4.2) {
            const toH = Math.atan2(-(this.px - n.x), -(this.pz - n.z));
            n.heading = toH;
            const spd = dPlayer > 9 ? 6.0 : 4.2;
            const nx = n.x - Math.sin(toH) * spd * dt;
            const nz = n.z - Math.cos(toH) * spd * dt;
            if (!this.checkCollision(nx, nz, 0.5)) {
              n.x = nx;
              n.z = nz;
            }
            curSpeed = spd;
            sprinting = dPlayer > 9;
          }
        }
        n.actor.root.position.set(n.x, this.activeVehicle ? -50 : 0, n.z);
        n.actor.root.rotation.y = n.heading;
        n.actor.root.visible = !this.activeVehicle;
        if (n.actor.root.visible) {
          n.actor.update({ dt, speed: curSpeed, sprinting, distToPlayer: dPlayer });
        }
        continue;
      }

      if (n.state === 'flee') {
        n.stateTimer -= dt;
        const awayH = Math.atan2(-(n.x - this.px), -(n.z - this.pz));
        n.heading = awayH;
        const nx = n.x - Math.sin(awayH) * 5.2 * dt;
        const nz = n.z - Math.cos(awayH) * 5.2 * dt;
        if (!this.isCharacterBlocked(nx, nz, 0.5, 0)) {
          n.x = nx;
          n.z = nz;
        }
        curSpeed = 5.2;
        sprinting = true;
        if (n.stateTimer <= 0) n.state = n.speed === 0 ? 'idle' : 'patrol';
      } else if (n.state === 'chase_player') {
        const toH = Math.atan2(-(this.px - n.x), -(this.pz - n.z));
        n.heading = toH;
        if (dPlayer > 1.8) {
          const spd = n.role === 'police' ? 4.4 : 3.8;
          const nx = n.x - Math.sin(toH) * spd * dt;
          const nz = n.z - Math.cos(toH) * spd * dt;
          if (!this.isCharacterBlocked(nx, nz, 0.5, 0)) {
            n.x = nx;
            n.z = nz;
          }
          curSpeed = spd;
          sprinting = spd > 3.2;
        } else if (n.punchCooldown <= 0 && !this.activeVehicle && this.pDeadTimer <= 0) {
          n.punchCooldown = 1.25;
          this.pHealth = Math.max(0, this.pHealth - (n.role === 'gang' ? 9 : 7));
          this.audio.playSfx('hit');
          this.pShake = 0.2;
          if (this.pHealth <= 0) {
            this.handleBustedOrWasted('Knocked out! Recovered at Arjun Mansion.');
          } else {
            this.protagonist.triggerHitReact();
          }
        }
        if (dPlayer > 48) n.state = n.speed === 0 ? 'idle' : 'patrol';
      } else if (n.speed > 0) {
        const nextT = n.t + n.dir * (n.speed / Math.max(6, Math.hypot(n.x2 - n.x1, n.z2 - n.z1))) * dt;
        const clampedT = Math.max(0, Math.min(1, nextT));
        const pxNext = n.x1 + (n.x2 - n.x1) * clampedT;
        const pzNext = n.z1 + (n.z2 - n.z1) * clampedT;
        if (!this.isCharacterBlocked(pxNext, pzNext, 0.45, 0)) {
          n.t = clampedT;
          n.x = pxNext;
          n.z = pzNext;
          if (nextT >= 1) n.dir = -1;
          else if (nextT <= 0) n.dir = 1;
          n.heading = Math.atan2(-(n.x2 - n.x1) * n.dir, -(n.z2 - n.z1) * n.dir);
          curSpeed = n.speed;
        } else {
          // Turn around cleanly instead of walking through a parked car, wall, pool, or tree trunk
          n.dir = (n.dir * -1) as 1 | -1;
          curSpeed = 0;
        }
      }

      n.actor.root.position.set(n.x, 0, n.z);
      n.actor.root.rotation.y = n.heading;
      n.actor.update({ dt, speed: curSpeed, sprinting, distToPlayer: dPlayer });
    }
  }

  private updatePickups(dt: number): void {
    for (const pk of this.pickups) {
      if (pk.collected) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) {
          pk.collected = false;
          pk.mesh.visible = true;
        }
        continue;
      }
      pk.mesh.rotation.y += dt * 1.8;
      pk.mesh.position.y = 0.85 + Math.sin(this.elapsed * 3 + pk.x) * 0.16;
      if (Math.hypot(this.px - pk.x, this.pz - pk.z) < 2.8) {
        pk.collected = true;
        pk.mesh.visible = false;
        pk.respawnTimer = 45;
        this.audio.playSfx('cash');
        if (pk.kind === 'cash') {
          this.callbacks.onCashDelta(pk.value, 15);
          this.notify(`Picked up ₹${pk.value}!`);
        } else {
          this.pHealth = Math.min(this.pMaxHealth, this.pHealth + pk.value);
          this.notify('Medkit collected — Health restored!');
        }
      }
    }
  }

  private updateMission(dt: number): void {
    if (!this.activeMission) return;
    this.missionTimer -= dt;
    if (this.missionTimer <= 0) {
      this.finishMission(false, 'Time ran out!');
      return;
    }

    const m = this.activeMission;
    if (m.kind === 'gang_rivalry') return; // handled by knockouts

    const cp = m.checkpoints[this.missionCpIdx];
    if (!cp) return;
    if (m.kind === 'robbery' && this.missionCpIdx === 0 && !this.missionLootTaken) return;

    if (this.beaconDiamond) {
      this.beaconDiamond.rotation.y += dt * 2.2;
      this.beaconDiamond.position.y = 14 + Math.sin(this.elapsed * 3.2) * 1.4;
    }

    if (Math.hypot(this.px - cp.x, this.pz - cp.z) < (cp.radius ?? 12)) {
      this.audio.playSfx('cash');
      this.missionCpIdx += 1;
      if (this.missionCpIdx >= m.checkpoints.length) {
        this.finishMission(true, 'Mission accomplished!');
      } else {
        const next = m.checkpoints[this.missionCpIdx];
        this.showBeacon(next.x, next.z, '#f59e0b', next.radius ?? 12);
        this.notify(next.label ? `Next: ${next.label}` : `Checkpoint ${this.missionCpIdx + 1}/${m.checkpoints.length}`);
      }
    }
  }

  private finishMission(won: boolean, reason: string): void {
    const m = this.activeMission;
    if (!m) return;
    this.clearBeacon();
    this.activeMission = null;
    if (won) {
      const rank = getGangRankProgress(this.saveSnapshot.reputation).current;
      const bonusCash = Math.round(m.rewardCash * (1 + rank.payoutBonusPct / 100));
      this.audio.playSfx('win');
      this.callbacks.onMissionComplete(m.id, bonusCash, m.rewardRep);
      this.resultBanner = { won: true, title: m.title, reason, cash: bonusCash, rep: m.rewardRep };
    } else {
      this.audio.playSfx('alert');
      this.resultBanner = { won: false, title: m.title, reason, cash: 0, rep: 0 };
    }
    this.resultBannerTimer = 5;
  }

  private updatePassiveIncome(dt: number): void {
    this.passiveIncomeTimer += dt;
    if (this.passiveIncomeTimer >= 60) {
      this.passiveIncomeTimer = 0;
      const propIncome = PROPERTIES.filter((p) => this.saveSnapshot.ownedProperties.includes(p.id)).reduce(
        (sum, p) => sum + p.incomePerMin,
        0
      );
      const turfIncome = TERRITORIES.filter((t) => this.saveSnapshot.reputation >= t.requiredRep).reduce(
        (sum, t) => sum + t.incomePerMin,
        0
      );
      const total = propIncome + turfIncome;
      if (total > 0) {
        this.callbacks.onCashDelta(total, 0);
        this.notify(`Empire tribute collected: +₹${total.toLocaleString()}`);
      }
    }
  }

  private updateRain(dt: number): void {
    if (!this.rainPoints.visible) return;
    const attr = this.rainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) - 34 * dt;
      if (y < 0) y = 38;
      attr.setY(i, y);
    }
    attr.needsUpdate = true;
  }

  private emitHud(): void {
    const h = ((this.settings.timeOfDay % 24) + 24) % 24;
    const clock = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

    const radarDots: RadarDot[] = [];
    for (const lm of LANDMARKS) {
      radarDots.push({ x: lm.x, z: lm.z, type: 'landmark', color: lm.color });
    }
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;
      if (Math.hypot(v.x - this.px, v.z - this.pz) < 160) {
        radarDots.push({ x: v.x, z: v.z, type: 'vehicle', color: v.isParked ? '#cbd5e1' : '#94a3b8' });
      }
    }
    for (const n of this.npcs) {
      if (n.ko || Math.hypot(n.x - this.px, n.z - this.pz) > 120) continue;
      radarDots.push({
        x: n.x,
        z: n.z,
        type: n.role === 'gang' ? 'gang' : n.role === 'police' ? 'police' : 'npc',
        color: n.role === 'gang' ? '#f43f5e' : n.role === 'police' ? '#3b82f6' : '#e2e8f0',
      });
    }
    this.policeAI.pushRadarDots(radarDots);
    for (const pk of this.pickups) {
      if (!pk.collected) radarDots.push({ x: pk.x, z: pk.z, type: 'pickup', color: pk.kind === 'cash' ? '#22c55e' : '#ef4444' });
    }
    if (this.beaconMesh) {
      radarDots.push({ x: this.beaconMesh.position.x, z: this.beaconMesh.position.z, type: 'mission', color: '#f59e0b' });
    }

    // Contextual Prompt
    let prompt: string | null = null;
    if (this.activeMission?.kind === 'robbery' && !this.missionLootTaken) {
      const cp = this.activeMission.checkpoints[0];
      if (Math.hypot(this.px - cp.x, this.pz - cp.z) < 14) prompt = '[F] Grab Gold Briefcase';
    }
    if (!prompt && this.interior.isInside(this.px, this.py, this.pz) && Math.hypot(this.px - this.interior.exitDoorPos.x, this.pz - this.interior.exitDoorPos.z) < 4.5) {
      prompt = '[F] Exit to Mansion Garden';
    }
    if (!prompt && !this.interior.isInside(this.px, this.py, this.pz) && Math.hypot(this.px - RAVEN_KEY_LOCATIONS.mansionFrontDoor.x, this.pz - RAVEN_KEY_LOCATIONS.mansionFrontDoor.z) < 5.5) {
      prompt = '[F] Enter Arjun Mansion (Rest & Clear Wanted)';
    }
    if (!prompt && Math.hypot(this.px - RAVEN_KEY_LOCATIONS.mansionPool.x, this.pz - RAVEN_KEY_LOCATIONS.mansionPool.z) < 12) {
      prompt = '[F] Relax at Mansion Pool';
    }
    if (!prompt && Math.hypot(this.px - RAVEN_KEY_LOCATIONS.mansionGate.x, this.pz - RAVEN_KEY_LOCATIONS.mansionGate.z) < 14) {
      prompt = `[G] / [F] ${this.mainGateOpen ? 'Close' : 'Open'} Mansion Gate`;
    }
    if (!prompt && Math.hypot(this.px - RAVEN_KEY_LOCATIONS.cityGate.x, this.pz - RAVEN_KEY_LOCATIONS.cityGate.z) < 16) {
      prompt = `[F] ${this.cityGateOpen ? 'Close' : 'Open'} South City Gate`;
    }
    if (!prompt && this.nearbyVehicle && !this.activeVehicle) {
      prompt = `[E] ${this.nearbyVehicle.isNpcDriven ? 'Take Control:' : 'Enter'} ${this.nearbyVehicle.def.name}`;
    }
    if (!prompt) {
      for (const lm of LANDMARKS) {
        if (Math.hypot(this.px - lm.x, this.pz - lm.z) < 18) {
          if (lm.type === 'mall') prompt = '[F] Outfits Plaza';
          else if (lm.type === 'safehouse' || lm.type === 'mansion') prompt = '[F] Rest at Home (Heal & Clear Wanted)';
          break;
        }
      }
    }
    if (!prompt && !this.activeVehicle) {
      for (const n of this.npcs) {
        if (!n.ko && Math.hypot(this.px - n.x, this.pz - n.z) < 4.2) {
          prompt = `[F] Talk to ${n.name}`;
          break;
        }
      }
    }

    const speedKmh = this.activeVehicle ? Math.abs(this.activeVehicle.speed) * 3.6 : 0;
    const activeCounts = this.policeAI.getActiveCounts();
    const curWeaponDef = this.weaponMgr.getDef();
    const curAmmo = this.weaponMgr.getAmmo();

    this.callbacks.onHud({
      playerX: this.px,
      playerZ: this.pz,
      playerHeading: this.activeVehicle ? this.activeVehicle.heading : this.onFootCamYaw,
      health: Math.round(this.pHealth),
      maxHealth: this.pMaxHealth,
      armour: Math.round(this.pArmour),
      maxArmour: this.pMaxArmour,
      stamina: Math.round(this.pStamina),
      cash: this.saveSnapshot.cash,
      reputation: this.saveSnapshot.reputation,
      wantedLevel: this.wantedLevel,
      wantedCooldownPct: this.policeAI.getEscapePct(),
      policeChasing: this.policeChasing,
      policeState: this.policeAI.policeState,
      policeUnitsActive: activeCounts.ground,
      policeOfficersActive: activeCounts.officers,
      helicoptersActive: activeCounts.helis,
      armyActive: activeCounts.army,
      pursuitTimerSec: this.policeAI.getPursuitRemainingSec(),
      pursuitMaxSec: this.policeAI.getPursuitMaxSec(),
      policeNearestDistM: this.policeAI.getNearestPoliceDist(this.px, this.pz),
      vehicleDamagePct: this.activeVehicle?.components?.damage.totalDamagePct ?? 0,
      vehicleDamageTier: this.activeVehicle?.components?.damage.tier ?? 'pristine',
      equippedWeaponId: this.weaponMgr.equippedId,
      weaponName: curWeaponDef.name,
      weaponKind: curWeaponDef.kind,
      ammoInMag: curAmmo.mag,
      ammoReserve: curAmmo.reserve,
      isReloading: this.weaponMgr.isReloading,
      reloadPct: this.weaponMgr.getReloadPct(),
      isAiming: Boolean(!this.activeVehicle && (this.isAimingKey || this.touch.aim)),
      weaponWheelOpen: this.weaponWheelOpen,
      stickyCount: this.fx.getStickyCount(),
      hitMarker: this.hitMarkerTimer > 0,
      weapons: this.weaponMgr.getSlotsHud(),
      inVehicle: Boolean(this.activeVehicle),
      isAircraft: Boolean(this.activeVehicle?.rig.isAircraft),
      engineOn: Boolean(this.activeVehicle?.engineOn),
      altitudeM: this.activeVehicle ? Math.round(this.activeVehicle.y) : Math.round(this.py),
      introActive: this.introActive,
      garageDoorOpen: this.mainGateOpen,
      vehicleName: this.activeVehicle?.def.name ?? '',
      vehicleCategory: this.activeVehicle?.def.category ?? '',
      vehicleHealthPct: this.activeVehicle ? Math.round((this.activeVehicle.health / this.activeVehicle.def.maxHealth) * 100) : 100,
      speedKmh: Math.round(speedKmh),
      gear: speedKmh < 2 ? 0 : Math.min(6, Math.ceil(speedKmh / 42)),
      headlightsOn: this.activeVehicle?.headlights ?? false,
      districtName: getDistrictName(this.px, this.pz),
      timeClock: clock,
      weather: this.settings.weather,
      isCrouching: this.pCrouch,
      activeMissionTitle: this.activeMission?.title ?? null,
      activeMissionObj: this.activeMission
        ? this.activeMission.kind === 'gang_rivalry'
          ? `Knock out rivals: ${this.missionKills}/${this.activeMission.targetCount ?? 3}`
          : (() => {
              const cp = this.activeMission.checkpoints[this.missionCpIdx];
              const lbl = cp?.label ?? `Checkpoint ${this.missionCpIdx + 1}/${this.activeMission.checkpoints.length}`;
              if (!cp) return lbl;
              const dist = Math.round(Math.hypot(cp.x - this.px, cp.z - this.pz));
              return `${lbl} · ${dist}m`;
            })()
        : null,
      activeMissionTimer: this.activeMission ? Math.max(0, Math.ceil(this.missionTimer)) : 0,
      missionProgressText: this.activeMission
        ? `Stage ${this.missionCpIdx + 1}/${this.activeMission.checkpoints.length}`
        : null,
      interactPrompt: prompt,
      notification: this.notification,
      npcSpeech: this.npcSpeech,
      radarDots,
      activeNpcsCount: this.npcs.filter((n) => !n.ko).length,
      nearbyVehicleId: this.nearbyVehicle?.id ?? null,
      nearbyVehicleParked: Boolean(this.nearbyVehicle?.isParked),
      cameraMode: this.settings.cameraMode,
      cameraModeLabel: CAMERA_MODE_LABELS[this.settings.cameraMode] ?? 'THIRD PERSON',
      resultBanner: this.resultBanner,
      debugAnimLabel: this.protagonist.getDebugAnimLabel(),
    });
  }

  // --- EVENTS ---
  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postFx?.resize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const targetTag = (e.target as HTMLElement | null)?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') return;
    const k = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k)) e.preventDefault();
    this.audio.unlock();
    this.keys.add(k);

    if (this.screen !== 'playing' || e.repeat) return;
    if (this.pDeadTimer > 0) return;
    if (this.introActive) {
      if (k === 'Space' || k === 'Enter') this.skipIntro();
      return;
    }
    if (k === 'Tab') {
      this.setWeaponWheelOpen(true);
      return;
    }
    if (k === 'KeyR') this.triggerReload();
    if (k === 'KeyB') this.triggerDetonateStickies();
    if (k === 'Digit1') this.selectWeapon('fists');
    if (k === 'Digit2') this.selectWeapon('pistol');
    if (k === 'Digit3') this.selectWeapon('revolver');
    if (k === 'Digit4') this.selectWeapon('shotgun');
    if (k === 'Digit5') this.selectWeapon('smg');
    if (k === 'Digit6') this.selectWeapon('assault_rifle');
    if (k === 'Digit7') this.selectWeapon('sniper_rifle');
    if (k === 'Digit8') this.selectWeapon('rpg');
    if (k === 'Digit9') this.selectWeapon('grenade');
    if (k === 'Digit0') this.selectWeapon('sticky_bomb');
    if (k === 'KeyE') this.triggerEnterExit();
    if (k === 'KeyF') this.triggerInteract();
    if (k === 'KeyG') this.toggleGarageDoor();
    if (k === 'KeyK') this.toggleEngine();
    if (k === 'KeyC') this.cycleCamera();
    if (k === 'KeyQ') this.triggerPunch();
    if (k === 'KeyT') this.triggerWave();
    if (k === 'KeyX') this.triggerThrowGrenade();
    if (k === 'KeyZ' || k === 'ControlLeft') {
      if (!this.activeVehicle) this.pCrouch = !this.pCrouch;
    }
    if (k === 'KeyL' && this.activeVehicle) {
      this.activeVehicle.headlights = !this.activeVehicle.headlights;
      this.notify(`Headlights ${this.activeVehicle.headlights ? 'ON' : 'OFF'}`);
    }
    if (k === 'KeyV') this.switchVehicleQuick();
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'Tab') this.setWeaponWheelOpen(false);
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.screen === 'playing') e.preventDefault();
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.screen !== 'playing' || this.pDeadTimer > 0) return;
    if (e.button === 2 && e.pointerType === 'mouse' && !this.activeVehicle) {
      this.isAimingKey = true;
      return;
    }
    if (e.button === 1 && e.pointerType === 'mouse') {
      this.triggerDetonateStickies();
      return;
    }
    if (e.button === 0 && e.pointerType === 'mouse' && !this.activeVehicle && !this.weaponWheelOpen && this.weaponMgr.equippedId !== 'fists') {
      this.isFiringMouse = true;
      this.firePressedOnce = true;
    }
    if (this.camPointerId !== null) return;
    this.isDraggingCam = true;
    this.camPointerId = e.pointerId;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.camTotalDragDist = 0;
    this.pointerDownTime = performance.now();
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCam || this.camPointerId !== e.pointerId || this.screen !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camTotalDragDist += Math.hypot(dx, dy);
    this.rotateCameraByDelta(dx, dy, e.pointerType === 'mouse');
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (e.button === 2 && e.pointerType === 'mouse') {
      this.isAimingKey = false;
      return;
    }
    if (e.button === 0 && e.pointerType === 'mouse') {
      this.isFiringMouse = false;
    }
    if (this.camPointerId !== e.pointerId) return;
    const wasQuickTap =
      this.isDraggingCam &&
      this.screen === 'playing' &&
      !this.activeVehicle &&
      !this.weaponWheelOpen &&
      e.pointerType === 'mouse' &&
      e.button === 0 &&
      this.camTotalDragDist < 5 &&
      Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) < 5 &&
      performance.now() - this.pointerDownTime < 220;
    this.releaseCameraPointer(e.pointerId);
    if (wasQuickTap && this.weaponMgr.equippedId === 'fists') {
      this.triggerPunch();
    }
  };

  private handlePointerCancel = (e: PointerEvent) => {
    if (this.camPointerId === e.pointerId || this.camPointerId === null) {
      this.releaseCameraPointer(e.pointerId);
    }
  };

  private releaseCameraPointer(pointerId: number): void {
    try {
      if (this.renderer.domElement.hasPointerCapture?.(pointerId)) {
        this.renderer.domElement.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore
    }
    this.isDraggingCam = false;
    this.camPointerId = null;
  }

  private handleWheel = (e: WheelEvent) => {
    if (this.screen !== 'playing') return;
    e.preventDefault();
    this.zoomCamera(e.deltaY > 0 ? 0.1 : -0.1);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  public dispose(): void {
    this.postFx?.dispose();
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.removeEventListener('lostpointercapture', this.handlePointerCancel);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.audio.dispose();
    this.equippedMesh?.dispose();
    this.fx.dispose();
    this.detachMgr?.dispose();
    this.vehFx?.dispose();
    this.policeAI.dispose();
    this.protagonist?.dispose();
    this.playerRig.dispose();
    this.vehicles.forEach((v) => {
      v.seats?.dispose();
      v.rig.dispose();
    });
    this.npcs.forEach((n) => this.npcPool.release(n.actor));
    this.npcs = [];
    this.npcPool.disposeAll();
    this.world.dispose();
    this.interior.dispose();
    this.skyDome.dispose();
    this.streaming.clear();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

function cosAngle(a: number): number {
  return Math.cos(a);
}

export { MISSIONS, VEHICLES };