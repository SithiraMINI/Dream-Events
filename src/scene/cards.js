import * as THREE from "three";
import { cardFragment, cardVertex } from "./shaders.js";

const MARGIN = 0.45; // room for the drop shadow
const blank = new THREE.DataTexture(new Uint8Array([214, 238, 244, 255]), 1, 1);
blank.needsUpdate = true;

export class PhotoCard {
  constructor(photo, width, { near = [1.2, 3.2], far = [34, 62], maxHeight = Infinity } = {}) {
    const aspect = photo.w / photo.h;
    // cards are slightly more square than the photo for a calmer rhythm
    const cardAspect = THREE.MathUtils.clamp(aspect, 0.72, 1.45);
    let w = width;
    let h = width / cardAspect;
    if (h > maxHeight) {
      h = maxHeight;
      w = h * cardAspect;
    }
    this.photo = photo;
    this.size = new THREE.Vector2(w, h);
    const geo = new THREE.PlaneGeometry(w + MARGIN * 2, h + MARGIN * 2);
    this.material = new THREE.ShaderMaterial({
      vertexShader: cardVertex,
      fragmentShader: cardFragment,
      uniforms: {
        uMap: { value: blank },
        uLoaded: { value: 0 },
        uSize: { value: this.size },
        uImgAspect: { value: aspect },
        uRadius: { value: Math.min(w, h) * 0.07 },
        uBorder: { value: Math.min(w, h) * 0.035 },
        uOpacity: { value: 1 },
        uHover: { value: 0 },
        uNear: { value: new THREE.Vector2(near[0], near[1]) },
        uFar: { value: new THREE.Vector2(far[0], far[1]) },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.userData.card = this;
    this.hover = 0;
    this.hoverTarget = 0;
    this.loaded = false;
    this.loadT = 0;
  }

  setTexture(tex) {
    this.material.uniforms.uMap.value = tex;
    this.loaded = true;
  }

  update(t, dt) {
    const u = this.material.uniforms;
    u.uTime.value = t;
    this.hover += (this.hoverTarget - this.hover) * Math.min(1, dt * 8);
    u.uHover.value = this.hover;
    if (this.loaded && this.loadT < 1) {
      this.loadT = Math.min(1, this.loadT + dt * 2.5);
      u.uLoaded.value = this.loadT;
    }
  }

  /** true if a raycast hit lands on the card itself, not its shadow margin */
  hitsCard(hit) {
    const p = this.mesh.worldToLocal(hit.point.clone());
    return Math.abs(p.x) <= this.size.x / 2 && Math.abs(p.y) <= this.size.y / 2;
  }
}

/** Loads textures a few at a time and uploads each one as soon as it arrives. */
export class TextureQueue {
  constructor(renderer, concurrency = 3) {
    this.renderer = renderer;
    this.loader = new THREE.TextureLoader();
    this.queue = [];
    this.active = 0;
    this.concurrency = concurrency;
    this.cache = new Map();
    this.maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }

  load(url, priority = false) {
    if (this.cache.has(url)) return this.cache.get(url);
    let resolve;
    const promise = new Promise((r) => (resolve = r));
    this.cache.set(url, promise);
    const job = { url, resolve };
    if (priority) this.queue.unshift(job);
    else this.queue.push(job);
    this.pump();
    return promise;
  }

  pump() {
    while (this.active < this.concurrency && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      this.loader.load(
        job.url,
        (tex) => {
          tex.anisotropy = this.maxAniso;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.generateMipmaps = true;
          try {
            this.renderer.initTexture(tex);
          } catch (_) {
            /* upload lazily on first render instead */
          }
          job.resolve(tex);
          this.active--;
          this.pump();
        },
        undefined,
        () => {
          job.resolve(null);
          this.active--;
          this.pump();
        }
      );
    }
  }
}
