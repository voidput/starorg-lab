// The 3D floor of the cargo grids page: each ship's bays side by side on a cell grid, the boxes in them, the box
// size on every lid. three.js, drawn only when something changes (orbit, new boxes, resize).
// Axes: floor x = three x, floor y (depth) = three -z, up = three y. One unit is one cell (1.25 m).
import {
  AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, Float32BufferAttribute, Fog, InstancedMesh,
  LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, type Object3D, PerspectiveCamera, PlaneGeometry,
  Group, RepeatWrapping, Scene as ThreeScene, SRGBColorSpace, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { SIZES, type Bay, type Placed, type Plan, type Size } from "./model.ts";
import { BACKDROP, FLOOR_LINE, INK, SIZE_COLOR } from "./colors.ts";

export interface SceneShip { key: string; name: string; scu: number; bays: Bay[]; plan: Plan; /** `tint` = a colour of its own instead of its size's */
  boxes: (Placed & { tint?: string })[] }
export interface SceneHandle { resetView(): void; snapshot(): Promise<Blob | null> }

/** gap between two ships on the floor, in cells */
const SHIP_GAP = 4;
/** the stretch of floor shown when no ship is on it, in cells */
const EMPTY_FLOOR = { w: 24, l: 14, h: 1 };
/** where the camera stands after a fit, as a direction from the middle of the floor plan (front left, above) */
const VIEW_FROM = new Vector3(-0.45, 0.62, 0.72).normalize();
/** floor in front of the bays kept for the ship names, in cells */
const LABEL_ROOM = 2.4;
/** a box is drawn this much smaller than its cells, so neighbours show a seam */
const SEAM = 0.05;

interface Stage {
  renderer: WebGLRenderer; scene: ThreeScene; camera: PerspectiveCamera; controls: OrbitControls; content: Group;
  draw(): void; fit(): void; bounds: { w: number; l: number; h: number };
}

function disposeAll(root: Object3D) {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) { (mat as MeshBasicMaterial).map?.dispose(); mat.dispose(); }
  });
}

/** text as a texture: `px` tall glyphs on a transparent canvas just wide enough */
function textTexture(text: string, px: number, color: string, weight = 600): { tex: CanvasTexture; ratio: number } {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  const font = `${weight} ${px}px Inter, system-ui, sans-serif`;
  g.font = font;
  c.width = Math.max(2, Math.ceil(g.measureText(text).width) + 8);
  c.height = Math.ceil(px * 1.3);
  g.font = font;
  g.fillStyle = color;
  g.textBaseline = "middle";
  g.fillText(text, 4, c.height / 2);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, ratio: c.width / c.height };
}

/** side of the floor, in cells */
const FLOOR = 2000;
/** The floor's cell grid: one tile per cell on a plane. A textured plane, not lines: long lines that pass behind
 * the camera are dropped by software renderers, and the texture's mip levels fade the grid with distance. */
function floorGrid(anisotropy: number): Mesh {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = c.height = 128;
  g.strokeStyle = FLOOR_LINE;
  g.lineWidth = 3;
  g.strokeRect(0, 0, 128, 128);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(FLOOR, FLOOR);
  tex.anisotropy = anisotropy;
  const floor = new Mesh(new PlaneGeometry(FLOOR, FLOOR), new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.3, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.004;
  return floor;
}

/** the twelve edges of a box as line segments */
function pushEdges(out: number[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const p = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) out.push(...p[a], ...p[b]);
}
const lines = (pos: number[], color: string, opacity: number) =>
  new LineSegments(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(pos, 3)), new LineBasicMaterial({ color, transparent: opacity < 1, opacity }));

function build(ships: SceneShip[]): { group: Group; bounds: Stage["bounds"] } {
  const group = new Group();
  const boxes: { size: Size; tint?: string; cx: number; cy: number; cz: number; w: number; h: number; l: number }[] = [];
  const edge: number[] = [], cell: number[] = [], frame: number[] = [];
  let ox = 0, depth = 0, height = 0;
  for (const s of ships) {
    s.bays.forEach((b, i) => {
      const at = s.plan.spots[i], [X, Y, Z] = b.d, x0 = ox + at.x, z0 = -at.y;
      const pad = new Mesh(new PlaneGeometry(X, Y), new MeshBasicMaterial({ color: FLOOR_LINE, transparent: true, opacity: 0.13, depthWrite: false }));
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(x0 + X / 2, 0.004, z0 - Y / 2);
      group.add(pad);
      for (let x = 0; x <= X; x++) cell.push(x0 + x, 0.008, z0, x0 + x, 0.008, z0 - Y);
      for (let y = 0; y <= Y; y++) cell.push(x0, 0.008, z0 - y, x0 + X, 0.008, z0 - y);
      pushEdges(frame, x0, 0, z0 - Y, x0 + X, Z, z0);
      height = Math.max(height, Z);
    });
    for (const p of s.boxes) {
      const at = s.plan.spots[p.bay], x0 = ox + at.x + p.x, z0 = -(at.y + p.y);
      boxes.push({ size: p.size, tint: p.tint, cx: x0 + p.w / 2, cy: p.z + p.h / 2, cz: z0 - p.l / 2, w: p.w, h: p.h, l: p.l });
      const e = SEAM / 2;
      pushEdges(edge, x0 + e, p.z + e, z0 - p.l + e, x0 + p.w - e, p.z + p.h - e, z0 - e);
    }
    // the ship's name on the floor in front of its bays
    const w = Math.max(s.plan.w, 6), { tex, ratio } = textTexture(`${s.name} · ${s.scu} SCU`, 64, INK.floorText);
    const th = Math.min(1.1, Math.max(0.7, w / ratio)), label = new Mesh(new PlaneGeometry(th * ratio, th), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    label.rotation.x = -Math.PI / 2;
    label.position.set(ox + (th * ratio) / 2, 0.01, 0.6 + th / 2);
    group.add(label);
    depth = Math.max(depth, s.plan.l);
    ox += Math.max(s.plan.w, th * ratio) + SHIP_GAP;
  }
  if (cell.length) group.add(lines(cell, FLOOR_LINE, 0.4));
  if (frame.length) group.add(lines(frame, FLOOR_LINE, 0.28));

  if (boxes.length) {
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ color: 0xffffff }), boxes.length);
    const m = new Matrix4(), col = new Color();
    boxes.forEach((b, i) => {
      m.makeScale(b.w - SEAM, b.h - SEAM, b.l - SEAM).setPosition(b.cx, b.cy, b.cz);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, col.set(b.tint ?? SIZE_COLOR[b.size]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    group.add(lines(edge, INK.edge, 0.55));
    // the size on each lid, one instanced plane per size
    for (const size of SIZES) {
      const of = boxes.filter((b) => b.size === size);
      if (!of.length) continue;
      const { tex, ratio } = textTexture(String(size), 96, INK.lid, 700);
      const plane = new PlaneGeometry(1, 1);
      plane.rotateX(-Math.PI / 2);
      const lids = new InstancedMesh(plane, new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), of.length);
      of.forEach((b, i) => {
        const hgt = Math.min(b.w, b.l) * 0.5, wid = Math.min(hgt * ratio, Math.min(b.w, b.l) * 0.86);
        m.makeScale(wid, 1, wid / ratio).setPosition(b.cx, b.cy + b.h / 2 - SEAM / 2 + 0.012, b.cz);
        lids.setMatrixAt(i, m);
      });
      lids.instanceMatrix.needsUpdate = true;
      group.add(lids);
    }
  }
  return ships.length ? { group, bounds: { w: Math.max(1, ox - SHIP_GAP), l: Math.max(1, depth), h: Math.max(1, height) } } : { group, bounds: EMPTY_FLOOR };
}

/** `ref`: resetView() puts every ship back in view, snapshot() gives the picture as a PNG */
export function Scene({ ships, ref, label, className }: { ships: SceneShip[]; ref?: Ref<SceneHandle>; label: string; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const shown = useRef("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ antialias: true, alpha: false }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(BACKDROP);
    const scene = new ThreeScene();
    scene.fog = new Fog(BACKDROP, 50, 400);
    scene.add(new AmbientLight(0xffffff, 1.5));
    const sun = new DirectionalLight(0xffffff, 1.7);
    sun.position.set(-0.5, 1, 0.7);
    scene.add(sun);
    scene.add(floorGrid(renderer.capabilities.getMaxAnisotropy()));
    const content = new Group();
    scene.add(content);
    const camera = new PerspectiveCamera(38, 1, 0.5, 4000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 3;
    controls.maxDistance = 1500;
    controls.zoomToCursor = true;

    let raf = 0, moved = false;
    const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderer.render(scene, camera); }); };
    const st: Stage = {
      renderer, scene, camera, controls, content, draw, bounds: { w: 1, l: 1, h: 1 },
      fit() {
        const { w, l, h } = st.bounds, deep = l + LABEL_ROOM;
        const vHalf = (camera.fov * Math.PI) / 360, hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
        // how wide and how tall the floor plan is on screen from VIEW_FROM, then far enough for both
        const az = Math.atan2(-VIEW_FROM.x, VIEW_FROM.z), up = Math.asin(VIEW_FROM.y);
        const wide = w * Math.cos(az) + deep * Math.sin(az);
        const tall = (w * Math.sin(az) + deep * Math.cos(az)) * Math.sin(up) + h * Math.cos(up);
        const dist = Math.max(wide / 2 / Math.tan(hHalf), tall / 2 / Math.tan(vHalf), 6) * 1.12;
        const target = new Vector3(w / 2, 0, LABEL_ROOM - deep / 2);
        controls.target.copy(target);
        camera.position.copy(target).add(VIEW_FROM.clone().multiplyScalar(dist));
        (scene.fog as Fog).near = dist * 1.6;
        (scene.fog as Fog).far = dist * 6;
        controls.update();
        moved = false;
        draw();
      },
    };
    stage.current = st;
    controls.addEventListener("change", draw);
    controls.addEventListener("start", () => { moved = true; });
    el.appendChild(renderer.domElement);
    renderer.domElement.className = "block h-full w-full touch-none rounded-lg outline-none";
    const size = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // a view nobody has turned yet follows the new shape (a phone turned on its side, the rail folding away)
      if (!moved) st.fit();
      renderer.render(scene, camera);
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      controls.dispose();
      disposeAll(scene);
      renderer.dispose();
      renderer.domElement.remove();
      stage.current = null;
      shown.current = "";
    };
  }, []);

  useEffect(() => {
    const st = stage.current;
    if (!st) return;
    disposeAll(st.content);
    st.content.clear();
    const { group, bounds } = build(Array.isArray(ships) ? ships : []);
    st.content.add(group);
    st.bounds = bounds;
    // a different set of ships: frame them again; new boxes in the same ships keep the view
    const set = ships.map((s) => s.key).join("|");
    if (set !== shown.current) { shown.current = set; st.fit(); } else st.draw();
  }, [ships]);

  useImperativeHandle(ref, () => ({
    resetView: () => stage.current?.fit(),
    snapshot: () => new Promise<Blob | null>((done) => {
      const st = stage.current;
      if (!st) { done(null); return; }
      // the drawing buffer is only valid in the task that drew it
      st.renderer.render(st.scene, st.camera);
      st.renderer.domElement.toBlob(done, "image/png");
    }),
  }), []);

  return (
    <div ref={host} role="img" aria-label={label} className={className}>
      {failed && <p className="m-0 p-4 text-sm text-muted">This browser could not start WebGL, so the 3D view is off. The numbers are on the page as text.</p>}
    </div>
  );
}
