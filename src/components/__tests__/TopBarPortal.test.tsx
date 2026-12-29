import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActiveTabProvider } from '../../contexts/ActiveTabContext.tsx';
import {
  TopBarActions,
  TopBarTabs,
  shouldRenderTopBarPortal,
} from '../TopBarPortal.tsx';

test('TopBarActions e TopBarTabs retornam vazio quando guia esta inativa no SSR/primeiro render', () => {
  const htmlInactive = renderToStaticMarkup(
    <ActiveTabProvider isActive={false}>
      <TopBarActions>
        <button>Acao</button>
      </TopBarActions>
      <TopBarTabs>
        <div>Aba</div>
      </TopBarTabs>
    </ActiveTabProvider>
  );
  assert.equal(htmlInactive, '');
});

test('shouldRenderTopBarPortal exige mounted e guia ativa', () => {
  assert.equal(shouldRenderTopBarPortal(false, false), false);
  assert.equal(shouldRenderTopBarPortal(false, true), false);
  assert.equal(shouldRenderTopBarPortal(true, false), false);
  assert.equal(shouldRenderTopBarPortal(true, true), true);
});
