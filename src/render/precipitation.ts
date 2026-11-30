// 降る雨と雪の粒（2026-11-30 ユーザーの指定: 雨・雪の天候。見た目だけ）。
// カメラのまわりの箱の中に粒を置き、落ちる動きは頂点シェーダーで時刻から決める（毎フレーム頂点を書き換えない）。
// 粒の位置は世界に留まり、カメラが動くと箱の反対側から入ってくる（箱の大きさで折り返す）。

import * as THREE from "three";

/** 箱の大きさ (m)。雨は細い線なので小さめ、雪は遠くまで見えるので大きめ */
const RAIN_BOX = new THREE.Vector3(36, 22, 36);
const SNOW_BOX = new THREE.Vector3(50, 26, 50);
/** 粒の数（標準・軽量） */
const RAIN_N = { standard: 7000, light: 3000 };
const SNOW_N = { standard: 6000, light: 2500 };
/** 落ちる速さ (m/s) と雨の線の長さ (m) */
const RAIN_FALL = 9;
const RAIN_LEN = 0.55;
const SNOW_FALL = 1.1;

const COMMON = /* glsl */ `
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform vec3 uFall;
attribute vec3 seed;
// 世界に留まる粒の位置: 種の位置から落ちた分を引き、カメラのまわりの箱へ折り返す
vec3 dropPos(vec3 s) {
  vec3 p = s * uBox - uFall * uTime - uCam;
  p = p - floor(p / uBox) * uBox - 0.5 * uBox;
  return uCam + p;
}`;

function rainGeometry(n: number): THREE.BufferGeometry {
  const seed = new Float32Array(n * 2 * 3);
  const end = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = Math.random(), y = Math.random(), z = Math.random();
    seed.set([x, y, z, x, y, z], i * 6);
    end[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 3));
  g.setAttribute("end", new THREE.BufferAttribute(end, 1));
  // 位置は使わないが、three.js が描く数を決めるのに要る
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
  return g;
}

function snowGeometry(n: number): THREE.BufferGeometry {
  const seed = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 3));
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}

export class Precipitation {
  readonly group = new THREE.Group();
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private rainMat: THREE.ShaderMaterial;
  private snowMat: THREE.ShaderMaterial;
  private n = { rain: RAIN_N.standard, snow: SNOW_N.standard };

  constructor() {
    this.group.name = "precipitation";
    const uni = (box: THREE.Vector3, fall: THREE.Vector3) => ({
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uBox: { value: box.clone() },
      uFall: { value: fall },
      uColor: { value: new THREE.Color(1, 1, 1) },
      uAlpha: { value: 0 },
    });
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: { ...uni(RAIN_BOX, new THREE.Vector3(0.8, RAIN_FALL, 0.3)), uLen: { value: RAIN_LEN } },
      vertexShader: /* glsl */ `
        ${COMMON}
        uniform float uLen;
        attribute float end;
        varying float vFade;
        void main() {
          vec3 p = dropPos(seed);
          // 線の下の端は落ちる向きに伸ばす
          p -= normalize(uFall) * uLen * end;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vFade = (1.0 - smoothstep(0.25 * uBox.x, 0.5 * uBox.x, length(p - uCam))) * (0.35 + 0.65 * end);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying float vFade;
        void main() { gl_FragColor = vec4(uColor, uAlpha * vFade); }`,
      transparent: true,
      depthWrite: false,
    });
    this.snowMat = new THREE.ShaderMaterial({
      uniforms: { ...uni(SNOW_BOX, new THREE.Vector3(0.4, SNOW_FALL, 0.15)), uScale: { value: 400 } },
      vertexShader: /* glsl */ `
        ${COMMON}
        uniform float uScale;
        varying float vFade;
        void main() {
          vec3 p = dropPos(seed);
          // 揺れながら落ちる（見た目だけの動き）
          float ph = seed.x * 37.0 + seed.z * 11.0;
          p.x += 0.35 * sin(uTime * 0.9 + ph);
          p.z += 0.35 * cos(uTime * 0.7 + ph * 1.3);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float size = 0.08 + 0.08 * seed.y;
          gl_PointSize = max(1.0, size * uScale / -mv.z);
          vFade = 1.0 - smoothstep(0.25 * uBox.x, 0.5 * uBox.x, length(p - uCam));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying float vFade;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r = dot(c, c);
          if (r > 0.25) discard;
          gl_FragColor = vec4(uColor, uAlpha * vFade * (1.0 - 2.0 * r));
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.rain = new THREE.LineSegments(rainGeometry(RAIN_N.standard), this.rainMat);
    this.snow = new THREE.Points(snowGeometry(SNOW_N.standard), this.snowMat);
    for (const o of [this.rain, this.snow]) {
      o.frustumCulled = false;
      o.renderOrder = 10;
      o.visible = false;
      this.group.add(o);
    }
  }

  setQuality(light: boolean) {
    this.n = light ? { rain: RAIN_N.light, snow: SNOW_N.light } : { rain: RAIN_N.standard, snow: SNOW_N.standard };
  }

  /**
   * 毎フレーム。cam は描画座標のカメラ、rain・snow は降る量 0〜1、light は光の明るさ（Environment.light）、
   * pxScale は 1m の粒が 1m 先で何画素になるか（画面の高さ ÷ (2 tan(fov/2))）
   */
  update(cam: THREE.Vector3, timeS: number, rain: number, snow: number, light: number, pxScale: number) {
    this.rain.visible = rain > 0.01;
    this.snow.visible = snow > 0.01;
    // 時刻は折り返す（大きな値で精度が落ちないように。折り返しの瞬間の跳びは目立たない）
    const t = timeS % 600;
    if (this.rain.visible) {
      const u = this.rainMat.uniforms;
      u.uTime.value = t;
      (u.uCam.value as THREE.Vector3).copy(cam);
      (u.uColor.value as THREE.Color).setRGB(0.75, 0.8, 0.88).multiplyScalar(0.35 + 0.65 * light);
      u.uAlpha.value = 0.3 + 0.35 * rain;
      this.rain.geometry.setDrawRange(0, Math.round(this.n.rain * Math.min(1, rain * 1.25)) * 2);
    }
    if (this.snow.visible) {
      const u = this.snowMat.uniforms;
      u.uTime.value = t;
      (u.uCam.value as THREE.Vector3).copy(cam);
      (u.uColor.value as THREE.Color).setRGB(0.95, 0.97, 1).multiplyScalar(0.45 + 0.55 * light);
      u.uAlpha.value = 0.85;
      u.uScale.value = pxScale;
      this.snow.geometry.setDrawRange(0, Math.round(this.n.snow * Math.min(1, snow * 1.25)));
    }
  }
}
