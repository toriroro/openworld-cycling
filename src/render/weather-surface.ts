// 雨で濡れた面と、雪の積もった面（2026-11-30 ユーザーの指定: 雨・雪の天候。見た目だけ）。
// 地面・道・建物の材質（MeshStandardMaterial）に、上を向いた面ほど濡らす・白くする式を足す。
// どの材質も同じ uniform を見るので、量を変えても材質を作り直さない。人・車・木には付けない（呼ぶ側が群れを選ぶ）。

import * as THREE from "three";

/** 濡れ（0〜1）と積雪（0〜1）。Environment が毎フレーム決める */
export const weatherSurface = {
  uWet: { value: 0 },
  uSnow: { value: 0 },
};

/**
 * 材質ごとの積もり方（userData.weatherSnow、既定 1）。道は車が通って溶けるので薄くする。
 * userData.noWeather の材質（水面など）には付けない。
 */
const SNOW_DEFAULT = 1;

const patched = new WeakSet<THREE.Material>();

function patch(m: THREE.MeshStandardMaterial) {
  patched.add(m);
  if (m.userData.noWeather) return;
  const k = typeof m.userData.weatherSnow === "number" ? m.userData.weatherSnow : SNOW_DEFAULT;
  const prev = m.onBeforeCompile;
  // 前の鍵は、式を足す前に取っておく（既定の鍵は onBeforeCompile の文字列なので、差し替えた後に呼ぶと材質ごとの違いが消える）
  const prevKey = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    sh.uniforms.uWet = weatherSurface.uWet;
    sh.uniforms.uSnow = weatherSurface.uSnow;
    if (!sh.fragmentShader.includes("#include <normal_fragment_maps>")) return;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uWet;\nuniform float uSnow;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          // 上を向いた面ほど濡れ、雪が積もる（世界の上向きとの内積）
          float up = inverseTransformDirection( normal, viewMatrix ).y;
          float wet = uWet * smoothstep( 0.3, 0.8, up );
          diffuseColor.rgb *= 1.0 - 0.35 * wet;
          #ifdef STANDARD
            roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.45, wet );
          #endif
          float snow = uSnow * ${k.toFixed(3)} * smoothstep( 0.45, 0.85, up );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.89, 0.93 ), snow );
          #ifdef STANDARD
            roughnessFactor = mix( roughnessFactor, 0.85, snow );
          #endif
        }`,
      );
  };
  m.customProgramCacheKey = () => `${prevKey}|wx${k.toFixed(3)}`;
  m.needsUpdate = true;
}

/** 群れの中の材質に、濡れと積雪の式を足す（まだ足していない物だけ。重いので 1 秒に 1 回ほど呼ぶ） */
export function applyWeatherSurface(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      if (!m || patched.has(m)) continue;
      if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial && !(m as THREE.ShaderMaterial).isShaderMaterial) patch(m as THREE.MeshStandardMaterial);
      else patched.add(m);
    }
  });
}
