/** Wait for the same runtime artifact index used by actions/deploy-pages. */
async function waitForArtifact({ listArtifacts, name, attempts = 12, delayMs = 5000,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), onWait = () => {} }) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const { artifacts } = await listArtifacts();
    const matching = artifacts.filter(artifact => artifact.name === name);
    if (matching.length === 1) return matching[0];
    if (matching.length > 1) throw new Error(`Multiple artifacts named ${name}`);
    if (attempt < attempts) {
      onWait(attempt);
      await sleep(delayMs);
    }
  }
  throw new Error(`Uploaded artifact ${name} did not become visible after ${attempts} checks`);
}

module.exports = { waitForArtifact };
