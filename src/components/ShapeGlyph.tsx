import Svg, { Circle, Ellipse, Polygon, Rect } from 'react-native-svg';
import type { ShapeKind } from '@/data/shapes';
import { colors } from '@/theme';

/** Points of a regular polygon on a 100×100 canvas. */
function regularPolygonPoints(sides: number, radius = 40): string {
  return Array.from({ length: sides }, (_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / sides;
    return `${50 + radius * Math.cos(angle)},${50 + radius * Math.sin(angle)}`;
  }).join(' ');
}

export function ShapeGlyph({
  kind,
  size = 62,
  color = colors.ink,
}: {
  kind: ShapeKind;
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {kind === 'square' ? <Rect x={18} y={18} width={64} height={64} fill={color} /> : null}
      {kind === 'rectangle' ? <Rect x={8} y={26} width={84} height={48} fill={color} /> : null}
      {kind === 'triangle' ? <Polygon points="50,10 92,88 8,88" fill={color} /> : null}
      {kind === 'circle' ? <Circle cx={50} cy={50} r={38} fill={color} /> : null}
      {kind === 'oval' ? <Ellipse cx={50} cy={50} rx={28} ry={40} fill={color} /> : null}
      {kind === 'diamond' ? <Polygon points="50,10 92,50 50,90 8,50" fill={color} /> : null}
      {kind === 'pentagon' ? <Polygon points={regularPolygonPoints(5)} fill={color} /> : null}
      {kind === 'hexagon' ? <Polygon points={regularPolygonPoints(6)} fill={color} /> : null}
      {kind === 'octagon' ? <Polygon points={regularPolygonPoints(8)} fill={color} /> : null}
    </Svg>
  );
}
