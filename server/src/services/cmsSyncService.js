'use strict';

/* Contract information from CMS (admins, on the Contract information screen).
 * Lists the kicked-off CMS contracts and suffixes that are not in Time Slide
 * yet, matched by contract number and suffix letter (letter case ignored).
 * Where CMS and Time Slide disagree about something already here (a
 * different customer, say) the difference is shown, never saved: what people
 * typed in Time Slide is kept. Names are shown in the lists' letter case, as
 * they would be saved.
 *
 * Left out: the "-" (no suffix) row while it still says NO SUFFIX,
 * suffixes CMS has no description for, and RW: rework is marked on the time
 * (Rework button) and sent to Syspro as contract + RW, so an RW tile would
 * book ordinary time there with no rework reason. Test contracts never get here
 * (cmsService drops them).
 *
 * Adding (addSelected) only ever ADDS what is ticked and still missing: it
 * reads CMS again, then works the list out afresh inside the transaction, so
 * a contract or suffix that arrived in between is never made twice. Saving
 * is the Excel import's (lists, contracts, suffixes, then tiles for the new
 * suffixes, on no one's dashboard).
 */
const { getPool, withTransaction } = require('../config/db');
const ApiError = require('../utils/ApiError');
const { uid } = require('../utils/ids');
const cmsService = require('./cmsService');
const { readCurrent, save } = require('./contractImportService');
const { upperCase, sentenceCase, titleCase } = require('../utils/textCase');

const tidy = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');
const key = (text) => tidy(text).toUpperCase();

function wanted(suffix) {
  if (!suffix.description) return false;
  if (key(suffix.letter) === 'RW') return false; // rework is the Rework button, never a tile
  if (suffix.letter === '-' && key(suffix.description) === 'NO SUFFIX') return false;
  return true;
}

// cmsContracts: from cmsService.kickedOffContracts; current: from readCurrent. Pure: nothing is read or saved.
function compare(cmsContracts, current) {
  const infoByNumber = new Map();
  current.contracts.forEach((c) => { if (tidy(c.number) && !infoByNumber.has(key(c.number))) infoByNumber.set(key(c.number), c); });
  const suffixesByInfo = new Map();
  current.suffixes.forEach((s) => { if (!suffixesByInfo.has(s.contract_info_id)) suffixesByInfo.set(s.contract_info_id, new Map()); suffixesByInfo.get(s.contract_info_id).set(key(s.letter), s); });

  const notSynced = [];
  let upToDate = 0;
  const seen = new Set();
  for (const cms of cmsContracts) {
    if (seen.has(key(cms.number))) continue;
    seen.add(key(cms.number));
    const customer = titleCase(cms.customer);
    const machineType = upperCase(cms.machineType);
    const info = infoByNumber.get(key(cms.number));
    const have = info ? suffixesByInfo.get(info.id) || new Map() : new Map();
    const suffixes = [];
    const differences = [];
    let alreadyIn = 0;
    if (info) {
      if (customer && key(info.customer_name) !== key(customer)) differences.push({ item: cms.number, field: 'Customer', timeSlide: info.customer_name || '(blank)', cms: customer });
      if (machineType && key(info.machine_type) !== key(machineType)) differences.push({ item: cms.number, field: 'Machine type', timeSlide: info.machine_type || '(blank)', cms: machineType });
    }
    for (const s of cms.suffixes.filter(wanted)) {
      const description = sentenceCase(s.description);
      const existing = have.get(key(s.letter));
      if (!existing) { suffixes.push({ letter: s.letter, description }); continue; }
      alreadyIn += 1;
      if (key(existing.description) !== key(description)) differences.push({ item: `${cms.number} ${s.letter}`, field: 'Description', timeSlide: existing.description || '(blank)', cms: description });
    }
    if (!info || suffixes.length || differences.length) notSynced.push({ number: cms.number, customer, machineType, description: cms.description, inTimeSlide: Boolean(info), suffixesAlreadyIn: alreadyIn, suffixes, differences });
    else upToDate += 1;
  }
  notSynced.sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }));
  return {
    cmsContracts: seen.size,
    upToDate,
    newContracts: notSynced.filter((c) => !c.inTimeSlide).length,
    newSuffixes: notSynced.reduce((n, c) => n + c.suffixes.length, 0),
    contracts: notSynced,
  };
}

async function listNotSynced() {
  const result = await cmsService.kickedOffContracts();
  if (!result.ok) return result;
  return { ok: true, ...compare(result.contracts, await readCurrent(getPool())) };
}

// What a selection would add. picks: ["4701", "4701|A", "4663|ZY"] (contract, or contract|suffix). A ticked suffix
// of a contract that isn't in Time Slide brings its contract with it. Pure: nothing is saved.
function planAdd(listed, picks, current) {
  const picked = new Set((Array.isArray(picks) ? picks : []).map((p) => key(p)));
  const report = { contracts: { add: [] }, suffixes: { add: [] }, newLists: { customers: [], machineTypes: [], suffixDescriptions: [] } };
  const lists = Object.fromEntries(Object.entries(current.lists).map(([name, names]) => [name, new Set(names.map(key))]));
  const addToList = (name, value) => { if (value && !lists[name].has(key(value))) { lists[name].add(key(value)); report.newLists[name].push(value); } };
  const idByNumber = new Map(current.contracts.filter((c) => tidy(c.number)).map((c) => [key(c.number), c.id]));
  for (const c of listed.contracts) {
    const suffixes = c.suffixes.filter((s) => picked.has(key(`${c.number}|${s.letter}`)));
    let contractId = idByNumber.get(key(c.number));
    if (!c.inTimeSlide && !contractId && (picked.has(key(c.number)) || suffixes.length)) {
      contractId = uid('info');
      idByNumber.set(key(c.number), contractId);
      report.contracts.add.push({ id: contractId, number: c.number, customer: c.customer, machine: c.machineType });
      addToList('customers', c.customer); addToList('machineTypes', c.machineType);
    }
    if (!contractId) continue;
    for (const s of suffixes) {
      report.suffixes.add.push({ id: uid('suffix'), contractId, number: c.number, letter: s.letter, description: s.description });
      addToList('suffixDescriptions', s.description);
    }
  }
  return report;
}

async function addSelected(body) {
  const picks = body && body.picks;
  if (!Array.isArray(picks) || !picks.length) throw new ApiError(400, 'Tick the contracts or suffixes to add first.');
  const result = await cmsService.kickedOffContracts();
  if (!result.ok) return result;
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE contract_info IN SHARE ROW EXCLUSIVE MODE'); // no Contract information save in between
    const current = await readCurrent(db);
    const report = planAdd(compare(result.contracts, current), picks, current);
    await save(db, report);
    const left = compare(result.contracts, await readCurrent(db));
    const contractsTouched = new Set([...report.contracts.add.map((c) => c.number), ...report.suffixes.add.map((s) => s.number)]).size;
    return { ok: true, added: { contracts: report.contracts.add.length, suffixes: report.suffixes.add.length, contractsTouched }, ...left };
  });
}

module.exports = { listNotSynced, addSelected, compare, planAdd };
