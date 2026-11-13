/** Shared shape definitions for the shape-based games. */
export type ShapeKind =
  | 'square'
  | 'rectangle'
  | 'triangle'
  | 'circle'
  | 'oval'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon';

export type ShapeDef = {
  kind: ShapeKind;
  name: string;
  sides: number;
  corners: number;
};

export const SHAPES: Record<ShapeKind, ShapeDef> = {
  square: { kind: 'square', name: 'square', sides: 4, corners: 4 },
  rectangle: { kind: 'rectangle', name: 'rectangle', sides: 4, corners: 4 },
  triangle: { kind: 'triangle', name: 'triangle', sides: 3, corners: 3 },
  circle: { kind: 'circle', name: 'circle', sides: 0, corners: 0 },
  oval: { kind: 'oval', name: 'oval', sides: 0, corners: 0 },
  diamond: { kind: 'diamond', name: 'diamond', sides: 4, corners: 4 },
  pentagon: { kind: 'pentagon', name: 'pentagon', sides: 5, corners: 5 },
  hexagon: { kind: 'hexagon', name: 'hexagon', sides: 6, corners: 6 },
  octagon: { kind: 'octagon', name: 'octagon', sides: 8, corners: 8 },
};

export const SHAPE_KINDS = Object.keys(SHAPES) as ShapeKind[];
