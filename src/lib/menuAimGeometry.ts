export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export const MENU_AIM_DWELL_MS = 280;
export const MENU_AIM_TOLERANCE_PX = 12;

const DEFAULT_MIN_TOP_PX = 8;
const DEFAULT_BOTTOM_PADDING_PX = 12;

function crossProduct(p1: Point, p2: Point, p3: Point): number {
  return (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
}

/**
 * Testa se o ponto `p` esta dentro (ou sobre a borda) do triangulo (a, b, c)
 * usando produtos vetoriais com tolerancia numerica proporcional a area.
 */
export function isPointInTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const totalArea = Math.abs(crossProduct(a, b, c));
  if (totalArea <= 1e-9) {
    return false;
  }

  const epsilon = 1e-9 * Math.max(1, totalArea);
  const d1 = crossProduct(p, a, b);
  const d2 = crossProduct(p, b, c);
  const d3 = crossProduct(p, c, a);

  const hasNeg = d1 < -epsilon || d2 < -epsilon || d3 < -epsilon;
  const hasPos = d1 > epsilon || d2 > epsilon || d3 > epsilon;

  return !(hasNeg && hasPos);
}

/**
 * Indica se a troca de grupo deve aguardar (cursor avancando para a direita
 * dentro do triangulo seguro em direcao ao painel flyout aberto).
 */
export function shouldDelayGroupSwitch(params: {
  anchorPoint: Point | null;
  currentPoint: Point;
  flyoutRect: Rect | null;
  tolerancePx?: number;
}): boolean {
  const {
    anchorPoint,
    currentPoint,
    flyoutRect,
    tolerancePx = MENU_AIM_TOLERANCE_PX,
  } = params;

  if (!anchorPoint || !flyoutRect) {
    return false;
  }

  if (flyoutRect.width <= 0 || flyoutRect.height <= 0) {
    return false;
  }

  if (currentPoint.x <= anchorPoint.x) {
    return false;
  }

  if (anchorPoint.x >= flyoutRect.left) {
    return false;
  }

  const topVertex: Point = { x: flyoutRect.left, y: flyoutRect.top - tolerancePx };
  const bottomVertex: Point = { x: flyoutRect.left, y: flyoutRect.bottom + tolerancePx };

  return isPointInTriangle(currentPoint, anchorPoint, topVertex, bottomVertex);
}

/**
 * Limita o deslocamento vertical do flyout para nao vazar acima do topo
 * nem abaixo do rodape da viewport.
 */
export function computeClampedFlyoutTop(params: {
  triggerTop: number;
  flyoutHeight: number;
  viewportHeight: number;
  minTop?: number;
  bottomPadding?: number;
}): number {
  const {
    triggerTop,
    flyoutHeight,
    viewportHeight,
    minTop = DEFAULT_MIN_TOP_PX,
    bottomPadding = DEFAULT_BOTTOM_PADDING_PX,
  } = params;

  return Math.max(minTop, Math.min(triggerTop, viewportHeight - flyoutHeight - bottomPadding));
}
