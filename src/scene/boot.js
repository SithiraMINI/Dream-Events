// First step of the 3D: gpu.js (in <head>) already decided whether this device
// can draw it smoothly. Only then download three.js and the scene.
const root = document.documentElement;

if (document.getElementById("scene-canvas") && !root.classList.contains("no-webgl")) {
  import("./index.js");
} else {
  root.classList.add("no-webgl");
  root.classList.add("scene-ready");
  window.dispatchEvent(new CustomEvent("de:scene-ready"));
}
