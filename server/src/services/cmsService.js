'use strict';

/* CMS (cms.cliffeng.com) is the master for contracts: a contract and its
 * suffixes are made and kicked off there, and Time Slide only READS them
 * through CMS's integration API (see "CMS Integration API.md"). The app key
 * lives in .env (CMS_APP_KEY) and is only ever sent from this server.
 * Test contracts (T0001 ...) are never asked for, and dropped if one comes back.
 */
const env = require('../config/env');

const tidy = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');

async function call(path, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  if (!env.cms.appKey) return { ok: false, message: 'No CMS app key yet. Put it in the server\'s .env as CMS_APP_KEY and restart Time Slide.' };
  let response;
  let body;
  try {
    response = await fetchImpl(`${env.cms.url}${path}`, { headers: { 'X-CMS-App-Key': env.cms.appKey, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 401) return { ok: false, message: 'CMS refused the app key. Check CMS_APP_KEY, and that the app is switched on in CMS (Settings > Connected apps).' };
    if (!response.ok) return { ok: false, message: `CMS answered with HTTP ${response.status}.` };
    body = await response.json();
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? `no answer within ${timeoutMs / 1000} seconds` : err.name === 'SyntaxError' ? 'the answer was not JSON' : err.cause?.code || err.message;
    return { ok: false, message: `Could not reach CMS at ${env.cms.url} (${reason}).` };
  }
  return { ok: true, body };
}

// One CMS contract in the shape Time Slide uses: number, customer, machine type and its suffixes.
function shape(contract) {
  return {
    number: tidy(contract.number),
    customer: tidy(contract.customer),
    machineType: tidy(contract.machineType),
    description: tidy(contract.description),
    suffixes: (Array.isArray(contract.suffixes) ? contract.suffixes : []).map((s) => ({ letter: tidy(s.suffix).toUpperCase(), description: tidy(s.description) })).filter((s) => s.letter),
  };
}

const isTest = (contract) => contract.isTest === true || /^T/i.test(tidy(contract.number));

// Every kicked-off CMS contract, test contracts left out.
async function kickedOffContracts(options) {
  const result = await call('/integration/v1/contracts?kickedOff=true', options);
  if (!result.ok) return result;
  const list = Array.isArray(result.body) ? result.body : result.body?.contracts;
  if (!Array.isArray(list)) return { ok: false, message: 'CMS sent something other than a list of contracts.' };
  return { ok: true, contracts: list.filter((c) => !isTest(c)).map(shape).filter((c) => c.number) };
}

async function testConnection(options) {
  const result = await kickedOffContracts(options);
  if (!result.ok) return result;
  const suffixes = result.contracts.reduce((n, c) => n + c.suffixes.length, 0);
  return { ok: true, message: `Connected to CMS: ${result.contracts.length} kicked-off contracts with ${suffixes} suffixes. Nothing was saved.` };
}

module.exports = { kickedOffContracts, testConnection, shape };
