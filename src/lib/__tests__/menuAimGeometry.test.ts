import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU_AIM_DWELL_MS,
  MENU_AIM_TOLERANCE_PX,
  computeClampedFlyoutTop,
  isPointInTriangle,
  shouldDelayGroupSwitch,
  type Rect,
} from '../menuAimGeometry.ts';

const flyoutRect: Rect = {
  left: 256,
  top: 120,
  right: 512,
  bottom: 360,
  width: 256,
  height: 240,
};

test('isPointInTriangle identifica pontos dentro e fora do triangulo', () => {
  const a = { x: 100, y: 140 };
  const b = { x: 256, y: 108 };
  const c = { x: 256, y: 372 };
  assert.equal(isPointInTriangle({ x: 180, y: 200 }, a, b, c), true);
  assert.equal(isPointInTriangle({ x: 100, y: 260 }, a, b, c), false);
});

test('isPointInTriangle inclui bordas, vertices e rejeita triangulo degenerado', () => {
  const a = { x: 100, y: 140 };
  const b = { x: 256, y: 108 };
  const c = { x: 256, y: 372 };
  // Vertices e ponto medio de aresta vertical
  assert.equal(isPointInTriangle(a, a, b, c), true);
  assert.equal(isPointInTriangle(b, a, b, c), true);
  assert.equal(isPointInTriangle({ x: 256, y: 240 }, a, b, c), true);
  // Triangulo colinear (degenerado) nao deve capturar pontos
  assert.equal(
    isPointInTriangle(
      { x: 150, y: 150 },
      { x: 100, y: 100 },
      { x: 200, y: 200 },
      { x: 300, y: 300 }
    ),
    false
  );
  // Mesmo triangulo com orientacao invertida (anti-horario)
  assert.equal(isPointInTriangle({ x: 180, y: 200 }, a, c, b), true);
  assert.equal(isPointInTriangle({ x: 100, y: 260 }, a, c, b), false);
});

test('shouldDelayGroupSwitch protege diagonal para direita e libera movimento reto vertical ou recuo', () => {
  assert.equal(MENU_AIM_DWELL_MS, 280);
  assert.equal(MENU_AIM_TOLERANCE_PX, 12);

  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 185, y: 210 },
      flyoutRect,
    }),
    true
  );

  // Movimento reto para baixo (x nao avanca e sai do cone)
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 118, y: 210 },
      flyoutRect,
    }),
    false
  );

  // Ponto estacionario igual ao ancora nao deve travar
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 120, y: 140 },
      flyoutRect,
    }),
    false
  );

  // Sem ancora ou sem flyout aberto, troca imediata
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: null,
      currentPoint: { x: 150, y: 200 },
      flyoutRect,
    }),
    false
  );
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 150, y: 200 },
      flyoutRect: null,
    }),
    false
  );

  // Ancora ja a direita ou na borda do flyout nao deve travar
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 256, y: 140 },
      currentPoint: { x: 280, y: 200 },
      flyoutRect,
    }),
    false
  );
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 300, y: 140 },
      currentPoint: { x: 320, y: 200 },
      flyoutRect,
    }),
    false
  );

  // Flyout colapsado ou vazio nao deve travar troca
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 185, y: 210 },
      flyoutRect: { ...flyoutRect, width: 0 },
    }),
    false
  );
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 140 },
      currentPoint: { x: 185, y: 210 },
      flyoutRect: { ...flyoutRect, height: 0 },
    }),
    false
  );

  // Respeita tolerancePx customizada acima do topo do flyout
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 120 },
      currentPoint: { x: 250, y: 110 },
      flyoutRect,
      tolerancePx: 0,
    }),
    false
  );
  assert.equal(
    shouldDelayGroupSwitch({
      anchorPoint: { x: 120, y: 120 },
      currentPoint: { x: 250, y: 110 },
      flyoutRect,
      tolerancePx: 12,
    }),
    true
  );
});

test('computeClampedFlyoutTop impede flyout de vazar no rodape ou no topo', () => {
  assert.equal(
    computeClampedFlyoutTop({ triggerTop: 150, flyoutHeight: 240, viewportHeight: 900 }),
    150
  );
  assert.equal(
    computeClampedFlyoutTop({ triggerTop: 620, flyoutHeight: 260, viewportHeight: 720 }),
    448 // 720 - 260 - 12
  );
  assert.equal(
    computeClampedFlyoutTop({ triggerTop: 2, flyoutHeight: 200, viewportHeight: 720 }),
    8
  );
  // Flyout mais alto que a viewport ancora em minTop sem vazar no topo
  assert.equal(
    computeClampedFlyoutTop({ triggerTop: 100, flyoutHeight: 900, viewportHeight: 720 }),
    8
  );
  // Limites customizados
  assert.equal(
    computeClampedFlyoutTop({
      triggerTop: 500,
      flyoutHeight: 200,
      viewportHeight: 650,
      minTop: 16,
      bottomPadding: 20,
    }),
    430
  );
});
