// GLSL for the Dream Events scene. All shaders output sRGB colour directly.

export const cardVertex = /* glsl */ `
  varying vec2 vP;
  varying float vDepth;
  void main() {
    vP = position.xy;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

export const cardFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uLoaded;
  uniform vec2 uSize;
  uniform float uImgAspect;
  uniform float uRadius;
  uniform float uBorder;
  uniform float uOpacity;
  uniform float uHover;
  uniform vec2 uNear;
  uniform vec2 uFar;
  uniform float uTime;
  varying vec2 vP;
  varying float vDepth;

  float sdRound(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    vec2 halfSize = uSize * 0.5;
    float d = sdRound(vP, halfSize, uRadius);
    float aa = max(fwidth(d), 1e-4);
    float inside = 1.0 - smoothstep(-aa, aa, d);

    // soft drop shadow, offset down
    float ds = sdRound(vP - vec2(0.0, -0.09 - uHover * 0.05), halfSize * 0.97, uRadius);
    float shadow = (1.0 - smoothstep(-0.06, 0.36 + uHover * 0.08, ds)) * (0.20 + uHover * 0.06);

    vec2 ihalf = halfSize - vec2(uBorder);
    float di = sdRound(vP, ihalf, max(uRadius - uBorder, 0.005));
    float inImg = 1.0 - smoothstep(-aa, aa, di);

    vec2 uv = vP / (ihalf * 2.0) + 0.5;
    float A = ihalf.x / ihalf.y;
    if (uImgAspect > A) uv.x = (uv.x - 0.5) * A / uImgAspect + 0.5;
    else uv.y = (uv.y - 0.5) * uImgAspect / A + 0.5;
    // gentle zoom on hover
    uv = (uv - 0.5) * (1.0 - uHover * 0.05) + 0.5;

    vec3 img = texture2D(uMap, uv).rgb;
    vec3 placeholder = mix(vec3(0.80, 0.92, 0.95), vec3(0.93, 0.97, 0.99), uv.y);
    float shimmer = smoothstep(0.0, 0.25, sin(uv.x * 3.0 - uTime * 2.0) * 0.5 + 0.5) * 0.04;
    placeholder += shimmer;
    img = mix(placeholder, img, uLoaded);

    // glossy sweep on hover
    float sweep = smoothstep(0.12, 0.0, abs((uv.x + uv.y) * 0.7 - fract(uTime * 0.35) * 2.2 + 0.3));
    img += sweep * uHover * 0.12;

    vec3 frame = vec3(1.0);
    vec3 col = mix(frame, img, inImg);

    float fade = smoothstep(uNear.x, uNear.y, vDepth) * (1.0 - smoothstep(uFar.x, uFar.y, vDepth));
    vec3 shadowCol = vec3(0.07, 0.19, 0.29);
    float a = inside;
    float sa = shadow * (1.0 - a);
    vec3 outc = mix(shadowCol, col, a);
    gl_FragColor = vec4(outc, (a + sa) * fade * uOpacity);
  }
`;

export const wingVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    vN = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

export const wingFragment = /* glsl */ `
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform vec3 uColC;
  uniform float uOpacity;
  uniform vec2 uFar;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vN;
  varying vec3 vView;

  float spot(vec2 p, vec2 c, float r) {
    return 1.0 - smoothstep(r * 0.7, r, distance(p, c));
  }

  void main() {
    vec2 p = vUv;
    float r = length(p);
    float ang = atan(p.y, p.x);
    bool fore = p.y > 0.02;

    // base gradient: root -> tip
    vec3 col = mix(uColA, uColB, smoothstep(0.05, 1.05, r));

    // radiating veins
    float v = abs(sin(ang * 6.0 + r * 1.2 + uSeed));
    float vein = (1.0 - smoothstep(0.0, 0.07, v)) * smoothstep(0.18, 0.55, r) * 0.45;
    col = mix(col, uColB * 0.6, vein);

    // darker outer border
    float rim = fore ? smoothstep(0.92, 1.18, r) : smoothstep(0.66, 0.98, r);
    col = mix(col, uColB * 0.48, rim * 0.85);

    // pearl spots along the border
    float s = 0.0;
    s += spot(p, vec2(1.06, 0.70), 0.045);
    s += spot(p, vec2(0.96, 0.80), 0.04);
    s += spot(p, vec2(1.12, 0.56), 0.035);
    s += spot(p, vec2(0.84, 0.86), 0.03);
    s += spot(p, vec2(0.80, -0.58), 0.04);
    s += spot(p, vec2(0.66, -0.70), 0.035);
    s += spot(p, vec2(0.90, -0.42), 0.03);
    col = mix(col, vec3(1.0), clamp(s, 0.0, 1.0) * 0.92);

    // inner glow at the root
    col = mix(col, uColC, (1.0 - smoothstep(0.0, 0.42, r)) * 0.35);

    // iridescent sheen
    float facing = abs(dot(normalize(vN), normalize(vView)));
    float fres = pow(1.0 - facing, 2.0);
    vec3 irid = 0.5 + 0.5 * cos(6.2831 * (fres * 0.6 + vec3(0.0, 0.33, 0.67) + uTime * 0.05));
    col += mix(uColC, irid, 0.35) * fres * 0.45;
    col += uColC * 0.08;

    float fade = smoothstep(0.4, 1.4, vDepth) * (1.0 - smoothstep(uFar.x, uFar.y, vDepth));
    gl_FragColor = vec4(col, uOpacity * fade);
  }
`;

export const bokehVertex = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aSeed;
  uniform float uTime;
  uniform float uCamZ;
  uniform float uCamY;
  uniform float uPixelRatio;
  uniform float uRange;
  uniform float uSpeed;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float D = 2.0 + mod(p.z + uCamZ, uRange);
    vec3 w = vec3(
      p.x + sin(uTime * 0.21 + aSeed * 6.2831) * 0.35,
      uCamY + mod(p.y + uTime * uSpeed * (0.4 + aSeed) + 10.0, 20.0) - 10.0,
      uCamZ - D
    );
    vec4 mv = viewMatrix * vec4(w, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (14.0 / max(-mv.z, 0.5));
    vAlpha = smoothstep(2.0, 6.0, D) * (1.0 - smoothstep(uRange * 0.65, uRange, D));
    vColor = aColor;
  }
`;

export const bokehFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float disk = 1.0 - smoothstep(0.30, 0.5, d);
    float ring = smoothstep(0.5, 0.44, d) - smoothstep(0.44, 0.36, d);
    float a = disk * 0.42 + ring * 0.22;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor + ring * 0.12, a * vAlpha);
  }
`;

export const glowVertex = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (14.0 / max(-mv.z, 0.5));
    float depth = -mv.z;
    vAlpha = uOpacity * aAlpha * smoothstep(0.8, 3.0, depth) * (1.0 - smoothstep(40.0, 70.0, depth));
    vColor = aColor;
  }
`;

export const glowFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float a = pow(1.0 - smoothstep(0.0, 0.5, d), 1.6);
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

export const lanternVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

export const lanternFragment = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float facing = abs(dot(vN, vView));
    vec3 hot = vec3(1.0, 0.86, 0.52);
    vec3 warm = vec3(0.97, 0.58, 0.24);
    vec3 col = mix(hot, warm, smoothstep(0.0, 1.0, vUv.y));
    col = mix(col, vec3(1.0, 0.95, 0.8), pow(facing, 3.0) * 0.5);
    // paper ribs
    float rib = smoothstep(0.92, 1.0, abs(sin(vUv.x * 3.14159 * 6.0)));
    col *= 1.0 - rib * 0.12;
    float fade = smoothstep(0.6, 2.0, vDepth) * (1.0 - smoothstep(38.0, 62.0, vDepth));
    gl_FragColor = vec4(col, 0.92 * fade);
  }
`;

export const beamVertex = /* glsl */ `
  varying float vAlong;
  varying float vFacing;
  varying float vDepth;
  void main() {
    vAlong = uv.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFacing = abs(dot(n, normalize(-mv.xyz)));
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

export const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlong;
  varying float vFacing;
  varying float vDepth;
  void main() {
    float a = pow(vAlong, 1.6) * pow(vFacing, 2.2);
    float fade = smoothstep(1.0, 4.0, vDepth) * (1.0 - smoothstep(36.0, 60.0, vDepth));
    gl_FragColor = vec4(uColor, a * uOpacity * fade);
  }
`;
