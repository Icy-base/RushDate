import type { OrbPlasmaPalette } from '../types/calendar';

const VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

/**
 * Real-time GPU Fluid Aurora Ribbon Orb
 *
 * Sculpted to evoke a silky, asymmetric liquid-aurora crescent curling around
 * a soft luminous inner pocket:
 *  - Domain-warped organic noise creates gentle, breathing curvature
 *  - Clean 3-hue sweeping arc gradient driven by the active theme palette
 *  - Asymmetric edge sharpness: delicate crisp silk curve on the leading edge,
 *    soft watercolor mist feathering on the trailing tail
 *  - Premultiplied alpha with strict circular safety falloff before canvas edge
 */
const FRAGMENT_SHADER_SOURCE = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_flash;
uniform float u_alpha;
uniform float u_isDark;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec3 u_ice;

mat2 rot2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

void main() {
  if (u_alpha <= 0.003) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float minDim = min(u_resolution.x, u_resolution.y);
  // Centered coordinates spanning [-1, 1] across the shorter axis
  vec2 p = (gl_FragCoord.xy - 0.5 * u_resolution.xy) / minDim * 2.0;
  float r = length(p);

  // Absolute outer safety falloff prevents any rectangular canvas clipping or grey box
  float outerKill = 1.0 - smoothstep(0.72, 0.95, r);
  if (outerKill <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float t = u_time;

  // Invisible spherical containment force field (smooth, calm, zero jagged flames)
  float breath = 1.0 + 0.022 * sin(t * 0.85) + u_flash * 0.055;
  float sphereR = 0.45 * breath;
  vec2 np = p / sphereR;
  float nr = length(np);

  // 3D hemisphere normal — energy rolls across this invisible sphere surface
  float z = sqrt(max(0.0, 1.0 - min(1.0, nr * nr)));
  vec3 pos = vec3(np, z);

  // Calm, continuous 3D rolling rotation (gentle tilted tumble)
  float yaw = t * 0.34;
  float pitch = 0.38 * sin(t * 0.24) + 0.22;
  pos.xz = rot2(yaw) * pos.xz;
  pos.yz = rot2(pitch) * pos.yz;

  // Ultra-smooth low-frequency internal silk flow (pure sine harmonics, ZERO fire/turbulence)
  vec3 flow = pos;
  flow.x += 0.20 * sin(pos.y * 2.2 + t * 0.55) + 0.10 * cos(pos.z * 2.4 - t * 0.42);
  flow.y += 0.20 * cos(pos.z * 2.1 - t * 0.48) + 0.10 * sin(pos.x * 2.3 + t * 0.38);
  flow.z += 0.18 * sin(pos.x * 2.0 - t * 0.52);
  flow = flow / max(length(flow), 0.0001);

  // Three broad liquid-aurora energy clouds rolling along tilted orbits inside the sphere
  vec3 c1Dir = normalize(vec3(
    sin(t * 0.32 + 0.2) * 0.65,
    0.76,
    cos(t * 0.32 + 0.2) * 0.55 + 0.25
  ));
  vec3 c2Dir = normalize(vec3(
    -0.68 + 0.22 * sin(t * 0.28),
    0.22 + 0.28 * cos(t * 0.35),
    0.66
  ));
  vec3 c3Dir = normalize(vec3(
    -0.42 + 0.25 * cos(t * 0.30),
    -0.78,
    0.58 + 0.18 * sin(t * 0.26)
  ));

  // Smooth translucent luminous pocket rolling gently inside the sphere
  vec3 pocketDir = normalize(vec3(
    0.56 + 0.16 * sin(t * 0.33),
    -0.36 + 0.16 * cos(t * 0.29),
    0.72
  ));

  // Infinitely smooth (C-infinity) strictly positive Gaussian lobes on the unit sphere.
  // Eliminates all hard smoothstep boundaries, pow(0) NaNs, and triangular holes/seams.
  float w1 = exp(-2.1 * (1.0 - dot(flow, c1Dir))) + 0.08;
  float w2 = exp(-2.1 * (1.0 - dot(flow, c2Dir))) + 0.08;
  float w3 = exp(-2.2 * (1.0 - dot(flow, c3Dir))) + 0.08;

  // Clean, continuous 3-hue blending guaranteed to cover the entire sphere seamlessly
  float wSum = w1 + w2 + w3;
  vec3 cloudCol = (u_c1 * w1 + u_c2 * w2 + u_c3 * w3) / wSum;

  // Smooth ribbon fullness driven by continuous Gaussian density (zero ridge creases)
  float lobeDensity = (w1 + w2 + w3) * 0.46;
  float ribbonSpine = smoothstep(0.24, 0.95, lobeDensity);

  // Soft translucent luminous pocket (bright, airy inner glow instead of a dark cutout)
  float pDot = 0.5 + 0.5 * dot(flow, pocketDir);
  float pocketMask = exp(-3.4 * (1.0 - dot(flow, pocketDir)));
  float hollowDensity = mix(1.0, 0.58, pocketMask * 0.85);

  // Soft ice-white luminous glow nestled inside the inner pocket
  float icePool = smoothstep(0.45, 0.98, pDot) * 0.72;
  cloudCol = mix(cloudCol, u_ice, icePool * mix(0.78, 0.48, u_isDark));

  // Subtle radial direction that smoothly fades out at center (zero discontinuity at nr = 0)
  vec2 nDir = np / max(nr, 0.0001);
  float dirFade = smoothstep(0.0, 0.28, nr);

  // Subtle top-right glass specular lift inside the invisible sphere
  float fresnel = pow(max(1.0 - z, 0.0001), 2.3);
  float rimLight = 0.5 + 0.5 * dot(nDir, normalize(vec2(0.55, 0.55))) * dirFade;
  float silkRim = fresnel * smoothstep(0.32, 0.92, rimLight);
  cloudCol = mix(cloudCol, u_ice, silkRim * mix(0.50, 0.40, u_isDark));

  // Smooth spherical containment boundary:
  // Slightly crisper silk edge on the illuminated upper-right, ultra-soft mist on the trailing side
  float edgeAlign = 0.5 + 0.5 * dot(nDir, normalize(vec2(0.65, 0.42))) * dirFade;
  float innerEdge = mix(0.68, 0.88, smoothstep(0.18, 0.84, edgeAlign));
  float outerEdge = mix(1.15, 1.03, smoothstep(0.18, 0.84, edgeAlign));
  float sphereAlpha = 1.0 - smoothstep(innerEdge, outerEdge, nr);

  // Cohesive glowing sphere interior (never drops below a lush translucent veil)
  float energyBody = sphereAlpha * mix(0.56, 0.96, ribbonSpine) * hollowDensity;
  float sphereVeil = sphereAlpha * (0.28 + 0.16 * pocketMask) * mix(0.68, 0.52, u_isDark);

  // Dark mode luminosity boost vs light mode airy pearl clarity
  if (u_isDark > 0.5) {
    cloudCol = pow(max(cloudCol, vec3(0.0001)), vec3(0.9)) * 1.15;
  } else {
    cloudCol = mix(cloudCol, u_ice, 0.14);
  }

  // Soft wide ambient aura strictly contained inside the canvas padding
  float auraFade = max(0.0, 1.0 - smoothstep(sphereR * 0.65, 0.88, r));
  float auraAlpha = pow(max(auraFade, 0.0001), 2.5) * (mix(0.16, 0.28, u_isDark) + u_flash * 0.18);
  vec3 auraCol = mix(u_c1, u_c3, clamp(0.5 - 0.5 * np.y + 0.15 * sin(t * 0.4), 0.0, 1.0));

  // Soft expanding pulse ring during the 2-second tap-to-edit flash window
  float pulseRing = 0.0;
  if (u_flash > 0.01) {
    float pr = sphereR * (1.12 + u_flash * 0.26);
    float distRing = (r - pr) / 0.07;
    pulseRing = exp(-distRing * distRing) * u_flash * 0.30;
    cloudCol = mix(cloudCol, u_ice, u_flash * 0.22 * smoothstep(sphereR * 1.1, 0.0, r));
  }

  float coreAlpha = clamp(energyBody + sphereVeil * (1.0 - energyBody), 0.0, 0.96);
  vec3 finalCol = mix(auraCol, cloudCol, clamp(coreAlpha * 1.15, 0.0, 1.0));
  float finalAlpha = clamp(coreAlpha + auraAlpha * (1.0 - coreAlpha) + pulseRing, 0.0, 1.0);

  // Enforce clean outer kill and cross-fade visibility
  finalAlpha *= outerKill * clamp(u_alpha, 0.0, 1.0);

  // Premultiplied alpha output — zero grey/dark fringing on any surface
  gl_FragColor = vec4(finalCol * finalAlpha, finalAlpha);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function rgbToVec3(rgb: [number, number, number]): [number, number, number] {
  return [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
}

function lerpVec3(
  cur: [number, number, number],
  target: [number, number, number],
  factor: number
): void {
  cur[0] += (target[0] - cur[0]) * factor;
  cur[1] += (target[1] - cur[1]) * factor;
  cur[2] += (target[2] - cur[2]) * factor;
}

export class WebGLFluidOrbRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffer: WebGLBuffer | null = null;
  private uniforms: {
    resolution: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    flash: WebGLUniformLocation | null;
    alpha: WebGLUniformLocation | null;
    isDark: WebGLUniformLocation | null;
    c1: WebGLUniformLocation | null;
    c2: WebGLUniformLocation | null;
    c3: WebGLUniformLocation | null;
    ice: WebGLUniformLocation | null;
  } | null = null;

  private lost = false;
  private reducedMotion = false;
  private curC1: [number, number, number] = [0.49, 0.83, 0.99];
  private curC2: [number, number, number] = [0.23, 0.51, 0.96];
  private curC3: [number, number, number] = [0.75, 0.52, 0.99];
  private curIce: [number, number, number] = [0.88, 0.99, 1.0];
  private curDark = 0;
  private colorsInitialized = false;
  private onContextLostCallback?: () => void;

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    this.onContextLostCallback?.();
  };

  private handleContextRestored = () => {
    this.lost = false;
    this.initPipeline();
  };

  constructor(
    canvas: HTMLCanvasElement,
    initialPalette?: OrbPlasmaPalette,
    onContextLost?: () => void
  ) {
    this.canvas = canvas;
    this.onContextLostCallback = onContextLost;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    if (initialPalette) {
      this.curC1 = rgbToVec3(initialPalette.rgb1);
      this.curC2 = rgbToVec3(initialPalette.rgb2);
      this.curC3 = rgbToVec3(initialPalette.rgb3);
      this.curIce = rgbToVec3(initialPalette.rgbIce);
      this.colorsInitialized = true;
    }

    const attrs: WebGLContextAttributes = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    };

    const gl =
      (canvas.getContext('webgl2', attrs) as WebGLRenderingContext | null) ||
      (canvas.getContext('webgl', attrs) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl', attrs) as WebGLRenderingContext | null);

    if (!gl) {
      this.gl = null;
      return;
    }

    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.initPipeline();
  }

  private initPipeline(): void {
    const gl = this.gl;
    if (!gl) return;

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vert || !frag) {
      if (vert) gl.deleteShader(vert);
      if (frag) gl.deleteShader(frag);
      this.program = null;
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      return;
    }

    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      this.program = null;
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    this.program = program;
    this.buffer = buffer;
    this.uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      time: gl.getUniformLocation(program, 'u_time'),
      flash: gl.getUniformLocation(program, 'u_flash'),
      alpha: gl.getUniformLocation(program, 'u_alpha'),
      isDark: gl.getUniformLocation(program, 'u_isDark'),
      c1: gl.getUniformLocation(program, 'u_c1'),
      c2: gl.getUniformLocation(program, 'u_c2'),
      c3: gl.getUniformLocation(program, 'u_c3'),
      ice: gl.getUniformLocation(program, 'u_ice'),
    };
  }

  public isReady(): boolean {
    return Boolean(this.gl && this.program && this.uniforms && !this.lost);
  }

  public clear(): void {
    const gl = this.gl;
    if (!gl || this.lost) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  public render(
    cssWidth: number,
    cssHeight: number,
    time: number,
    flashBoost: number,
    palette: OrbPlasmaPalette,
    isDark: boolean,
    alphaScale: number
  ): boolean {
    const gl = this.gl;
    const u = this.uniforms;
    if (!gl || !this.program || !u || this.lost) return false;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(1, Math.round(cssWidth * dpr));
    const targetH = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    gl.viewport(0, 0, targetW, targetH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (alphaScale <= 0.004) return true;

    const targetC1 = rgbToVec3(palette.rgb1);
    const targetC2 = rgbToVec3(palette.rgb2);
    const targetC3 = rgbToVec3(palette.rgb3);
    const targetIce = rgbToVec3(palette.rgbIce);
    const targetDark = isDark ? 1 : 0;

    if (!this.colorsInitialized) {
      this.curC1 = targetC1;
      this.curC2 = targetC2;
      this.curC3 = targetC3;
      this.curIce = targetIce;
      this.curDark = targetDark;
      this.colorsInitialized = true;
    } else {
      const k = 0.09;
      lerpVec3(this.curC1, targetC1, k);
      lerpVec3(this.curC2, targetC2, k);
      lerpVec3(this.curC3, targetC3, k);
      lerpVec3(this.curIce, targetIce, k);
      this.curDark += (targetDark - this.curDark) * 0.12;
    }

    const effectiveTime = this.reducedMotion ? time * 0.18 : time;
    const effectiveFlash = this.reducedMotion ? flashBoost * 0.4 : flashBoost;

    gl.useProgram(this.program);
    gl.uniform2f(u.resolution, targetW, targetH);
    gl.uniform1f(u.time, effectiveTime);
    gl.uniform1f(u.flash, effectiveFlash);
    gl.uniform1f(u.alpha, Math.max(0, Math.min(1, alphaScale)));
    gl.uniform1f(u.isDark, this.curDark);
    gl.uniform3f(u.c1, this.curC1[0], this.curC1[1], this.curC1[2]);
    gl.uniform3f(u.c2, this.curC2[0], this.curC2[1], this.curC2[2]);
    gl.uniform3f(u.c3, this.curC3[0], this.curC3[1], this.curC3[2]);
    gl.uniform3f(u.ice, this.curIce[0], this.curIce[1], this.curIce[2]);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return true;
  }

  public dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    const gl = this.gl;
    if (gl && !this.lost) {
      if (this.buffer) gl.deleteBuffer(this.buffer);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.buffer = null;
    this.program = null;
    this.uniforms = null;
    this.gl = null;
  }
}
