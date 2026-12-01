import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { waitForArtifact } = createRequire(import.meta.url)('../scripts/wait-pages-artifact.cjs');

test('Pages waits through an empty index and a previous attempt until its own artifact appears', async () => {
  const responses = [[], [{ id: 1, name: 'pages-1' }], [{ id: 2, name: 'pages-2' }]];
  const delays: number[] = [];
  const artifact = await waitForArtifact({ name: 'pages-2', listArtifacts: async () => ({ artifacts: responses.shift() }),
    sleep: async (ms: number) => { delays.push(ms); } });
  assert.equal(artifact.id, 2);
  assert.deepEqual(delays, [5000, 5000]);
});

test('Pages fails after bounded readiness checks instead of deploying a different attempt', async () => {
  let calls = 0, waits = 0;
  await assert.rejects(waitForArtifact({ name: 'pages-2', attempts: 3,
    listArtifacts: async () => { calls++; return { artifacts: [{ id: 1, name: 'pages-1' }] }; },
    sleep: async () => { waits++; } }), /did not become visible/);
  assert.equal(calls, 3); assert.equal(waits, 2);
});

test('Pages surfaces duplicate artifacts and API errors without concealing them as propagation delay', async () => {
  await assert.rejects(waitForArtifact({ name: 'pages-1', listArtifacts: async () => ({ artifacts: [
    { id: 1, name: 'pages-1' }, { id: 2, name: 'pages-1' }] }) }), /Multiple artifacts/);
  await assert.rejects(waitForArtifact({ name: 'pages-1', listArtifacts: async () => { throw new Error('API unavailable'); } }), /API unavailable/);
});
