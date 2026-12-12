import * as THREE from "three";
import { wingFragment, wingVertex } from "./shaders.js";

// Brand-led palettes: [root, tip, sheen]
export const PALETTES = [
  ["#5fb8b3", "#2c5683", "#bff0f6"], // logo teal -> navy
  ["#8fdcec", "#2f7fa6", "#ffffff"], // aqua sky
  ["#3a8f8c", "#1f3f66", "#9fe3ea"], // deep brand
  ["#bde9f3", "#4f8fc0", "#ffffff"], // pearl blue
  ["#7fd1c7", "#2c6d8f", "#e6fbff"], // lagoon
];

let wingGeoR = null;
let wingGeoL = null;
let bodyGeo = null;
let headGeo = null;
const bodyMat = new THREE.MeshBasicMaterial({ color: "#17324a", transparent: true });

/** The outline of one (right) wing in the XY plane; +Y points to the head. */
export function wingShape() {
  const s = new THREE.Shape();
  // Forewing (y > 0 is forward)
  s.moveTo(0, 0.04);
  s.bezierCurveTo(0.18, 0.42, 0.62, 0.92, 1.02, 0.9);
  s.bezierCurveTo(1.24, 0.88, 1.3, 0.7, 1.18, 0.5);
  s.bezierCurveTo(1.06, 0.28, 0.8, 0.1, 0.5, 0.02);
  // Hindwing
  s.bezierCurveTo(0.86, -0.08, 1.02, -0.44, 0.86, -0.68);
  s.bezierCurveTo(0.72, -0.9, 0.42, -0.86, 0.26, -0.66);
  s.bezierCurveTo(0.14, -0.5, 0.06, -0.28, 0, -0.1);
  s.lineTo(0, 0.04);
  return s;
}

function buildGeometry() {
  if (wingGeoR) return;
  wingGeoR = new THREE.ShapeGeometry(wingShape(), 28);
  wingGeoR.rotateX(Math.PI / 2);
  wingGeoL = wingGeoR.clone();
  wingGeoL.scale(-1, 1, 1);

  bodyGeo = new THREE.CapsuleGeometry(0.045, 0.62, 4, 10);
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.translate(0, 0, -0.08);
  headGeo = new THREE.SphereGeometry(0.06, 10, 8);
  headGeo.translate(0, 0, 0.3);
}

function antennaGeometry(side) {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.0, 0.02, 0.33),
    new THREE.Vector3(0.08 * side, 0.08, 0.55),
    new THREE.Vector3(0.2 * side, 0.12, 0.7)
  );
  return new THREE.TubeGeometry(curve, 8, 0.008, 4, false);
}

export class Butterfly {
  constructor({ palette = PALETTES[0], scale = 1, far = [40, 70], detail = true, seed = Math.random() } = {}) {
    buildGeometry();
    this.group = new THREE.Group();
    this.inner = new THREE.Group();
    this.group.add(this.inner);

    this.material = new THREE.ShaderMaterial({
      vertexShader: wingVertex,
      fragmentShader: wingFragment,
      uniforms: {
        uColA: { value: new THREE.Color(palette[0]) },
        uColB: { value: new THREE.Color(palette[1]) },
        uColC: { value: new THREE.Color(palette[2]) },
        uOpacity: { value: 1 },
        uFar: { value: new THREE.Vector2(far[0], far[1]) },
        uTime: { value: 0 },
        uSeed: { value: seed * 6.28 },
      },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    // Colours are authored in sRGB; keep them as-is in the shader.
    for (const k of ["uColA", "uColB", "uColC"]) {
      const c = this.material.uniforms[k].value;
      c.setRGB(...hexToRGB(palette[["uColA", "uColB", "uColC"].indexOf(k)]));
    }

    this.right = new THREE.Mesh(wingGeoR, this.material);
    this.left = new THREE.Mesh(wingGeoL, this.material);
    this.inner.add(this.right, this.left);

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const head = new THREE.Mesh(headGeo, bodyMat);
    this.inner.add(body, head);
    if (detail) {
      this.inner.add(new THREE.Mesh(antennaGeometry(1), bodyMat));
      this.inner.add(new THREE.Mesh(antennaGeometry(-1), bodyMat));
    }

    this.group.scale.setScalar(scale);
    this.phase = seed * Math.PI * 2;
    this.freq = 8 + seed * 4;
    this.seed = seed;
  }

  flap(t, amount = 1, speed = 1) {
    const f = Math.sin(t * this.freq * speed + this.phase) * 0.5 + 0.5;
    const eased = f * f * (3 - 2 * f);
    const a = -0.22 + eased * 1.25 * amount;
    this.right.rotation.z = a;
    this.left.rotation.z = -a;
    // the body lifts as the wings beat down
    this.inner.position.y = (0.5 - eased) * 0.06 * amount;
    this.material.uniforms.uTime.value = t;
  }

  set opacity(v) {
    this.material.uniforms.uOpacity.value = v;
  }

  get opacity() {
    return this.material.uniforms.uOpacity.value;
  }
}

function hexToRGB(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
