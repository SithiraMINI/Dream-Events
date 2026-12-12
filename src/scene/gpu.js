// Runs in <head>, before the page is first drawn: decide straight away whether this
// device gets the 3D, so the layout never jumps between the 3D and still versions.
// (A plain script, not a module, so it runs before the first paint.)
(() => {
  const root = document.documentElement;
  // A GPU is needed for the 3D to feel smooth. Without one (software rendering such as
  // SwiftShader or llvmpipe, used by some old PCs and by speed-test robots), or when the
  // visitor asked to save data, show the still version of the page instead.
  function hasFastWebGL() {
    if (navigator.connection?.saveData) return false;
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") || c.getContext("webgl");
      if (!gl) return false;
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(name)) {
        root.classList.add("lite-3d");
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  if (!hasFastWebGL()) root.classList.add("no-webgl");
})();
