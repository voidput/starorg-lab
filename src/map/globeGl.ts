// The globe itself, drawn by a WebGL 2 fragment shader: one ray per pixel against the sphere, then the game's picture
// or the altitude colours, hill shading, contour lines, clouds, day and night, air and stars. No meshes, no library.
// The places, labels and rings are drawn over it on a 2D canvas (SurfaceCanvas.tsx) with the same camera (globeCam.ts).
import type { GlobeCam } from "./globeCam.ts";
import type { Terrain } from "./terrain.ts";

export interface GlobeScene {
  cam: GlobeCam;
  /** drawing buffer size, and the globe radius at the point looked at in its pixels */
  w: number; h: number; rad: number;
  terrain?: Terrain;
  img?: ImageBitmap; clouds?: ImageBitmap;
  /** degrees the pictures and the height map are turned against the map's longitudes */
  yaw: number;
  /** contour interval, metres (0 = none) */
  step: number;
  /** unit vector to the star in the map's axes; none = no day and night */
  sun?: [number, number, number];
  /** colour of the air and its height in body radii */
  air: [number, number, number]; airH: number;
  /** plain globe colour (0..1) while there is neither picture nor relief */
  plain: [number, number, number];
}
export interface GlobeGl { draw(s: GlobeScene): void; dispose(): void }

const VERT = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 uSize; uniform float uRad, uD, uYaw, uStep, uAirH, uDay, uCloud;
uniform vec2 uTilt; uniform mat3 uM; uniform vec3 uSun, uAir, uPlain;
uniform vec2 uAlt; uniform vec3 uHas; /* relief, picture, sea */
uniform sampler2D tAlt, tShade, tLut, tImg, tCloud;
out vec4 o;
const float TAU = 6.28318530718, PI = 3.14159265359;
float hash(vec3 p){ p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
vec3 lut(float a){
  float i = (uHas.z > 0.5 && a <= 0.0) ? 256.0 + min(31.0, -a * 31.0 / max(1.0, -uAlt.x)) : clamp((a - uAlt.x) / (uAlt.y - uAlt.x), 0.0, 1.0) * 255.0;
  return texelFetch(tLut, ivec2(int(i), 0), 0).rgb;
}
void main(){
  vec2 s = (gl_FragCoord.xy - uSize * 0.5) / (uRad * uD);
  vec3 r = normalize(vec3(s.x, s.y * uTilt.y + uTilt.x, s.y * uTilt.x - uTilt.y));
  vec3 e = vec3(0.0, -uD * uTilt.x, 1.0 + uD * uTilt.y);
  float b = dot(e, r), q = uD * uD + 2.0 * uD * uTilt.y, disc = b * b - q;
  bool ground = disc >= 0.0 && b < 0.0;
  /* air: how low the ray passes, lit side only when day and night are on */
  float low = b < 0.0 ? sqrt(max(0.0, 1.0 + q - b * b)) - 1.0 : sqrt(1.0 + q) - 1.0;
  vec3 near = (e - (b < 0.0 ? b : 0.0) * r) * uM;
  float lit = uDay > 0.5 ? smoothstep(-0.25, 0.2, dot(normalize(near), uSun)) : 1.0;
  if (!ground) {
    vec3 dir = r * uM;
    vec3 cell = floor(dir * 180.0);
    float h = hash(cell + 0.5), star = 0.0;
    if (h > 0.9965) { vec3 c = (cell + 0.5) / 180.0; star = smoothstep(0.0016, 0.0, length(dir - normalize(c) * length(c))) * (0.35 + 0.65 * fract(h * 7919.0)); star *= step(abs(length(c) - 1.0), 0.004); }
    float glow = exp(-max(0.0, low) / uAirH) * 0.75 * (0.08 + 0.92 * lit);
    o = vec4(vec3(0.012, 0.016, 0.028) + star + uAir * glow, 1.0);
    return;
  }
  float t = q / (-b + sqrt(disc));
  vec3 p = (e + t * r) * uM;
  float facing = -dot(normalize(e + t * r), r);
  vec2 uv = vec2(fract((atan(p.y, p.x) - uYaw) / TAU), 0.5 - asin(clamp(p.z, -1.0, 1.0)) / PI);
  vec3 col = uPlain * (0.6 + 0.4 * facing);
  float alt = 0.0, hill = 0.0;
  if (uHas.x > 0.5) {
    alt = textureLod(tAlt, uv, 0.0).r;
    hill = textureLod(tShade, uv, 0.0).r * 255.0 / 181.0;
    col = lut(alt) * (uHas.z > 0.5 && alt <= 0.0 ? 0.9 : 0.42 + 0.6 * hill);
  }
  if (uHas.y > 0.5) {
    col = textureLod(tImg, uv, 0.0).rgb;
    if (uHas.x > 0.5) col *= 0.45 + 0.55 * hill;
  } else col *= 0.6 + 0.4 * facing;
  if (uStep > 0.0 && uHas.x > 0.5) {
    float a = alt / uStep, w = fwidth(a), f = abs(fract(a - 0.5) - 0.5);
    col *= 1.0 - 0.36 * (1.0 - smoothstep(0.5 * w, 1.3 * w, f)) * (1.0 - smoothstep(0.35, 0.7, w));
  }
  if (uCloud > 0.0) col = mix(col, vec3(0.93, 0.95, 0.98), smoothstep(0.2, 0.95, textureLod(tCloud, uv, 0.0).r) * uCloud);
  if (uDay > 0.5) {
    float h = dot(p, uSun), day = smoothstep(-0.12, 0.1, h);
    vec3 dusk = mix(vec3(1.0), vec3(1.12, 0.86, 0.66), smoothstep(0.22, 0.0, abs(h)) * day);
    col *= mix(vec3(0.13, 0.16, 0.24), dusk, day);
  }
  float rim = pow(1.0 - facing, 3.0);
  o = vec4(mix(col, uAir * (0.12 + 0.88 * lit), rim * 0.6), 1.0);
}`;

/** undefined where WebGL 2 is missing: the caller falls back to the 2D drawing */
export function globeGl(canvas: HTMLCanvasElement): GlobeGl | undefined {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return undefined;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) { console.error("globe shader", gl.getShaderInfoLog(sh)); return undefined; }
    gl.attachShader(prog, sh); gl.deleteShader(sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error("globe shader", gl.getProgramInfoLog(prog)); return undefined; }
  gl.useProgram(prog);
  gl.bindVertexArray(gl.createVertexArray());
  const loc = new Map<string, WebGLUniformLocation | null>();
  const u = (n: string) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(prog, n)); return loc.get(n)!; };
  // altitudes in metres: whole floats where they can be smoothed, else halves (2 m steps at 4 km)
  const full = !!gl.getExtension("OES_texture_float_linear");
  const NAMES = ["tAlt", "tShade", "tLut", "tImg", "tCloud"] as const;
  const tex = NAMES.map((n, i) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
    const f = n === "tLut" ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(u(n), i);
    return t;
  });
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const held: { terrain?: Terrain; img?: ImageBitmap; clouds?: ImageBitmap } = {};
  const picture = (unit: number, b: ImageBitmap) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b); };
  return {
    draw(s) {
      if (gl.isContextLost()) return;
      const t = s.terrain;
      if (t && held.terrain !== t) {
        gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, full ? gl.R32F : gl.R16F, t.w, t.h, 0, gl.RED, gl.FLOAT, t.alt);
        gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, t.w, t.h, 0, gl.RED, gl.UNSIGNED_BYTE, t.shade);
        gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, t.lut.length / 3, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, t.lut);
        held.terrain = t;
      }
      if (s.img && held.img !== s.img) { picture(3, s.img); held.img = s.img; }
      if (s.clouds && held.clouds !== s.clouds) { picture(4, s.clouds); held.clouds = s.clouds; }
      gl.viewport(0, 0, s.w, s.h);
      gl.uniform2f(u("uSize"), s.w, s.h);
      gl.uniform1f(u("uRad"), s.rad); gl.uniform1f(u("uD"), s.cam.d);
      gl.uniform2f(u("uTilt"), s.cam.st, s.cam.ct);
      // rows right, up, out as columns: v * uM turns a view vector into the body's axes
      const m = s.cam.m;
      gl.uniformMatrix3fv(u("uM"), false, [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
      gl.uniform1f(u("uYaw"), (s.yaw * Math.PI) / 180);
      gl.uniform1f(u("uStep"), s.step);
      gl.uniform3f(u("uHas"), t ? 1 : 0, s.img ? 1 : 0, t?.m.sea ? 1 : 0);
      gl.uniform2f(u("uAlt"), t?.lo ?? 0, t?.hi ?? 1);
      gl.uniform1f(u("uDay"), s.sun ? 1 : 0);
      gl.uniform3fv(u("uSun"), s.sun ?? [1, 0, 0]);
      gl.uniform3fv(u("uAir"), s.air); gl.uniform1f(u("uAirH"), Math.max(0.004, s.airH));
      gl.uniform3fv(u("uPlain"), s.plain);
      // clouds thin out on the way down, so the ground can be read
      gl.uniform1f(u("uCloud"), s.clouds ? 0.85 * Math.max(0.25, Math.min(1, (0.14 * s.cam.d) / 0.05)) : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() { for (const t of tex) gl.deleteTexture(t); gl.deleteProgram(prog); },
  };
}
