"use client";

import { useEffect, useRef } from "react";

/*
 * Jelly Glass: a curved wall of wet high-gloss glass tiles (#000000 unselected, #ffffff selected).
 * Drag, swipe or scroll and the wall slides with momentum while every tile bows and wobbles like jelly,
 * settling on a soft spring; the tile under the pointer swells a little.
 */

export type JellyItem = {
  id?: string;
  colors?: [string, string, string];
  shaderColors?: string[];
  alt: string;
  label?: string;
};

type Props = {
  items: JellyItem[];
  rows?: number;
  wobble?: number;
  curve?: number;
  selectedId?: string | null;
  onSelect?: (item: JellyItem, index: number) => void;
  className?: string;
};

const COLS = 11;
const ATLAS_COLS = 8;
const CELL_W = 384;
const CELL_H = 288;

const VS = `#version 300 es
in vec2 aUv;
uniform vec2 uDisp[${COLS * 4}];
uniform float uLift[${COLS * 4}];
uniform float uScroll, uTileW, uTileH, uGapX, uGapY, uRadius, uDist, uGrow;
uniform int uRows, uBase, uN, uSelected, uOnlySel;
uniform mat4 uProj;
out vec2 vUv;
out vec2 vCell;
out float vLift;
out float vSel;
void main() {
  int i = gl_InstanceID;
  int c = i / uRows, r = i % uRows;
  float col = float(uBase + c - ${Math.floor(COLS / 2)});
  int n = (int(col) * uRows + r) % uN;
  if (n < 0) n += uN;
  float sel = (uSelected >= 0 && n == uSelected) ? 1.0 : 0.0;
  if ((uOnlySel == 1 && sel < 0.5) || (uOnlySel == 0 && sel > 0.5)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float x0 = (col - uScroll) * uGapX;
  float y0 = (float(uRows - 1) * 0.5 - float(r)) * uGapY;
  vec2 d = uDisp[i];
  float lift = uLift[i];
  vec2 q = (aUv * 2.0 - 1.0) * uGrow;
  vec2 local = vec2(q.x * uTileW, -q.y * uTileH) * 0.5 * (1.0 + lift * 0.06 + sel * 0.04);
  local.x += d.x * (1.0 - q.y * q.y);
  local.y += d.y * (1.0 - q.x * q.x);
  float x = x0 + local.x;
  float th = x / uRadius;
  vec3 p = vec3(
    uRadius * sin(th),
    y0 + local.y,
    uRadius * cos(th) - uRadius - uDist + lift * 0.08 + sel * 0.2
  );
  vCell = vec2(float(n % ${ATLAS_COLS}), float(n / ${ATLAS_COLS}));
  vUv = 0.5 + (aUv - 0.5) * uGrow;
  vLift = lift;
  vSel = sel;
  gl_Position = uProj * vec4(p, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
in vec2 vCell;
in float vLift;
in float vSel;
uniform sampler2D uLab;
uniform vec2 uLabAtlas;
uniform float uAspect;
uniform int uPass;
out vec4 outColor;
const float RAD = 0.14;
const float RIM = 0.15;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 half_ = vec2(uAspect, 1.0) * 0.5;
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);

  if (uPass == 0) {
    // Tight rounded drop shadow fading cleanly to 0 well inside the uGrow=1.48 quad boundary.
    float edgeMask = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0 / 1.48;
    float quadFade = 1.0 - smoothstep(0.68, 0.96, edgeMask);
    vec2 shadowOffset = mix(vec2(0.0, 0.032), vec2(0.0, 0.042), vSel);
    float ds = box(p - shadowOffset, half_ * mix(0.95, 0.98, vSel), RAD);
    float falloff = exp(-max(0.0, ds + 0.025) * mix(16.0, 12.0, vSel));
    float a = falloff * mix(0.24 + vLift * 0.06, 0.34, vSel) * quadFade;
    if (a < 0.002) discard;
    outColor = vec4(0.0, 0.0, 0.0, a);
    return;
  }

  float d = box(p, half_, RAD);
  if (d > 0.002) discard;

  float e = 0.0015;
  vec2 g = normalize(
    vec2(
      box(p + vec2(e, 0.0), half_, RAD) - box(p - vec2(e, 0.0), half_, RAD),
      box(p + vec2(0.0, e), half_, RAD) - box(p - vec2(0.0, e), half_, RAD)
    ) + 1e-6
  );

  float t = 1.0 - clamp(-d / RIM, 0.0, 1.0);
  float rise = sqrt(max(0.0, 1.0 - t * t));
  float slope = min(t / max(0.08, rise), 5.0);
  vec3 n = normalize(vec3(g * slope * 0.85, 1.0));

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(-0.55, -0.72, 0.52));
  vec3 L2 = normalize(vec3(0.58, 0.62, 0.48));
  float h1 = max(dot(n, normalize(L1 + V)), 0.0);
  float h2 = max(dot(n, normalize(L2 + V)), 0.0);

  vec2 luv = clamp(vUv, 0.004, 0.996);
  vec4 lab = texture(uLab, (vCell + luv) / uLabAtlas);
  vec2 luvOff = clamp(vUv - vec2(0.0, 0.011), 0.004, 0.996);
  float labShadow = texture(uLab, (vCell + luvOff) / uLabAtlas).a;

  if (vSel > 0.5) {
    // Clicked card: pure #ffffff high-gloss wet glass with sculpted bevel and #000000 drop-shadow lettering.
    vec3 col = vec3(1.0);
    float bevelShade = smoothstep(0.52, 1.0, t);
    col -= bevelShade * 0.045 * max(0.0, g.y);
    col -= bevelShade * 0.028 * abs(g.x);
    float rimSpec = pow(h1, 24.0) * 0.14 + pow(h2, 20.0) * 0.08;
    float edgeLip = smoothstep(0.018, 0.0, abs(d + 0.007)) * 0.055 * max(0.0, g.y);
    col = clamp(col + rimSpec * 0.04 - edgeLip, 0.91, 1.0);

    // Subtle soft drop shadow beneath black lettering on the glossy white face.
    col = mix(col, vec3(0.76), labShadow * 0.48);
    // Pure #000000 lettering.
    col = mix(col, vec3(0.0), lab.a);
    float edge = smoothstep(0.002, -0.003, d);
    outColor = vec4(clamp(col, 0.0, 1.0), edge);
    return;
  }

  // Unselected cards: literal pure #000000 wet glass face with razor-sharp white edge gleams only.
  vec3 col = vec3(0.0);
  float edgeMask = smoothstep(0.55, 0.98, t);
  float spec = (pow(h1, 36.0) * 0.85 + pow(h2, 42.0) * 0.42) * edgeMask;
  float k1 = exp(-pow((t - 0.82) / 0.042, 2.0)) * pow(max(0.0, dot(g, normalize(vec2(-0.45, -0.9)))), 2.4) * 0.82;
  float k2 = exp(-pow((t - 0.86) / 0.036, 2.0)) * pow(max(0.0, dot(g, normalize(vec2(0.88, 0.4)))), 3.0) * 0.56;
  float lit = 0.25 + 0.75 * max(0.0, dot(g, normalize(vec2(-0.55, -0.85))));
  float hairline = smoothstep(0.0065, 0.0, abs(d + 0.0035)) * 0.65 * lit;
  col += vec3(spec + k1 + k2 + hairline);
  col += vec3(vLift * 0.02) * edgeMask;

  // Baked engraved pure white lettering.
  col = mix(col, vec3(1.0), lab.a);
  float edge = smoothstep(0.002, -0.003, d);
  outColor = vec4(clamp(col, 0.0, 1.0), edge);
}`;

function perspective(fov: number, aspect: number, near: number, far: number) {
  const f = 1 / Math.tan(fov / 2),
    nf = 1 / (near - far);
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * nf,
    -1,
    0,
    0,
    2 * far * near * nf,
    0,
  ]);
}

function wrapWords(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  family: string,
  maxWidth: number,
  maxHeight: number,
  startSize: number,
  minSize: number,
) {
  for (let size = startSize; size >= minSize; size -= 2) {
    ctx.font = `600 ${size}px ${family}`;
    const lines = wrapWords(ctx, text, maxWidth);
    const lineHeight = Math.round(size * 1.14);
    const widest = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
    if (lines.length * lineHeight <= maxHeight && widest <= maxWidth) {
      return { size, lineHeight, lines };
    }
  }
  ctx.font = `600 ${minSize}px ${family}`;
  return {
    size: minSize,
    lineHeight: Math.round(minSize * 1.14),
    lines: wrapWords(ctx, text, maxWidth),
  };
}

export function JellyGlass({
  items,
  rows = 3,
  wobble = 1,
  curve = 1,
  selectedId = null,
  onSelect,
  className = "",
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const settings = useRef({ wobble, curve, selectedId, onSelect });
  const wakeRef = useRef<() => void>(() => {});
  useEffect(() => {
    settings.current = { wobble, curve, selectedId, onSelect };
    wakeRef.current();
  }, [wobble, curve, selectedId, onSelect]);

  useEffect(() => {
    const el = box.current!;
    const cv = canvas.current!;
    const gl = cv.getContext("webgl2", { antialias: true, premultipliedAlpha: false });
    if (!gl) return;
    if (!items.length) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    const R = Math.max(1, Math.min(4, Math.round(rows)));
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shader = (type: number, code: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(`JellyGlass shader compile failed: ${log}`);
      }
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`JellyGlass program link failed: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.useProgram(prog);
    const u = (name: string) => gl.getUniformLocation(prog, name);

    const S = 12;
    const verts: number[] = [];
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u0 = x / S,
          v0 = y / S,
          u1 = (x + 1) / S,
          v1 = (y + 1) / S;
        verts.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      }
    }
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const aUv = gl.getAttribLocation(prog, "aUv");
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const atlasRows = Math.max(1, Math.ceil(items.length / ATLAS_COLS));
    const labels = document.createElement("canvas");
    labels.width = CELL_W * ATLAS_COLS;
    labels.height = CELL_H * atlasRows;
    const lg = labels.getContext("2d")!;
    const labTex = gl.createTexture()!;
    let labelScale = 1;
    let alive = true;

    const drawLabels = () => {
      lg.clearRect(0, 0, labels.width, labels.height);
      const activeFamily = getComputedStyle(el).fontFamily || '"Plus Jakarta Sans", sans-serif';
      const padX = 30;
      const padY = 28;
      const maxWidth = CELL_W - padX * 2;
      const maxHeight = CELL_H - padY * 2;
      const startSize = Math.round(Math.min(40, 32 * labelScale));
      const minSize = 18;

      items.forEach((it, n) => {
        if (!it.label) return;
        const x0 = (n % ATLAS_COLS) * CELL_W,
          y0 = Math.floor(n / ATLAS_COLS) * CELL_H;
        lg.save();
        lg.beginPath();
        lg.rect(x0 + 8, y0 + 8, CELL_W - 16, CELL_H - 16);
        lg.clip();
        lg.fillStyle = "#ffffff";
        lg.textAlign = "center";
        lg.textBaseline = "alphabetic";
        if ("letterSpacing" in lg) {
          (lg as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "-0.02em";
        }
        const { size, lineHeight, lines } = fitLines(
          lg,
          it.label,
          activeFamily,
          maxWidth,
          maxHeight,
          startSize,
          minSize,
        );
        const totalH = lines.length * lineHeight;
        const startY = y0 + (CELL_H - totalH) * 0.5 + size * 0.82;
        lines.forEach((line, idx) => {
          lg.fillText(line, x0 + CELL_W * 0.5, startY + idx * lineHeight);
        });
        lg.restore();
      });

      gl.bindTexture(gl.TEXTURE_2D, labTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labels);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    drawLabels();
    if (document.fonts) {
      void document.fonts.load('600 32px "Plus Jakarta Sans"').catch(() => {});
      document.fonts.ready.then(() => {
        if (!alive) return;
        drawLabels();
        wake();
      });
    }

    let w = 0,
      h = 0,
      dpr = 1;
    let tileW = 1,
      tileH = 0.75,
      gapX = 1.1,
      gapY = 0.85,
      dist = 10;
    let scroll = 0,
      vel = 0;
    const N = COLS * R;
    const disp = new Float32Array(N * 2),
      dvel = new Float32Array(N * 2),
      lift = new Float32Array(N),
      stiff = Float32Array.from({ length: N }, () => 70 + Math.random() * 60);
    let hoverTile = -1;
    let visible = false,
      running = false,
      raf = 0,
      last = 0;
    const FOV = 0.62;

    const layout = () => {
      const r = el.getBoundingClientRect();
      w = r.width;
      h = r.height;
      if (!w || !h) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
      const aspect = w / h;
      tileH = 1;
      tileW = 4 / 3;
      gapX = tileW * 1.12;
      gapY = tileH * 1.14;
      const t = 2 * Math.tan(FOV / 2);
      const byRows = (gapY * R) / 0.8 / t;
      const byCols = (gapX * (aspect < 0.8 ? 1.65 : 3.75)) / (t * aspect);
      dist = Math.max(byRows, byCols);
      const tilePx = (tileW / (t * dist * aspect)) * w;
      const next = Math.min(1.4, Math.max(1, 300 / tilePx));
      if (Math.abs(next - labelScale) > 0.05) {
        labelScale = next;
        drawLabels();
      }
      draw();
    };

    const draw = () => {
      if (!w) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniformMatrix4fv(u("uProj"), false, perspective(FOV, w / h, 0.1, 60));
      gl.uniform2fv(u("uDisp"), disp);
      gl.uniform1fv(u("uLift"), lift);
      gl.uniform1f(u("uScroll"), scroll);
      gl.uniform1f(u("uTileW"), tileW);
      gl.uniform1f(u("uTileH"), tileH);
      gl.uniform1f(u("uGapX"), gapX);
      gl.uniform1f(u("uGapY"), gapY);
      gl.uniform1f(u("uRadius"), 9 / Math.max(0.05, settings.current.curve));
      gl.uniform1f(u("uDist"), dist);
      gl.uniform1i(u("uRows"), R);
      gl.uniform1i(u("uBase"), Math.floor(scroll));
      gl.uniform1i(u("uN"), items.length);
      const selId = settings.current.selectedId;
      const selectedIndex = selId ? items.findIndex((it) => it.id === selId) : -1;
      gl.uniform1i(u("uSelected"), selectedIndex);
      gl.uniform2f(u("uLabAtlas"), ATLAS_COLS, atlasRows);
      gl.uniform1f(u("uAspect"), tileW / tileH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, labTex);
      gl.uniform1i(u("uLab"), 0);
      gl.bindVertexArray(vao);

      // Unselected tiles (shadow then pure #000000 wet glass face).
      gl.uniform1i(u("uOnlySel"), 0);
      gl.uniform1i(u("uPass"), 0);
      gl.uniform1f(u("uGrow"), 1.48);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, S * S * 6, N);
      gl.uniform1i(u("uPass"), 1);
      gl.uniform1f(u("uGrow"), 1.0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, S * S * 6, N);

      // Selected tile drawn on top (shadow then pure #ffffff high-gloss face).
      if (selectedIndex >= 0) {
        gl.uniform1i(u("uOnlySel"), 1);
        gl.uniform1i(u("uPass"), 0);
        gl.uniform1f(u("uGrow"), 1.48);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, S * S * 6, N);
        gl.uniform1i(u("uPass"), 1);
        gl.uniform1f(u("uGrow"), 1.0);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, S * S * 6, N);
      }
    };

    const hitAt = (px: number, py: number) => {
      const t = 2 * Math.tan(FOV / 2) * dist;
      const wx = (px / w - 0.5) * t * (w / h),
        wy = (0.5 - py / h) * t;
      const col = Math.round(wx / gapX + scroll);
      const r = Math.round((R - 1) / 2 - wy / gapY);
      if (r < 0 || r >= R) return null;
      if (
        Math.abs(wx / gapX + scroll - col) * gapX > tileW / 2 ||
        Math.abs(((R - 1) / 2 - r) * gapY - wy) > tileH / 2
      )
        return null;
      const c = col - Math.floor(scroll) + Math.floor(COLS / 2);
      if (c < 0 || c >= COLS) return null;
      let itemIndex = (col * R + r) % items.length;
      if (itemIndex < 0) itemIndex += items.length;
      return { instance: c * R + r, itemIndex };
    };

    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      let base = Math.floor(scroll);
      if (!drag) {
        vel *= Math.exp(-dt * 3.2);
        if (Math.abs(vel) < 0.6) vel += (Math.round(scroll) - scroll) * 30 * dt;
        scroll += vel * dt;
      }
      const nb = Math.floor(scroll);
      if (nb !== base) {
        const shift = (nb - base) * R;
        const move = (a: Float32Array, k: number) => {
          const copy = a.slice();
          for (let i = 0; i < N; i++) {
            const from = i + shift;
            for (let j = 0; j < k; j++)
              a[i * k + j] = from >= 0 && from < N ? copy[from * k + j] : 0;
          }
        };
        move(disp, 2);
        move(dvel, 2);
        move(lift, 1);
        base = nb;
      }
      let moving =
        drag != null || Math.abs(vel) > 0.01 || Math.abs(Math.round(scroll) - scroll) > 0.002;
      const wob = settings.current.wobble;
      const maxBend = Math.max(0.001, 0.13 * wob);
      for (let i = 0; i < N; i++) {
        const tx = maxBend * Math.tanh((-vel * 0.028 * wob) / maxBend);
        const k = stiff[i];
        dvel[i * 2] += ((tx - disp[i * 2]) * k - dvel[i * 2] * 5.5) * dt;
        disp[i * 2] += dvel[i * 2] * dt;
        dvel[i * 2 + 1] += ((0 - disp[i * 2 + 1]) * k - dvel[i * 2 + 1] * 5.5) * dt;
        disp[i * 2 + 1] += dvel[i * 2 + 1] * dt;
        const lt = i === hoverTile ? 1 : 0;
        lift[i] += (lt - lift[i]) * (1 - Math.exp(-dt * 8));
        if (
          Math.abs(dvel[i * 2]) + Math.abs(disp[i * 2] - tx) + Math.abs(dvel[i * 2 + 1]) > 0.002 ||
          Math.abs(lt - lift[i]) > 0.003
        )
          moving = true;
      }
      draw();
      if (visible && moving) raf = requestAnimationFrame(frame);
      else running = false;
    };

    const wake = () => {
      if (running || !visible) return;
      if (reduced) {
        scroll = Math.round(scroll);
        draw();
        return;
      }
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    wakeRef.current = () => {
      draw();
      wake();
    };

    let drag: { x: number; startX: number; startY: number; t: number; moved: boolean } | null = null;
    const perPx = () => 1 / ((gapX / (2 * Math.tan(FOV / 2) * dist * (w / h))) * w);
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, startX: e.clientX, startY: e.clientY, t: performance.now(), moved: false };
      vel = 0;
      el.setPointerCapture(e.pointerId);
      wake();
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      hoverTile =
        e.pointerType === "mouse" ? (hitAt(e.clientX - r.left, e.clientY - r.top)?.instance ?? -1) : -1;
      if (drag) {
        if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
          drag.moved = true;
        }
        const now = performance.now();
        const d = (e.clientX - drag.x) * perPx();
        const dt = Math.max(0.008, (now - drag.t) / 1000);
        scroll -= d;
        vel = vel * 0.5 + (-d / dt) * 0.5;
        drag = { ...drag, x: e.clientX, t: now };
      }
      wake();
    };
    const onUp = (e: PointerEvent) => {
      const wasClick = drag && !drag.moved;
      drag = null;
      if (wasClick) {
        const r = el.getBoundingClientRect();
        const hit = hitAt(e.clientX - r.left, e.clientY - r.top);
        if (hit) {
          lift[hit.instance] = Math.max(lift[hit.instance], 1.15);
          settings.current.onSelect?.(items[hit.itemIndex], hit.itemIndex);
        }
      }
      wake();
    };
    const onLeave = () => {
      hoverTile = -1;
      wake();
    };
    const onWheel = (e: WheelEvent) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 1) return;
      e.preventDefault();
      vel += d * 0.012;
      wake();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      vel += e.key === "ArrowRight" ? 3.5 : -3.5;
      wake();
    };

    const io = new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible) wake();
      else {
        cancelAnimationFrame(raf);
        running = false;
      }
    });
    const ro = new ResizeObserver(layout);
    io.observe(el);
    ro.observe(el);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("keydown", onKey);
      gl.deleteTexture(labTex);
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      labels.width = 0;
      labels.height = 0;
      wakeRef.current = () => {};
    };
  }, [items, rows]);

  return (
    <div
      ref={box}
      tabIndex={0}
      role="region"
      aria-roledescription="carousel"
      aria-label="Features, drag or use the arrow keys"
      className={`relative size-full cursor-grab touch-pan-y outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-current/40 ${className}`}
    >
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full text-black font-normal" />
      <ul className="sr-only">
        {items.map((it, idx) => (
          <li key={it.id ?? idx}>{it.label ? `${it.label}: ${it.alt}` : it.alt}</li>
        ))}
      </ul>
    </div>
  );
}
