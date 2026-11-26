import type { GeoData } from './geometry';
import { hexLin, ident, invert, lookAt, mul, normalMat, ortho, project, trs, type M4, type V3 } from './math3d';
import { paintTexture } from './textures';

export type MatKind = 'std' | 'water' | 'glass' | 'unlit' | 'foliage';
const KIND_ID: Record<MatKind, number> = { std: 0, water: 1, glass: 2, unlit: 3, foliage: 4 };

export interface Material {
  map?: string | HTMLCanvasElement;
  color?: V3;
  spec?: number;
  shine?: number;
  emissive?: V3;
  opacity?: number;
  kind?: MatKind;
  castShadow?: boolean;
}

export interface Environment {
  sunDir: V3;
  sunColor: V3;
  skyColor: V3;
  groundColor: V3;
  horizon: V3;
  zenith: V3;
  fogColor: V3;
  fogDensity: number;
  exposure: number;
  cloud: number;
  shadowCenter: V3;
  shadowRadius: number;
}

export function makeEnv(o: { sunElev: number; sunAz: number; sun: string; sunPower: number; sky: string; ground: string; horizon: string; zenith: string; fog: number; exposure?: number; cloud?: number; center?: V3; radius?: number }): Environment {
  const e = o.sunElev, a = o.sunAz;
  const sc = hexLin(o.sun);
  return {
    sunDir: [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)],
    sunColor: [sc[0] * o.sunPower, sc[1] * o.sunPower, sc[2] * o.sunPower],
    skyColor: hexLin(o.sky), groundColor: hexLin(o.ground), horizon: hexLin(o.horizon), zenith: hexLin(o.zenith),
    fogColor: hexLin(o.horizon), fogDensity: o.fog, exposure: o.exposure ?? 1, cloud: o.cloud ?? 0.6,
    shadowCenter: o.center ?? [0, 0, 0], shadowRadius: o.radius ?? 300,
  };
}

export class GpuMesh {
  constructor(public vao: WebGLVertexArrayObject, public count: number, public material: Material, public buffers: WebGLBuffer[], public tex?: WebGLTexture) {}
}

export class Node {
  position: V3 = [0, 0, 0];
  rotation: V3 = [0, 0, 0];
  scale: V3 = [1, 1, 1];
  visible = true;
  children: Node[] = [];
  meshes: GpuMesh[] = [];
  world: M4 = ident();
  name = '';
  add(...n: Node[]) { this.children.push(...n); return this; }
  update(parent?: M4) {
    const local = trs(this.position, this.rotation, this.scale);
    this.world = parent ? mul(parent, local) : local;
    for (const c of this.children) c.update(this.world);
  }
}

export interface CameraMats { view: M4; proj: M4; viewProj: M4; position: V3 }

const VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec2 a_uv; layout(location=3) in vec3 a_col;
uniform mat4 u_model, u_viewProj, u_lightVP; uniform mat3 u_nrmMat;
out vec3 v_world; out vec3 v_nrm; out vec2 v_uv; out vec3 v_col; out vec4 v_light;
void main(){ vec4 w = u_model * vec4(a_pos,1.0); v_world = w.xyz; v_nrm = u_nrmMat * a_nrm; v_uv = a_uv; v_col = a_col; v_light = u_lightVP * w; gl_Position = u_viewProj * w; }`;

const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 v_world; in vec3 v_nrm; in vec2 v_uv; in vec3 v_col; in vec4 v_light;
uniform vec3 u_color, u_emissive, u_sunDir, u_sunColor, u_skyColor, u_groundColor, u_horizon, u_zenith, u_camPos, u_fogColor;
uniform float u_spec, u_shine, u_opacity, u_fogDensity, u_time, u_texel, u_exposure;
uniform int u_useMap, u_kind, u_useShadow;
uniform sampler2D u_map; uniform sampler2DShadow u_shadow;
out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
float shadowF(vec3 N){
  if(u_useShadow==0) return 1.0;
  vec3 p = v_light.xyz / v_light.w * 0.5 + 0.5;
  if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float bias = 0.0008 + 0.0025*(1.0-max(dot(N,u_sunDir),0.0));
  vec2 k[4] = vec2[](vec2(-0.94,-0.40), vec2(0.94,-0.77), vec2(-0.09,-0.93), vec2(0.34,0.29));
  float s = 0.0;
  for(int i=0;i<4;i++) s += texture(u_shadow, vec3(p.xy + k[i]*u_texel*1.6, p.z - bias));
  return s*0.25;
}
vec3 skyRefl(vec3 d){ float t = clamp(d.y,0.0,1.0); return mix(u_horizon,u_zenith,pow(t,0.6)); }
void main(){
  vec3 base = u_color * v_col;
  if(u_useMap==1){ base *= texture(u_map, v_uv).rgb; }
  vec3 V = normalize(u_camPos - v_world);
  vec3 N = normalize(v_nrm);
  if(dot(N,V) < 0.0 && u_kind != 1) N = -N;
  if(u_kind==1){
    vec2 q = v_world.xz*0.12; float t = u_time;
    N = normalize(vec3(sin(q.x*3.1+t)*0.06 + sin(q.y*5.3+t*1.3)*0.04, 1.0, cos(q.y*3.7-t*0.8)*0.06 + cos(q.x*4.3+t*1.1)*0.03));
  }
  vec3 col;
  if(u_kind==3){ col = base + u_emissive; }
  else {
    float ndl = dot(N,u_sunDir);
    if(u_kind==4) ndl = ndl*0.6+0.4;
    ndl = max(ndl,0.0);
    float sh = shadowF(N);
    vec3 hemi = mix(u_groundColor,u_skyColor,N.y*0.5+0.5);
    // Cheap ambient occlusion: walls darken toward their base, the ground stays bright.
    float wall = 1.0 - smoothstep(0.55, 0.85, abs(N.y));
    float ao = mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 4.5, v_world.y)), wall);
    hemi *= ao;
    vec3 H = normalize(u_sunDir+V);
    float spec = pow(max(dot(N,H),0.0),u_shine)*u_spec;
    col = base*(hemi + u_sunColor*ndl*sh*mix(1.0, ao, 0.5)) + u_sunColor*spec*sh + u_emissive;
    if(u_kind==1 || u_kind==2){
      float fres = pow(1.0-max(dot(N,V),0.0),5.0);
      fres = u_kind==1 ? 0.06 + 0.9*fres : 0.12 + 0.7*fres;
      col = mix(col, skyRefl(reflect(-V,N)) + u_sunColor*spec*sh, fres);
    }
  }
  float d = length(u_camPos - v_world);
  float f = 1.0 - exp(-pow(d*u_fogDensity,2.0));
  col = mix(col, u_fogColor, clamp(f,0.0,1.0));
  col = aces(col*u_exposure);
  o = vec4(pow(col, vec3(1.0/2.2)), u_opacity);
}`;

const DEPTH_VS = `#version 300 es
layout(location=0) in vec3 a_pos; uniform mat4 u_model, u_lightVP;
void main(){ gl_Position = u_lightVP * u_model * vec4(a_pos,1.0); }`;
const DEPTH_FS = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.0); }`;

const SKY_VS = `#version 300 es
const vec2 P[3] = vec2[](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
out vec2 v_ndc; void main(){ v_ndc = P[gl_VertexID]; gl_Position = vec4(P[gl_VertexID], 0.9999, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float;
in vec2 v_ndc; uniform mat4 u_invVP; uniform vec3 u_camPos, u_horizon, u_zenith, u_sunDir, u_sunColor, u_groundColor; uniform float u_time, u_exposure, u_cloud;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
void main(){
  vec4 p = u_invVP * vec4(v_ndc, 1.0, 1.0);
  vec3 dir = normalize(p.xyz/p.w - u_camPos);
  float y = dir.y;
  vec3 sky = mix(u_horizon, u_zenith, pow(clamp(y,0.0,1.0), 0.45));
  if(y < 0.0) sky = mix(u_horizon, u_groundColor*1.4, clamp(-y*6.0,0.0,1.0));
  float sd = max(dot(dir,u_sunDir),0.0);
  sky += u_sunColor*(pow(sd,900.0)*3.0 + pow(sd,10.0)*0.10);
  if(y > 0.01 && u_cloud > 0.0){
    vec2 uv = dir.xz/(y+0.12)*0.9 + vec2(u_time*0.004, 0.0);
    float c = smoothstep(0.5, 0.85, fbm(uv)) * smoothstep(0.01, 0.2, y);
    sky = mix(sky, vec3(1.0)*(0.85+0.4*sd), c*0.75*u_cloud);
  }
  o = vec4(pow(aces(sky*u_exposure), vec3(1.0/2.2)), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Link: ${gl.getProgramInfoLog(p)}`);
  return p;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;
function uniforms(gl: WebGL2RenderingContext, p: WebGLProgram, names: string[]): Uniforms {
  const u: Uniforms = {};
  for (const n of names) u[n] = gl.getUniformLocation(p, n);
  return u;
}

export interface RendererOptions { shadows: boolean; maxPixelRatio: number; shadowSize?: number; texSize?: number }

let gl2Cached: boolean | null = null;
/** Probes once and releases the probe context (browsers cap live WebGL contexts). */
export function webgl2Available(): boolean {
  if (gl2Cached !== null) return gl2Cached;
  try {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2');
    gl2Cached = !!g;
    g?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    gl2Cached = false;
  }
  return gl2Cached;
}

export class Renderer {
  gl: WebGL2RenderingContext;
  private main: WebGLProgram;
  private depth: WebGLProgram;
  private skyP: WebGLProgram;
  private um: Uniforms;
  private ud: Uniforms;
  private us: Uniforms;
  private shadowFbo: WebGLFramebuffer | null = null;
  private shadowTex: WebGLTexture | null = null;
  private shadowSize: number;
  private textures = new Map<string | HTMLCanvasElement, WebGLTexture>();
  private white: WebGLTexture;
  private emptyVao: WebGLVertexArrayObject;
  private aniso: EXT_texture_filter_anisotropic | null;
  lastViewProj: M4 = ident();
  width = 1;
  height = 1;
  lost = false;

  constructor(public canvas: HTMLCanvasElement, public opts: RendererOptions) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    this.main = compile(gl, VS, FS);
    this.depth = compile(gl, DEPTH_VS, DEPTH_FS);
    this.skyP = compile(gl, SKY_VS, SKY_FS);
    this.um = uniforms(gl, this.main, ['u_model', 'u_viewProj', 'u_lightVP', 'u_nrmMat', 'u_color', 'u_emissive', 'u_sunDir', 'u_sunColor', 'u_skyColor', 'u_groundColor', 'u_horizon', 'u_zenith', 'u_camPos', 'u_fogColor', 'u_spec', 'u_shine', 'u_opacity', 'u_fogDensity', 'u_time', 'u_texel', 'u_exposure', 'u_useMap', 'u_kind', 'u_useShadow', 'u_map', 'u_shadow']);
    this.ud = uniforms(gl, this.depth, ['u_model', 'u_lightVP']);
    this.us = uniforms(gl, this.skyP, ['u_invVP', 'u_camPos', 'u_horizon', 'u_zenith', 'u_sunDir', 'u_sunColor', 'u_groundColor', 'u_time', 'u_exposure', 'u_cloud']);
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.white = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.white);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.emptyVao = gl.createVertexArray()!;
    this.shadowSize = opts.shadowSize ?? 2048;
    if (opts.shadows) this.initShadows();
  }

  private initShadows() {
    const gl = this.gl;
    this.shadowTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.shadowFbo = null; this.opts.shadows = false; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  texture(src: string | HTMLCanvasElement): WebGLTexture {
    const hit = this.textures.get(src);
    if (hit) return hit;
    const gl = this.gl;
    const canvas = typeof src === 'string' ? paintTexture(src, this.opts.texSize ?? 256) : src;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.textures.set(src, t);
    return t;
  }

  /** Replace a canvas texture's pixels (e.g. a billboard whose text changed). */
  updateTexture(canvas: HTMLCanvasElement) {
    const t = this.textures.get(canvas);
    if (!t) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  createMesh(g: GeoData, material: Material): GpuMesh {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const bufs: WebGLBuffer[] = [];
    const attr = (loc: number, data: Float32Array, size: number) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      bufs.push(b);
    };
    attr(0, g.pos, 3);
    attr(1, g.nrm, 3);
    attr(2, g.uv, 2);
    attr(3, g.col, 3);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
    bufs.push(ib);
    gl.bindVertexArray(null);
    const tex = material.map ? this.texture(material.map) : undefined;
    return new GpuMesh(vao, g.idx.length, material, bufs, tex);
  }

  deleteMesh(m: GpuMesh) {
    const gl = this.gl;
    gl.deleteVertexArray(m.vao);
    for (const b of m.buffers) gl.deleteBuffer(b);
  }

  resize(): boolean {
    const dpr = Math.min(window.devicePixelRatio || 1, this.opts.maxPixelRatio);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (w !== this.canvas.width || h !== this.canvas.height) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w;
    this.height = h;
    return true;
  }

  private collect(node: Node, out: { m: GpuMesh; world: M4 }[], parentVisible = true) {
    const vis = parentVisible && node.visible;
    if (!vis) return;
    for (const m of node.meshes) out.push({ m, world: node.world });
    for (const c of node.children) this.collect(c, out, vis);
  }

  render(statics: GpuMesh[], root: Node | null, env: Environment, cam: CameraMats, time: number) {
    if (this.lost) return;
    const gl = this.gl;
    root?.update();
    const items: { m: GpuMesh; world: M4 }[] = statics.map((m) => ({ m, world: IDENT }));
    if (root) this.collect(root, items);

    // ---- shadow pass
    const R = env.shadowRadius;
    const c = env.shadowCenter;
    const lightPos: V3 = [c[0] + env.sunDir[0] * R * 2, c[1] + env.sunDir[1] * R * 2, c[2] + env.sunDir[2] * R * 2];
    const lightVP = mul(ortho(-R, R, -R, R, 1, R * 4), lookAt(lightPos, c, Math.abs(env.sunDir[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]));
    const useShadow = this.opts.shadows && !!this.shadowFbo && env.sunDir[1] > 0.05;
    if (useShadow) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      gl.useProgram(this.depth);
      gl.uniformMatrix4fv(this.ud.u_lightVP, false, lightVP);
      for (const it of items) {
        const mat = it.m.material;
        if (mat.castShadow === false || mat.kind === 'water' || mat.kind === 'unlit' || (mat.opacity ?? 1) < 0.6) continue;
        gl.uniformMatrix4fv(this.ud.u_model, false, it.world);
        gl.bindVertexArray(it.m.vao);
        gl.drawElements(gl.TRIANGLES, it.m.count, gl.UNSIGNED_INT, 0);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // ---- sky
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.skyP);
    gl.uniformMatrix4fv(this.us.u_invVP, false, invert(cam.viewProj));
    gl.uniform3fv(this.us.u_camPos, cam.position);
    gl.uniform3fv(this.us.u_horizon, env.horizon);
    gl.uniform3fv(this.us.u_zenith, env.zenith);
    gl.uniform3fv(this.us.u_sunDir, env.sunDir);
    gl.uniform3fv(this.us.u_sunColor, env.sunColor);
    gl.uniform3fv(this.us.u_groundColor, env.groundColor);
    gl.uniform1f(this.us.u_time, time);
    gl.uniform1f(this.us.u_exposure, env.exposure);
    gl.uniform1f(this.us.u_cloud, env.cloud);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- scene
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.useProgram(this.main);
    const u = this.um;
    gl.uniformMatrix4fv(u.u_viewProj, false, cam.viewProj);
    gl.uniformMatrix4fv(u.u_lightVP, false, lightVP);
    gl.uniform3fv(u.u_sunDir, env.sunDir);
    gl.uniform3fv(u.u_sunColor, env.sunColor);
    gl.uniform3fv(u.u_skyColor, env.skyColor);
    gl.uniform3fv(u.u_groundColor, env.groundColor);
    gl.uniform3fv(u.u_horizon, env.horizon);
    gl.uniform3fv(u.u_zenith, env.zenith);
    gl.uniform3fv(u.u_camPos, cam.position);
    gl.uniform3fv(u.u_fogColor, env.fogColor);
    gl.uniform1f(u.u_fogDensity, env.fogDensity);
    gl.uniform1f(u.u_time, time);
    gl.uniform1f(u.u_exposure, env.exposure);
    gl.uniform1f(u.u_texel, 1 / this.shadowSize);
    gl.uniform1i(u.u_useShadow, useShadow ? 1 : 0);
    gl.uniform1i(u.u_map, 0);
    gl.uniform1i(u.u_shadow, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, useShadow ? this.shadowTex : null);

    const opaque = items.filter((i) => (i.m.material.opacity ?? 1) >= 1);
    const trans = items.filter((i) => (i.m.material.opacity ?? 1) < 1);
    const draw = (it: { m: GpuMesh; world: M4 }) => {
      const mat = it.m.material;
      gl.uniformMatrix4fv(u.u_model, false, it.world);
      gl.uniformMatrix3fv(u.u_nrmMat, false, it.world === IDENT ? IDENT_N : normalMat(it.world));
      gl.uniform3fv(u.u_color, mat.color ?? ONE);
      gl.uniform3fv(u.u_emissive, mat.emissive ?? ZERO);
      gl.uniform1f(u.u_spec, mat.spec ?? 0.15);
      gl.uniform1f(u.u_shine, mat.shine ?? 24);
      gl.uniform1f(u.u_opacity, mat.opacity ?? 1);
      gl.uniform1i(u.u_kind, KIND_ID[mat.kind ?? 'std']);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, it.m.tex ?? this.white);
      gl.uniform1i(u.u_useMap, it.m.tex ? 1 : 0);
      gl.bindVertexArray(it.m.vao);
      gl.drawElements(gl.TRIANGLES, it.m.count, gl.UNSIGNED_INT, 0);
    };
    for (const it of opaque) draw(it);
    if (trans.length) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for (const it of trans) draw(it);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    this.lastViewProj = cam.viewProj;
  }

  /** World → CSS pixel coordinates of the canvas. */
  toScreen(p: V3): { x: number; y: number; visible: boolean; depth: number } {
    const [x, y, z, w] = project(this.lastViewProj, p);
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    return { x: (x * 0.5 + 0.5) * cw, y: (1 - (y * 0.5 + 0.5)) * ch, visible: w > 0 && z < 1 && x > -1.2 && x < 1.2 && y > -1.2 && y < 1.2, depth: w };
  }

  dispose() {
    const gl = this.gl;
    for (const t of this.textures.values()) gl.deleteTexture(t);
    this.textures.clear();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

const IDENT = ident();
const IDENT_N = normalMat(IDENT);
const ONE: V3 = [1, 1, 1];
const ZERO: V3 = [0, 0, 0];
