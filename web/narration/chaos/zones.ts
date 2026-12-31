/** Contours d'un décor, en pixels de son image. En cas de recouvrement, le premier l'emporte. */
export interface SceneZones {
  readonly width: number;
  readonly height: number;
  readonly zones: readonly { readonly zone: string; readonly points: readonly (readonly number[])[] }[];
}

/** Largeur tactile minimale, en pixels d'écran. Une fenêtre dessinée est bien plus petite qu'un doigt. */
const FINGER = 44;

const inside = (x: number, y: number, points: SceneZones['zones'][number]['points']): boolean => {
  let within = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi = 0, yi = 0] = points[i]!;
    const [xj = 0, yj = 0] = points[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
};

/** Zone sous un point de l'écran, d'après le cadre où l'image est affichée. */
export function zoneAt(scene: SceneZones, frame: { left: number; top: number; width: number }, clientX: number, clientY: number): string | null {
  const scale = scene.width / frame.width;
  const [x, y, reach] = [(clientX - frame.left) * scale, (clientY - frame.top) * scale, (FINGER / 2) * scale];
  for (const { zone, points } of scene.zones) {
    if (inside(x, y, points)) return zone;
    const [xs, ys] = [points.map(([px = 0]) => px), points.map(([, py = 0]) => py)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (right - left > 2 * reach || bottom - top > 2 * reach) continue;
    if (Math.abs(x - (left + right) / 2) <= reach && Math.abs(y - (top + bottom) / 2) <= reach) return zone;
  }
  return null;
}
