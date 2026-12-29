import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActiveTabProvider, useIsTabActive } from '../ActiveTabContext.tsx';

function Probe() {
  return <span>{String(useIsTabActive())}</span>;
}

test('useIsTabActive retorna true fora do provider e reflete isActive dentro dele', () => {
  assert.equal(renderToStaticMarkup(<Probe />), '<span>true</span>');
  assert.equal(
    renderToStaticMarkup(
      <ActiveTabProvider isActive={false}>
        <Probe />
      </ActiveTabProvider>
    ),
    '<span>false</span>'
  );
  assert.equal(
    renderToStaticMarkup(
      <ActiveTabProvider isActive={true}>
        <Probe />
      </ActiveTabProvider>
    ),
    '<span>true</span>'
  );
});
