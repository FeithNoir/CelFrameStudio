import {progressOver} from '../../../shared/media/easing';
import {clearStage, drawMissingSource, numParam, strParam, type EffectDrawInput} from '../effect-draw';

type ThreeModule = typeof import('three');

interface ForgeRuntime {
  THREE: ThreeModule;
  renderer: import('three').WebGLRenderer;
  scene: import('three').Scene;
  camera: import('three').PerspectiveCamera;
  group: import('three').Group;
  canvas: HTMLCanvasElement;
}

let runtime: ForgeRuntime | null = null;
let loading: Promise<ForgeRuntime> | null = null;
let emblemCacheKey = '';
let emblemTexture: import('three').Texture | null = null;

function sourceIdentity(source: CanvasImageSource | null | undefined): string {
  if (!source) return 'proc';
  if (source instanceof HTMLImageElement) return source.currentSrc || source.src || 'image';
  if (source instanceof HTMLVideoElement) return source.currentSrc || source.src || 'video';
  if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    return `canvas:${source.width}x${source.height}`;
  }
  return 'src';
}

function motionForTemplate(template: string, p: number): {rx: number; ry: number; rz: number; scale: number; y: number} {
  const t = p * Math.PI * 2;
  switch (template) {
    case 'armagedon':
      return {rx: 0.35 + Math.sin(t * 1.4) * 0.18, ry: t * 1.6, rz: Math.sin(t * 2) * 0.12, scale: 0.82 + p * 0.28, y: (1 - p) * 0.4};
    case 'forja':
      return {rx: 0.2, ry: Math.sin(t) * 0.45, rz: 0, scale: 1 + Math.sin(t * 2) * 0.06, y: Math.sin(t) * 0.08};
    case 'espectral':
      return {rx: 0.12, ry: t * 0.35, rz: Math.sin(t * 0.5) * 0.08, scale: 1.02, y: Math.sin(t) * 0.16};
    case 'carga':
      return {rx: 0.08, ry: p * Math.PI, rz: 0, scale: 0.7 + p * 0.4, y: 0};
    case 'orbita':
    default:
      return {rx: 0.28, ry: t * 0.7, rz: 0.04, scale: 1, y: Math.sin(t) * 0.06};
  }
}

function cameraDistanceForCanvas(width: number, height: number): number {
  const aspect = width / Math.max(1, height);
  if (aspect >= 1) return 4.2;
  const landscapeAspect = 16 / 9;
  return 4.2 * Math.max(1, Math.pow(landscapeAspect / Math.max(aspect, 0.2), 0.55));
}

async function ensureRuntime(width: number, height: number): Promise<ForgeRuntime> {
  if (runtime) {
    runtime.renderer.setSize(width, height, false);
    runtime.camera.aspect = width / Math.max(1, height);
    runtime.camera.position.z = cameraDistanceForCanvas(width, height);
    runtime.camera.updateProjectionMatrix();
    return runtime;
  }
  if (!loading) {
    loading = (async () => {
      const THREE = await import('three');
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.setClearColor(0x000000, 0);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, width / Math.max(1, height), 0.1, 40);
      camera.position.set(0, 0.15, cameraDistanceForCanvas(width, height));
      const group = new THREE.Group();
      scene.add(group);
      const ambient = new THREE.AmbientLight(0xffffff, 0.35);
      const key = new THREE.DirectionalLight(0xffd7b0, 1.15);
      key.position.set(2.4, 2.2, 3.2);
      const rim = new THREE.DirectionalLight(0x88c8ff, 0.7);
      rim.position.set(-2.6, 0.4, -1.8);
      scene.add(ambient, key, rim);
      runtime = {THREE, renderer, scene, camera, group, canvas};
      return runtime;
    })();
  }
  return loading;
}

function makeProceduralEmblemCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, 512, 512);
  ctx.translate(256, 256);
  ctx.strokeStyle = '#FF6B35';
  ctx.fillStyle = '#FFB089';
  ctx.lineWidth = 28;
  ctx.beginPath();
  ctx.arc(0, 0, 188, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(0, 0, 148, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? 112 : 48;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return canvas;
}

function rebuildEmblem(rt: ForgeRuntime, source: CanvasImageSource | null, metalness: number, glow: number): void {
  const {THREE, group} = rt;
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    const mesh = child as import('three').Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  }
  emblemTexture?.dispose();
  emblemTexture = null;

  const textureSource = source ?? makeProceduralEmblemCanvas();
  emblemTexture = new THREE.Texture(textureSource as TexImageSource);
  emblemTexture.needsUpdate = true;
  emblemTexture.colorSpace = THREE.SRGBColorSpace;

  const faceMaterial = new THREE.MeshStandardMaterial({
    map: emblemTexture,
    color: 0xffffff,
    metalness,
    roughness: 0.28,
    transparent: true,
    opacity: 1,
    alphaTest: 0.08,
    emissive: new THREE.Color(0xff6b35),
    emissiveIntensity: glow * 0.35,
    side: THREE.DoubleSide,
  });
  const backMaterial = faceMaterial.clone();
  backMaterial.opacity = 0.92;
  const sideMaterial = new THREE.MeshStandardMaterial({
    color: 0xc45a28,
    metalness: Math.min(1, metalness + 0.08),
    roughness: 0.34,
    emissive: new THREE.Color(0xff6b35),
    emissiveIntensity: glow * 0.16,
  });

  if (source) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.72, 0.16), sideMaterial);
    group.add(plate);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), faceMaterial);
    front.position.z = 0.085;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), backMaterial);
    back.position.z = -0.085;
    back.rotation.y = Math.PI;
    group.add(front, back);
  } else {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 0.92, 0, Math.PI * 2, false);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    geometry.center();
    const body = new THREE.Mesh(geometry, sideMaterial);
    group.add(body);
    const front = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), faceMaterial);
    front.position.z = 0.11;
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), backMaterial);
    back.position.z = -0.11;
    back.rotation.y = Math.PI;
    group.add(front, back);
  }
}

export async function drawEmblem3d(input: EffectDrawInput): Promise<void> {
  const {ctx, width, height, localMs, durationMs} = input;
  clearStage(input);
  if (input.sourceMissing) {
    drawMissingSource(ctx, width, height);
    return;
  }

  try {
    const rt = await ensureRuntime(width, height);
    const template = strParam(input.params, 'template', 'orbita');
    const metalness = numParam(input.params, 'metalness', 0.72);
    const rim = numParam(input.params, 'rim', 0.55);
    const glow = numParam(input.params, 'glow', 0.4);
    const darkness = numParam(input.params, 'darkness', 0.35);
    const p = progressOver(localMs, durationMs);
    const motion = motionForTemplate(template, p);

    const nextKey = `${sourceIdentity(input.source)}:${metalness.toFixed(3)}:${glow.toFixed(3)}:${width}x${height}`;
    if (emblemCacheKey !== nextKey || rt.group.children.length === 0) {
      rebuildEmblem(rt, input.source ?? null, metalness, glow);
      emblemCacheKey = nextKey;
    }
    rt.group.rotation.set(motion.rx, motion.ry, motion.rz);
    rt.group.scale.setScalar(motion.scale);
    rt.group.position.y = motion.y;

    const lights = rt.scene.children.filter((child) => 'isLight' in child && child.isLight) as import('three').Light[];
    if (lights[0]) lights[0].intensity = 0.55 - darkness * 0.35;
    if (lights[2]) lights[2].intensity = 0.25 + rim * 0.9;

    if (!input.transparentBackground) {
      rt.renderer.setClearColor(0x101215, 1);
    } else {
      rt.renderer.setClearColor(0x000000, 0);
    }
    rt.renderer.render(rt.scene, rt.camera);
    ctx.drawImage(rt.canvas, 0, 0, width, height);
  } catch {
    drawCanvasEmblemFallback(input);
  }
}

function drawCanvasEmblemFallback(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs} = input;
  const p = progressOver(localMs, durationMs);
  const template = strParam(input.params, 'template', 'orbita');
  const motion = motionForTemplate(template, p);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(motion.ry * 0.35);
  ctx.scale(motion.scale, motion.scale);
  const size = Math.min(width, height) * 0.42;
  ctx.drawImage(input.source ?? makeProceduralEmblemCanvas(), -size / 2, -size / 2, size, size);
  ctx.restore();
}

export function disposeForgeRenderer(): void {
  if (!runtime) {
    loading = null;
    return;
  }
  runtime.renderer.dispose();
  runtime.renderer.forceContextLoss();
  runtime.group.clear();
  emblemTexture?.dispose();
  emblemTexture = null;
  runtime = null;
  loading = null;
  emblemCacheKey = '';
}

export function projectHasThreeDEffect(clips: Array<{kind: string; effect?: {effect?: string}}>): boolean {
  return clips.some((clip) => clip.kind === 'effect' && clip.effect?.effect === 'emblem-3d');
}
