// Where a picture stands while it is pinched, dragged and double-tapped (components/ImageViewer.tsx). Points are measured from
// the middle of the screen; the picture is drawn moved by x, y and then enlarged around its own middle.
export type Size = { width: number; height: number };
type Point = { x: number; y: number };
export type Placement = Point & { scale: number };

export const WHOLE: Placement = { x: 0, y: 0, scale: 1 };
export const MAX_SCALE = 6;

/** The size a picture has on screen when all of it is shown */
export function contained(image: Size | null, frame: Size): Size {
  if (!image?.width || !image.height) return frame;
  const k = Math.min(frame.width / image.width, frame.height / image.height);
  return { width: image.width * k, height: image.height * k };
}

/** The nearest allowed placement: not smaller than whole, not larger than the limit, and no empty edge that a drag could close */
export function limit(p: Placement, shown: Size, frame: Size): Placement {
  const scale = Math.min(MAX_SCALE, Math.max(1, p.scale));
  // Zoomed past the limit: come back around the same point
  const k = scale / p.scale;
  const hold = (value: number, size: number, room: number) => {
    const most = Math.max(0, (size * scale - room) / 2);
    return Math.min(most, Math.max(-most, value * k)) || 0;
  };
  return { scale, x: hold(p.x, shown.width, frame.width), y: hold(p.y, shown.height, frame.height) };
}

/** Enlarges by `by` and brings the part of the picture that was under `from` to `to` */
export function moved(p: Placement, from: Point, to: Point, by = 1): Placement {
  return { scale: p.scale * by, x: to.x - (from.x - p.x) * by, y: to.y - (from.y - p.y) * by };
}
