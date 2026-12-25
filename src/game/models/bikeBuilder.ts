import * as THREE from 'three';
import type { BikeCustomization, BikeSpec } from '../types';

export interface BuiltBikeRig {
  root: THREE.Group;
  leanGroup: THREE.Group; // Lean (roll) + wheelie (pitch)
  chassisGroup: THREE.Group; // Vertical suspension bounce
  frontFork: THREE.Group; // Steering yaw
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  riderGroup: THREE.Group;
  headlightLensMat: THREE.MeshStandardMaterial;
  headlightSpot: THREE.SpotLight;
  headlightCone: THREE.Mesh;
  brakeLightMat: THREE.MeshStandardMaterial;
  nitroFlame: THREE.Mesh;
  nitroFlameMat: THREE.MeshBasicMaterial;
  underglowMesh: THREE.Mesh;
  underglowMat: THREE.MeshBasicMaterial;
  contactShadow: THREE.Mesh;
  applyCustomization: (c: BikeCustomization) => void;
  setLightsIntensity: (nightFactor: number, braking: boolean, nitroOn: boolean) => void;
  dispose: () => void;
}

export function buildMotorcycleRig(
  spec: BikeSpec,
  customization: BikeCustomization,
  shadowTex: THREE.Texture,
  options?: { isPlayer?: boolean }
): BuiltBikeRig {
  const isPlayer = options?.isPlayer ?? true;
  const style = spec.bodyStyle;
  const isScooter = style === 'scooter';
  const isSport = style === 'sport' || style === 'super';
  const isCruiser = style === 'cruiser' || style === 'classic';
  const isDirt = style === 'dirt' || style === 'adventure';

  const root = new THREE.Group();
  const leanGroup = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(leanGroup);
  leanGroup.add(chassisGroup);

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.primaryColor),
    metalness: isScooter ? 0.25 : 0.65,
    roughness: isScooter ? 0.35 : 0.26,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.accentColor),
    metalness: 0.45,
    roughness: 0.38,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.85,
    roughness: 0.22,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x17181c,
    roughness: 0.88,
    metalness: 0.05,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3af,
    metalness: 0.88,
    roughness: 0.24,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1f242c,
    metalness: 0.65,
    roughness: 0.48,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: isCruiser ? 0x3b261b : 0x18191d,
    roughness: 0.82,
    metalness: 0.04,
  });

  const headlightLensMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.headlightColor),
    emissive: new THREE.Color(customization.headlightColor),
    emissiveIntensity: 1.4,
    roughness: 0.1,
    metalness: 0.2,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    emissive: 0xdc2626,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });

  // Dimensions tuned by bike class
  const wheelRadius = isScooter ? 0.25 : isDirt ? 0.38 : 0.33;
  const tireTube = isScooter ? 0.08 : isSport ? 0.1 : 0.085;
  const wheelbase = isCruiser ? 1.5 : isScooter ? 1.24 : isDirt ? 1.44 : 1.38;
  const frontZ = -wheelbase * 0.5;
  const rearZ = wheelbase * 0.5;

  const buildWheel = (radius: number, tube: number): THREE.Group => {
    const wg = new THREE.Group();
    const tireGeo = new THREE.TorusGeometry(radius - tube * 0.5, tube, 10, 22);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = isPlayer;
    wg.add(tire);

    const rimGeo = new THREE.TorusGeometry(radius - tube * 1.15, tube * 0.32, 8, 18);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.y = Math.PI / 2;
    wg.add(rim);

    // Spokes
    const spokeGeo = new THREE.BoxGeometry(0.025, (radius - tube) * 1.78, 0.032);
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.x = (i * Math.PI) / 4;
      wg.add(sp);
    }

    // Brake disc
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.025, 16), metalMat);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = 0.065;
    wg.add(disc);

    // Hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 12), darkMetalMat);
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);
    return wg;
  };

  // Wheels positioned along Z (-Z is forward in Three.js)
  const frontWheel = buildWheel(wheelRadius, tireTube * 0.9);
  const rearWheel = buildWheel(wheelRadius, isSport ? tireTube * 1.25 : tireTube);
  rearWheel.position.set(0, wheelRadius, rearZ);
  chassisGroup.add(rearWheel);

  // Front steering fork group pivots around front steering head
  const frontFork = new THREE.Group();
  frontFork.position.set(0, wheelRadius, frontZ);
  frontWheel.position.set(0, 0, 0);
  frontFork.add(frontWheel);

  // Dual fork legs
  const forkLen = isDirt ? 0.88 : isScooter ? 0.62 : 0.72;
  const forkLegGeo = new THREE.CylinderGeometry(0.028, 0.024, forkLen, 8);
  const forkMat = spec.id === 'ktm_exc300' || spec.id === 'panigale_v4s' || spec.id === 'gs_850' ? rimMat : metalMat;
  for (const sx of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(forkLegGeo, forkMat);
    leg.position.set(sx, forkLen * 0.46, 0.1);
    leg.rotation.x = -0.34;
    leg.castShadow = isPlayer;
    frontFork.add(leg);
  }

  // Front fender
  const fender = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.04, 0.46),
    primaryMat
  );
  fender.position.set(0, isDirt ? wheelRadius + 0.25 : wheelRadius + 0.08, -0.04);
  fender.rotation.x = isDirt ? 0.18 : 0.08;
  frontFork.add(fender);

  // Triple clamp & Handlebars
  const barY = forkLen * 0.88;
  const barZ = 0.22;
  const barWidth = isDirt ? 0.84 : isCruiser ? 0.78 : isSport ? 0.62 : 0.7;
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, barWidth, 8), darkMetalMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, barY, barZ);
  frontFork.add(handlebar);

  // Grips & mirrors
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.13, 8), seatMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * (barWidth * 0.44), barY, barZ + 0.02);
    frontFork.add(grip);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.18, 6), darkMetalMat);
    stem.position.set(side * (barWidth * 0.3), barY + 0.1, barZ - 0.02);
    stem.rotation.z = -side * 0.32;
    frontFork.add(stem);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.025), darkMetalMat);
    mirror.position.set(side * (barWidth * 0.37), barY + 0.18, barZ - 0.02);
    frontFork.add(mirror);
  }

  // Headlight assembly
  const headGroup = new THREE.Group();
  headGroup.position.set(0, isScooter ? barY - 0.14 : barY - 0.18, barZ - 0.18);
  if (isCruiser || style === 'commuter') {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.16, 14), darkMetalMat);
    shell.rotation.x = Math.PI / 2;
    headGroup.add(shell);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.098, 14), headlightLensMat);
    lens.position.z = -0.082;
    lens.rotation.y = Math.PI;
    headGroup.add(lens);
  } else {
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.19, 0.24), primaryMat);
    headGroup.add(cowl);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.04), headlightLensMat);
    lens.position.set(0, -0.02, -0.115);
    headGroup.add(lens);
  }
  frontFork.add(headGroup);

  // Digital dash cluster
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.09), darkMetalMat);
  dash.position.set(0, barY + 0.02, barZ - 0.08);
  dash.rotation.x = -0.5;
  frontFork.add(dash);

  chassisGroup.add(frontFork);

  // --- CHASSIS / BODY SILHOUETTE ---
  const chassisY = wheelRadius + (isScooter ? 0.12 : isDirt ? 0.24 : 0.16);

  if (isScooter) {
    // Flat floorboard + tall leg shield + wide rear body panel
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.62), darkMetalMat);
    floor.position.set(0, chassisY - 0.08, 0.02);
    floor.castShadow = isPlayer;
    chassisGroup.add(floor);

    const frontApron = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.56, 0.28), primaryMat);
    frontApron.position.set(0, chassisY + 0.22, -0.34);
    frontApron.rotation.x = -0.22;
    frontApron.castShadow = isPlayer;
    chassisGroup.add(frontApron);

    const rearPod = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.72), primaryMat);
    rearPod.position.set(0, chassisY + 0.14, 0.38);
    rearPod.castShadow = isPlayer;
    chassisGroup.add(rearPod);
  } else {
    // Frame cradle + engine block
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.48), darkMetalMat);
    engine.position.set(0, chassisY + 0.04, 0.05);
    engine.castShadow = isPlayer;
    chassisGroup.add(engine);

    const finHighlight = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.32), metalMat);
    finHighlight.position.set(0, chassisY + 0.08, 0.02);
    chassisGroup.add(finHighlight);

    // Fuel tank sculpted to style
    const tankH = isSport ? 0.28 : isDirt ? 0.24 : 0.27;
    const tankW = isCruiser ? 0.36 : isSport ? 0.38 : 0.32;
    const tankL = isCruiser ? 0.58 : isSport ? 0.58 : 0.52;
    const tank = new THREE.Mesh(new THREE.BoxGeometry(tankW, tankH, tankL), primaryMat);
    tank.position.set(0, chassisY + (isDirt ? 0.38 : 0.34), -0.14);
    tank.rotation.x = isSport ? -0.12 : -0.06;
    tank.castShadow = isPlayer;
    chassisGroup.add(tank);

    // Side fairing or tank shrouds
    if (isSport) {
      for (const sx of [-1, 1]) {
        const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.68), primaryMat);
        fairing.position.set(sx * 0.22, chassisY + 0.16, -0.26);
        fairing.rotation.x = -0.15;
        fairing.castShadow = isPlayer;
        chassisGroup.add(fairing);

        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.52), accentMat);
        stripe.position.set(sx * 0.225, chassisY + 0.2, -0.24);
        stripe.rotation.x = -0.22;
        chassisGroup.add(stripe);
      }
      // Aero windscreen
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.24, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, transparent: true, opacity: 0.68, roughness: 0.08, metalness: 0.2 })
      );
      screen.position.set(0, chassisY + 0.54, -0.44);
      screen.rotation.x = -0.78;
      chassisGroup.add(screen);
    } else if (style === 'adventure') {
      // High rally windscreen + beak + side pannier accents
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.34), primaryMat);
      beak.position.set(0, chassisY + 0.4, -0.58);
      beak.rotation.x = 0.18;
      chassisGroup.add(beak);
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.34, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.55, roughness: 0.08 })
      );
      screen.position.set(0, chassisY + 0.64, -0.46);
      screen.rotation.x = -0.35;
      chassisGroup.add(screen);
      for (const sx of [-1, 1]) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.38), accentMat);
        box.position.set(sx * 0.28, chassisY + 0.24, 0.56);
        chassisGroup.add(box);
      }
    } else {
      // Accent stripes on tank sides
      for (const sx of [-1, 1]) {
        const badge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.28), accentMat);
        badge.position.set(sx * (tankW * 0.5 + 0.01), chassisY + 0.35, -0.14);
        chassisGroup.add(badge);
      }
    }
  }

  // Seat
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(isScooter ? 0.36 : isDirt ? 0.22 : 0.28, 0.11, isScooter ? 0.64 : 0.62),
    seatMat
  );
  seat.position.set(0, chassisY + (isScooter ? 0.35 : isCruiser ? 0.24 : 0.34), isScooter ? 0.34 : 0.28);
  seat.rotation.x = isSport ? 0.12 : 0;
  chassisGroup.add(seat);

  // Tail cowl & rear fender
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.38), primaryMat);
  tail.position.set(0, chassisY + (isSport ? 0.42 : 0.32), rearZ - 0.08);
  tail.rotation.x = isSport ? 0.22 : 0.05;
  chassisGroup.add(tail);

  // Taillight / brake light
  const brakeLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 0.05), brakeLightMat);
  brakeLight.position.set(0, chassisY + (isSport ? 0.44 : 0.33), rearZ + 0.12);
  chassisGroup.add(brakeLight);

  // Swingarm
  for (const sx of [-0.12, 0.12]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.55), darkMetalMat);
    arm.position.set(sx, wheelRadius + 0.04, rearZ * 0.62);
    chassisGroup.add(arm);
  }

  // Exhaust pipe(s)
  const exhaustCount = spec.id === 'jawa_300' || spec.id === 'hayabusa_1300' ? 2 : 1;
  const exhaustMat = isCruiser ? metalMat : darkMetalMat;
  for (let i = 0; i < exhaustCount; i++) {
    const sx = exhaustCount === 2 ? (i === 0 ? -0.2 : 0.2) : 0.2;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.78, 10), exhaustMat);
    pipe.rotation.x = Math.PI / 2 - (isSport ? 0.26 : 0.08);
    pipe.position.set(sx, chassisY + (isSport ? 0.06 : -0.02), 0.42);
    chassisGroup.add(pipe);
  }

  // Nitro Exhaust Flame cone
  const nitroFlameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(customization.exhaustFlameColor),
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nitroFlame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.95, 10), nitroFlameMat);
  nitroFlame.rotation.x = Math.PI / 2;
  nitroFlame.position.set(exhaustCount === 2 ? 0 : 0.2, chassisY + (isSport ? 0.12 : 0), rearZ + 0.52);
  nitroFlame.visible = false;
  chassisGroup.add(nitroFlame);

  // --- RIDER ---
  const riderGroup = new THREE.Group();
  const jacketMat = new THREE.MeshStandardMaterial({ color: isSport ? 0x1e293b : 0x293241, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.88 });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.primaryColor),
    metalness: 0.55,
    roughness: 0.18,
    clearcoat: 1,
  });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.08 });

  const forwardLean = isSport ? -0.52 : isDirt ? -0.18 : isCruiser ? 0.08 : -0.22;
  const torsoY = chassisY + (isScooter ? 0.64 : isCruiser ? 0.54 : 0.66);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.2), jacketMat);
  torso.position.set(0, torsoY, 0.18);
  torso.rotation.x = forwardLean;
  torso.castShadow = isPlayer;
  riderGroup.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), helmetMat);
  helmet.position.set(0, torsoY + 0.34, 0.18 + Math.sin(forwardLean) * 0.28);
  helmet.castShadow = isPlayer;
  riderGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.1), visorMat);
  visor.position.set(0, torsoY + 0.33, 0.06 + Math.sin(forwardLean) * 0.28);
  riderGroup.add(visor);

  // Arms reaching toward handlebars
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.48, 8), jacketMat);
    arm.position.set(sx * 0.23, torsoY + 0.08, -0.06);
    arm.rotation.x = -1.18 + forwardLean * 0.3;
    arm.rotation.z = sx * 0.18;
    riderGroup.add(arm);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.052, 0.5, 8), pantsMat);
    leg.position.set(sx * 0.18, chassisY + 0.18, 0.14);
    leg.rotation.x = 0.28;
    riderGroup.add(leg);
  }
  chassisGroup.add(riderGroup);

  // --- HEADLIGHT SPOTLIGHT & VOLUMETRIC CONE ---
  const headlightSpot = new THREE.SpotLight(
    new THREE.Color(customization.headlightColor),
    0,
    55,
    Math.PI * 0.21,
    0.55,
    1.2
  );
  headlightSpot.position.set(0, barY - 0.1, frontZ - 0.2);
  headlightSpot.target.position.set(0, 0, frontZ - 26);
  if (isPlayer) {
    frontFork.add(headlightSpot);
    frontFork.add(headlightSpot.target);
  }

  const coneGeo = new THREE.ConeGeometry(2.6, 15, 16, 1, true);
  coneGeo.translate(0, -7.5, 0);
  coneGeo.rotateX(Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(customization.headlightColor),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const headlightCone = new THREE.Mesh(coneGeo, coneMat);
  headlightCone.position.set(0, barY - 0.14, frontZ - 0.22);
  frontFork.add(headlightCone);

  // --- UNDERGLOW ---
  const underglowMat = new THREE.MeshBasicMaterial({
    color: customization.underglowColor === 'none' ? 0x000000 : new THREE.Color(customization.underglowColor),
    map: shadowTex,
    transparent: true,
    opacity: customization.underglowColor === 'none' ? 0 : 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underglowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.7), underglowMat);
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.05;
  underglowMesh.visible = customization.underglowColor !== 'none';
  root.add(underglowMesh);

  // --- CONTACT SHADOW ---
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 2.5),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  const applyCustomization = (c: BikeCustomization) => {
    primaryMat.color.set(c.primaryColor);
    accentMat.color.set(c.accentColor);
    rimMat.color.set(c.rimColor);
    helmetMat.color.set(c.primaryColor);
    headlightLensMat.color.set(c.headlightColor);
    headlightLensMat.emissive.set(c.headlightColor);
    headlightSpot.color.set(c.headlightColor);
    coneMat.color.set(c.headlightColor);
    nitroFlameMat.color.set(c.exhaustFlameColor);
    if (c.underglowColor === 'none') {
      underglowMesh.visible = false;
      underglowMat.opacity = 0;
    } else {
      underglowMesh.visible = true;
      underglowMat.color.set(c.underglowColor);
      underglowMat.opacity = 0.62;
    }
  };

  const setLightsIntensity = (nightFactor: number, braking: boolean, nitroOn: boolean) => {
    const nf = Math.max(0, Math.min(1, nightFactor));
    headlightSpot.intensity = isPlayer ? nf * 18 : 0;
    coneMat.opacity = nf * 0.14;
    headlightLensMat.emissiveIntensity = 1.0 + nf * 2.2;
    brakeLightMat.emissiveIntensity = braking ? 4.2 : 0.7 + nf * 1.1;
    nitroFlame.visible = nitroOn;
    if (nitroOn) {
      const s = 0.8 + Math.random() * 0.55;
      nitroFlame.scale.set(1, s, 1);
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });
  };

  return {
    root,
    leanGroup,
    chassisGroup,
    frontFork,
    frontWheel,
    rearWheel,
    riderGroup,
    headlightLensMat,
    headlightSpot,
    headlightCone,
    brakeLightMat,
    nitroFlame,
    nitroFlameMat,
    underglowMesh,
    underglowMat,
    contactShadow,
    applyCustomization,
    setLightsIntensity,
    dispose,
  };
}
