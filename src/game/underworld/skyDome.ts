import * as THREE from 'three';

export interface SkyDomeRig {
  root: THREE.Group;
  update: (timeOfDay: number, weather: 'clear' | 'haze' | 'rain' | 'fog', elapsed: number, focusX: number, focusZ: number) => void;
  dispose: () => void;
}

export function createSkyDome(): SkyDomeRig {
  const root = new THREE.Group();

  const uniforms = {
    uTopColor: { value: new THREE.Color('#2c6db0') },
    uHorizonColor: { value: new THREE.Color('#a7c7e2') },
    uBottomColor: { value: new THREE.Color('#4a5568') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.3).normalize() },
    uSunColor: { value: new THREE.Color('#fff2cc') },
    uNightFactor: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(2500, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      varying vec3 vWorldPos;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 24.0) * 0.42 * (1.0 - uNightFactor * 0.9);
        col += vec3(1.0, 0.98, 0.9) * smoothstep(0.997, 0.9994, sunAmt) * (1.0 - uNightFactor);
        if (uNightFactor > 0.2 && h > 0.08) {
          float star = step(0.9965, hash(floor(dir.xz / max(h, 0.1) * 140.0)));
          col += vec3(star * uNightFactor * 0.85);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  root.add(skyMesh);

  // Instanced drifting puffy cloud clusters
  const cloudCount = 34;
  const puffGeo = new THREE.DodecahedronGeometry(16, 1);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
  });
  const clouds = new THREE.InstancedMesh(puffGeo, cloudMat, cloudCount * 3);
  clouds.frustumCulled = false;
  const seeds: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; spd: number }> = [];
  for (let i = 0; i < cloudCount; i++) {
    const a = (i / cloudCount) * Math.PI * 2;
    const rad = 160 + (i % 5) * 115;
    const cx = Math.cos(a) * rad;
    const cz = Math.sin(a) * rad;
    const cy = 145 + (i % 4) * 28;
    const spd = 2.5 + (i % 3) * 1.4;
    seeds.push({ x: cx, y: cy, z: cz, sx: 2.2, sy: 0.72, sz: 1.4, spd });
    seeds.push({ x: cx + 24, y: cy - 3, z: cz + 8, sx: 1.5, sy: 0.6, sz: 1.2, spd });
    seeds.push({ x: cx - 22, y: cy - 4, z: cz - 6, sx: 1.4, sy: 0.56, sz: 1.1, spd });
  }
  root.add(clouds);

  const dummy = new THREE.Object3D();
  const cTop = new THREE.Color();
  const cHor = new THREE.Color();
  const cSun = new THREE.Color();

  const update = (timeOfDay: number, weather: 'clear' | 'haze' | 'rain' | 'fog', elapsed: number, focusX: number, focusZ: number) => {
    const h = ((timeOfDay % 24) + 24) % 24;
    const nf = h >= 7.5 && h <= 17.5 ? 0 : h >= 20 || h <= 5.2 ? 1 : h > 17.5 ? (h - 17.5) / 2.5 : (7.5 - h) / 2.3;
    const sunset = Math.max(0, 1 - Math.abs(h - 18.0) / 1.9);
    const sunrise = Math.max(0, 1 - Math.abs(h - 6.5) / 1.6);
    const golden = Math.max(sunset, sunrise);

    cTop.set('#2264ad').lerp(new THREE.Color('#2c3e6b'), golden * 0.55).lerp(new THREE.Color('#070d1a'), nf * 0.96);
    cHor.set('#9ec6e8').lerp(new THREE.Color('#f09d5e'), golden * 0.92).lerp(new THREE.Color('#131d30'), nf * 0.95);
    cSun.set('#fff3cc').lerp(new THREE.Color('#ff8c42'), golden * 0.85);

    if (weather === 'rain') {
      cTop.lerp(new THREE.Color('#303d4d'), 0.65);
      cHor.lerp(new THREE.Color('#475569'), 0.65);
    } else if (weather === 'haze') {
      cHor.lerp(new THREE.Color('#d6ad78'), 0.45);
    } else if (weather === 'fog') {
      cTop.lerp(new THREE.Color('#94a3b8'), 0.6);
      cHor.lerp(new THREE.Color('#b6c2cf'), 0.72);
    }

    uniforms.uTopColor.value.copy(cTop);
    uniforms.uHorizonColor.value.copy(cHor);
    uniforms.uSunColor.value.copy(cSun);
    uniforms.uNightFactor.value = nf;

    const sunAngle = ((h - 6) / 12) * Math.PI;
    uniforms.uSunDir.value.set(Math.cos(sunAngle) * 0.82, Math.max(-0.2, Math.sin(sunAngle)), 0.42).normalize();

    skyMesh.position.set(focusX, 0, focusZ);
    clouds.position.set(focusX, 0, focusZ);

    cloudMat.color.set('#ffffff').lerp(new THREE.Color('#f5be8e'), golden * 0.55).lerp(new THREE.Color('#475569'), weather === 'rain' ? 0.72 : 0).lerp(new THREE.Color('#1f2937'), nf * 0.82);
    cloudMat.opacity = weather === 'rain' ? 0.85 : weather === 'fog' ? 0.45 : 0.68;

    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const dx = ((s.x + elapsed * s.spd + 600) % 1200) - 600;
      dummy.position.set(dx, s.y, s.z);
      dummy.scale.set(s.sx, s.sy, s.sz);
      dummy.updateMatrix();
      clouds.setMatrixAt(i, dummy.matrix);
    }
    clouds.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    puffGeo.dispose();
    cloudMat.dispose();
  };

  return { root, update, dispose };
}
