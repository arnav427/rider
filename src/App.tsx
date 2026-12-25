import { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, Crosshair, Flag, Map as MapIcon, Play, Settings, Shirt, Trophy, User, Wrench } from 'lucide-react';
import { UnderworldHud } from './components/underworld/UnderworldHud';
import {
  CharacterSelectModal,
  GarageModal,
  MapModal,
  MissionsModal,
  OutfitsModal,
  ProfileModal,
  PropertiesModal,
  SettingsModal,
  WeaponsModal,
} from './components/underworld/UnderworldModals';
import { UnderworldEngine, type ControlInput } from './game/underworld/UnderworldEngine';
import { assetManager, type AssetProgressSnapshot } from './game/underworld/assetManager';
import { OUTFITS, PROPERTIES, VEHICLES } from './game/underworld/catalog';
import { CREW_RECRUIT_COST, getGangRankProgress } from './game/underworld/progressionSystem';
import { loadValidatedSave, saveValidated } from './game/underworld/saveManager';
import { createDefaultSave } from './game/underworld/storage';
import type { GameSettings, HudState, MissionDef, SaveData, UiScreen, WeaponId } from './game/underworld/types';

const INIT_HUD: HudState = {
  playerX: 230.8,
  playerZ: 136.6,
  playerHeading: -Math.PI / 2,
  health: 100,
  maxHealth: 100,
  armour: 100,
  maxArmour: 100,
  stamina: 100,
  cash: 12500,
  reputation: 0,
  wantedLevel: 0,
  wantedCooldownPct: 0,
  policeChasing: false,
  policeState: 'clear',
  policeUnitsActive: 0,
  helicoptersActive: 0,
  armyActive: false,
  equippedWeaponId: 'pistol',
  weaponName: '9mm Tactical Pistol',
  weaponKind: 'handgun',
  ammoInMag: 15,
  ammoReserve: 150,
  isReloading: false,
  reloadPct: 0,
  isAiming: false,
  weaponWheelOpen: false,
  stickyCount: 0,
  hitMarker: false,
  weapons: [],
  inVehicle: false,
  isAircraft: false,
  engineOn: false,
  altitudeM: 4,
  introActive: false,
  garageDoorOpen: false,
  vehicleName: '',
  vehicleCategory: '',
  vehicleHealthPct: 100,
  speedKmh: 0,
  gear: 0,
  headlightsOn: false,
  districtName: 'Arjun Luxury Mansion',
  timeClock: '16:24',
  weather: 'clear',
  isCrouching: false,
  activeMissionTitle: null,
  activeMissionObj: null,
  activeMissionTimer: 0,
  missionProgressText: null,
  interactPrompt: null,
  notification: null,
  npcSpeech: null,
  radarDots: [],
  activeNpcsCount: 0,
  nearbyVehicleId: null,
  nearbyVehicleParked: false,
  cameraMode: 0,
  cameraModeLabel: 'THIRD PERSON',
  resultBanner: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UnderworldEngine | null>(null);

  const [save, setSave] = useState<SaveData>(() => loadValidatedSave());
  const saveRef = useRef<SaveData>(save);
  const [screen, setScreen] = useState<UiScreen>('title');
  const screenRef = useRef<UiScreen>(screen);
  const returnRef = useRef<UiScreen>('playing');
  const [hud, setHud] = useState<HudState>(INIT_HUD);
  const [assetProgress, setAssetProgress] = useState<AssetProgressSnapshot>(() => assetManager.getSnapshot());

  useEffect(() => {
    return assetManager.onProgress(setAssetProgress);
  }, []);

  useEffect(() => {
    saveRef.current = save;
    saveValidated(save);
    engineRef.current?.syncSave(save);
  }, [save]);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  const navigate = useCallback((next: UiScreen) => {
    if (
      ['garage', 'outfits', 'properties', 'missions', 'weapons', 'profile', 'map', 'settings', 'characters'].includes(next) &&
      (screenRef.current === 'playing' || screenRef.current === 'paused' || screenRef.current === 'title')
    ) {
      returnRef.current = screenRef.current === 'paused' ? 'playing' : screenRef.current;
    }
    setScreen(next);
    engineRef.current?.setScreen(next);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new UnderworldEngine(el, saveRef.current, {
      onHud: (h) => setHud(h),
      onCashDelta: (delta, repDelta = 0) => {
        setSave((prev) => ({
          ...prev,
          cash: Math.max(0, prev.cash + delta),
          reputation: prev.reputation + repDelta,
        }));
      },
      onStat: (key, delta, isMax) => {
        setSave((prev) => ({
          ...prev,
          stats: {
            ...prev.stats,
            [key]: isMax ? Math.max(prev.stats[key], delta) : prev.stats[key] + delta,
          },
        }));
      },
      onMissionComplete: (missionId, cash, rep) => {
        setSave((prev) => ({
          ...prev,
          cash: prev.cash + cash,
          reputation: prev.reputation + rep,
          completedMissions: prev.completedMissions.includes(missionId)
            ? prev.completedMissions
            : [...prev.completedMissions, missionId],
          stats: { ...prev.stats, missionsDone: prev.stats.missionsDone + 1 },
        }));
      },
      onOpenModal: (s) => {
        returnRef.current = 'playing';
        setScreen(s);
        engine.setScreen(s);
      },
      onSaveVehiclePos: (key, pos) => {
        setSave((prev) => ({
          ...prev,
          savedVehiclePositions: { ...prev.savedVehiclePositions, [key]: pos },
        }));
      },
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (screenRef.current === 'playing') navigate('paused');
        else if (screenRef.current === 'paused') navigate('playing');
        else if (
          ['garage', 'outfits', 'properties', 'missions', 'weapons', 'profile', 'map', 'settings', 'characters'].includes(
            screenRef.current
          )
        ) {
          navigate(returnRef.current === 'playing' ? 'playing' : 'title');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  const handleTouch = useCallback((p: Partial<ControlInput>) => {
    engineRef.current?.setTouchInput(p);
  }, []);

  const handleCameraDrag = useCallback((dx: number, dy: number) => {
    engineRef.current?.rotateCameraByDelta(dx, dy, false);
  }, []);

  const updateSettings = (patch: Partial<GameSettings>) => {
    setSave((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#080b10]">
      <div ref={mountRef} className="fixed inset-0 z-0 w-full h-full" />

      {assetProgress.active > 0 && (
        <div className="fixed bottom-4 right-4 z-50 pointer-events-none bg-[#0d131d]/92 border border-white/15 rounded-lg px-3.5 py-2.5 shadow-lg w-56">
          <div className="flex items-center justify-between text-[11px] font-telemetry text-slate-200 mb-1.5">
            <span>Loading 3D assets…</span>
            <span className="text-amber-400">{assetProgress.pct}%</span>
          </div>
          <progress
            value={Math.max(4, assetProgress.pct)}
            max={100}
            className="block h-1.5 w-full overflow-hidden rounded-full bg-white/10 [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-amber-400 [&::-webkit-progress-value]:transition-all [&::-moz-progress-bar]:bg-amber-400"
          />
        </div>
      )}

      {/* TITLE / MAIN MENU */}
      {screen === 'title' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-r from-[#080b10]/94 via-[#080b10]/62 to-transparent">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span className="font-display tracking-widest text-amber-400">
              {getGangRankProgress(save.reputation).current.title.toUpperCase()} · {VEHICLES.length} VEHICLES
            </span>
            <span className="font-telemetry text-emerald-400">₹{save.cash.toLocaleString()} · {save.reputation} REP</span>
          </div>

          <div className="max-w-xl space-y-4">
            <h1 className="font-display text-4xl sm:text-6xl font-bold text-white leading-[1.02]">
              INDIAN <span className="text-amber-400">UNDERWORLD</span>
              <br />
              RISE OF THE GANGSTER
            </h1>
            <p className="text-sm sm:text-base text-slate-200 max-w-md">
              Build your empire across a living 3D Indian city with luxury homes, motorcycles, supercars, aircraft, weapons, crew companions, and 5-star pursuits.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                onClick={() => navigate('playing')}
                className="px-7 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-bold inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                {save.stats.missionsDone > 0 || save.stats.distanceKm > 0 ? 'Continue' : 'Start Game'}
              </button>
              <button
                onClick={() => navigate('garage')}
                className="px-4 py-3.5 rounded-lg bg-[#0d131d]/92 border border-white/20 hover:border-amber-400 text-white font-display text-sm font-semibold inline-flex items-center gap-2"
              >
                <Wrench className="w-4 h-4 text-sky-400" />
                Garage
              </button>
              <button
                onClick={() => navigate('weapons')}
                className="px-4 py-3.5 rounded-lg bg-[#0d131d]/92 border border-white/20 hover:border-amber-400 text-white font-display text-sm font-semibold inline-flex items-center gap-2"
              >
                <Crosshair className="w-4 h-4 text-rose-400" />
                Weapons
              </button>
              <button
                onClick={() => navigate('missions')}
                className="px-4 py-3.5 rounded-lg bg-[#0d131d]/92 border border-white/20 hover:border-amber-400 text-white font-display text-sm font-semibold inline-flex items-center gap-2"
              >
                <Flag className="w-4 h-4 text-amber-400" />
                Missions
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => navigate('profile')}
                className="px-3.5 py-2 rounded-lg bg-[#0d131d]/85 border border-white/15 hover:border-amber-400 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Trophy className="w-3.5 h-3.5 text-emerald-400" /> Profile & Achievements
              </button>
              <button
                onClick={() => navigate('map')}
                className="px-3.5 py-2 rounded-lg bg-[#0d131d]/85 border border-white/15 hover:border-amber-400 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <MapIcon className="w-3.5 h-3.5 text-sky-300" /> Map
              </button>
              <button
                onClick={() => navigate('characters')}
                className="px-3.5 py-2 rounded-lg bg-[#0d131d]/85 border border-white/15 hover:border-amber-400 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <User className="w-3.5 h-3.5" /> Characters
              </button>
              <button
                onClick={() => navigate('settings')}
                className="px-3.5 py-2 rounded-lg bg-[#0d131d]/85 border border-white/15 hover:border-amber-400 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5" /> Settings
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs text-slate-400 font-telemetry">
            <span>WASD Move / Drive</span>
            <span>·</span>
            <span>TAB Weapons</span>
            <span>·</span>
            <span>LMB/RMB Shoot & Aim</span>
            <span>·</span>
            <span>E Enter / Exit</span>
            <span>·</span>
            <span>F Interact</span>
            <span>·</span>
            <span>G Garage Door</span>
            <span>·</span>
            <span>C Camera (5 Modes)</span>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {screen === 'playing' && (
        <UnderworldHud
          hud={hud}
          muted={save.settings.muted}
          showTouch={save.settings.showTouchControls}
          controllerLayout={save.settings.controllerLayout}
          onPause={() => navigate('paused')}
          onOpen={(s) => navigate(s)}
          onCycleCamera={() => {
            const cam = engineRef.current?.cycleCamera();
            if (cam !== undefined) updateSettings({ cameraMode: cam });
          }}
          onToggleMute={() => updateSettings({ muted: !save.settings.muted })}
          onEnterExit={() => engineRef.current?.triggerEnterExit()}
          onInteract={() => engineRef.current?.triggerInteract()}
          onPunch={() => engineRef.current?.triggerPunch()}
          onSwitchVehicle={() => engineRef.current?.switchVehicleQuick()}
          onSkipIntro={() => engineRef.current?.skipIntro()}
          onToggleEngine={() => engineRef.current?.toggleEngine()}
          onToggleGarageDoor={() => engineRef.current?.toggleGarageDoor()}
          onCameraDrag={handleCameraDrag}
          onTouch={handleTouch}
          onSelectWeapon={(id) => engineRef.current?.selectWeapon(id)}
          onCycleWeapon={() => engineRef.current?.cycleWeapon(1)}
          onFireTap={() => engineRef.current?.triggerFireTap()}
          onReload={() => engineRef.current?.triggerReload()}
          onThrowGrenade={() => engineRef.current?.triggerThrowGrenade()}
          onDetonateStickies={() => engineRef.current?.triggerDetonateStickies()}
          onSetWeaponWheelOpen={(open) => engineRef.current?.setWeaponWheelOpen(open)}
          onSetAiming={(aiming) => engineRef.current?.setAiming(aiming)}
        />
      )}

      {/* PAUSE MENU */}
      {screen === 'paused' && (
        <div className="fixed inset-0 z-30 bg-[#080b10]/85 flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-[#0d131d] border border-white/15 rounded-xl p-6 space-y-2.5">
            <h2 className="font-display text-2xl font-bold text-white text-center pb-2 border-b border-white/10">Paused</h2>
            <button onClick={() => navigate('playing')} className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 font-display font-bold">
              Resume
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => navigate('missions')} className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white inline-flex items-center justify-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-amber-400" /> Missions
              </button>
              <button onClick={() => navigate('garage')} className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white inline-flex items-center justify-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-sky-400" /> Garage
              </button>
              <button onClick={() => navigate('weapons')} className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white inline-flex items-center justify-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-rose-400" /> Weapons
              </button>
              <button onClick={() => navigate('profile')} className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white inline-flex items-center justify-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-emerald-400" /> Profile
              </button>
              <button onClick={() => navigate('outfits')} className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white inline-flex items-center justify-center gap-1.5">
                <Shirt className="w-3.5 h-3.5 text-pink-400" /> Outfits
              </button>
              <button onClick={() => navigate('properties')} className="py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white inline-flex items-center justify-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-emerald-400" /> Properties
              </button>
            </div>
            <button onClick={() => navigate('map')} className="w-full py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-slate-200 inline-flex items-center justify-center gap-1.5">
              <MapIcon className="w-3.5 h-3.5" /> City Map
            </button>
            <button onClick={() => navigate('settings')} className="w-full py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-slate-200">
              Settings
            </button>
            <button onClick={() => navigate('title')} className="w-full py-2 rounded-lg border border-white/15 text-xs text-slate-300 hover:text-white">
              Main Menu
            </button>
          </div>
        </div>
      )}

      {/* MODALS */}
      {screen === 'characters' && (
        <CharacterSelectModal
          save={save}
          onSelect={(id) => setSave((prev) => ({ ...prev, characterId: id }))}
          onStart={() => navigate('playing')}
          onClose={() => navigate(returnRef.current === 'playing' ? 'playing' : 'title')}
        />
      )}

      {screen === 'garage' && (
        <GarageModal
          save={save}
          onBuy={(id) => {
            const vehicle = VEHICLES.find((v) => v.id === id);
            if (!vehicle) return;
            setSave((prev) => {
              if (prev.ownedVehicles.includes(id) || prev.cash < vehicle.price) return prev;
              engineRef.current?.spawnOwnedVehicle(id);
              return { ...prev, cash: prev.cash - vehicle.price, ownedVehicles: [...prev.ownedVehicles, id] };
            });
          }}
          onSpawn={(id) => {
            engineRef.current?.spawnOwnedVehicle(id);
            navigate('playing');
          }}
          onPaint={(id, hex) => {
            setSave((prev) => ({ ...prev, vehicleColors: { ...prev.vehicleColors, [id]: hex } }));
            engineRef.current?.recolorVehicle(id, hex);
          }}
          onUpgradeGarage={() => {
            setSave((prev) => {
              const cost = prev.garageLevel * 6000;
              if (prev.garageLevel >= 4 || prev.cash < cost) return prev;
              return { ...prev, cash: prev.cash - cost, garageLevel: prev.garageLevel + 1 };
            });
          }}
          onClose={() => navigate(returnRef.current === 'title' ? 'title' : 'playing')}
        />
      )}

      {screen === 'weapons' && (
        <WeaponsModal
          save={save}
          equippedId={hud.equippedWeaponId}
          onEquip={(id: WeaponId) => {
            engineRef.current?.selectWeapon(id);
            setSave((prev) => ({ ...prev, equippedWeaponId: id }));
          }}
          onUpgrade={(id: WeaponId, cost: number) => {
            setSave((prev) => {
              const cur = Math.max(0, Math.min(3, prev.weaponUpgrades?.[id] ?? 0));
              if (cur >= 3 || prev.cash < cost) return prev;
              return {
                ...prev,
                cash: prev.cash - cost,
                weaponUpgrades: { ...(prev.weaponUpgrades ?? {}), [id]: cur + 1 },
              };
            });
          }}
          onRefillAll={() => engineRef.current?.refillAmmo()}
          onClose={() => navigate(returnRef.current === 'title' ? 'title' : 'playing')}
        />
      )}

      {screen === 'profile' && (
        <ProfileModal
          save={save}
          onRecruitCrew={() => {
            setSave((prev) => {
              const rank = getGangRankProgress(prev.reputation).current;
              const maxCrew = Math.min(3, rank.maxCrew);
              const cur = prev.crewCount ?? 0;
              if (cur >= maxCrew || prev.cash < CREW_RECRUIT_COST) return prev;
              return { ...prev, cash: prev.cash - CREW_RECRUIT_COST, crewCount: cur + 1 };
            });
          }}
          onClaimAchievement={(id, cash, rep) => {
            setSave((prev) => {
              const claimed = prev.claimedAchievements ?? [];
              if (claimed.includes(id)) return prev;
              return {
                ...prev,
                cash: prev.cash + cash,
                reputation: prev.reputation + rep,
                claimedAchievements: [...claimed, id],
              };
            });
          }}
          onImportSave={(data) => {
            setSave(data);
            saveValidated(data);
          }}
          onClose={() => navigate(returnRef.current === 'title' ? 'title' : 'playing')}
        />
      )}

      {screen === 'outfits' && (
        <OutfitsModal
          save={save}
          onBuy={(id) => {
            const outfit = OUTFITS.find((o) => o.id === id);
            if (!outfit) return;
            setSave((prev) => {
              if (prev.ownedOutfits.includes(id) || prev.cash < outfit.price) return prev;
              return { ...prev, cash: prev.cash - outfit.price, ownedOutfits: [...prev.ownedOutfits, id], equippedOutfitId: id };
            });
          }}
          onEquip={(id) => setSave((prev) => ({ ...prev, equippedOutfitId: id }))}
          onClose={() => navigate(returnRef.current === 'title' ? 'title' : 'playing')}
        />
      )}

      {screen === 'properties' && (
        <PropertiesModal
          save={save}
          onBuy={(id) => {
            const prop = PROPERTIES.find((p) => p.id === id);
            if (!prop) return;
            setSave((prev) => {
              if (prev.ownedProperties.includes(id) || prev.cash < prop.price) return prev;
              return { ...prev, cash: prev.cash - prop.price, ownedProperties: [...prev.ownedProperties, id] };
            });
          }}
          onTravel={(x, z) => {
            engineRef.current?.fastTravel(x, z, 0);
            navigate('playing');
          }}
          onClose={() => navigate(returnRef.current === 'title' ? 'title' : 'playing')}
        />
      )}

      {screen === 'missions' && (
        <MissionsModal
          save={save}
          activeTitle={hud.activeMissionTitle}
          onStart={(m: MissionDef) => {
            engineRef.current?.startMission(m);
            setScreen('playing');
          }}
          onCancel={() => engineRef.current?.cancelMission()}
          onClose={() => navigate(returnRef.current === 'title' ? 'title' : 'playing')}
        />
      )}

      {screen === 'map' && (
        <MapModal
          hud={hud}
          onTravel={(x, z) => {
            engineRef.current?.fastTravel(x, z, 0);
            navigate('playing');
          }}
          onClose={() => navigate(returnRef.current === 'title' ? 'title' : 'playing')}
        />
      )}

      {screen === 'settings' && (
        <SettingsModal
          settings={save.settings}
          onChange={updateSettings}
          onReset={() => {
            const fresh = createDefaultSave();
            setSave(fresh);
            saveValidated(fresh);
            navigate('title');
          }}
          onClose={() => navigate(returnRef.current === 'playing' ? 'playing' : 'title')}
        />
      )}
    </div>
  );
}
