'use strict';

/* Contract information from CMS (admins, on the Contract information screen).
 * Lists the kicked-off CMS contracts and suffixes that are not in Time Slide
 * yet, matched by contract number and suffix letter (letter case ignored).
 * Where CMS and Time Slide disagree about something already here (a
 * different customer, say) the difference is shown, never saved: what people
 * typed in Time Slide is kept. Names are shown in the lists' letter case, as
 * they would be saved.
 *
 * Left out: the "-" (no suffix) row while it still says NO SUFFIX, and
 * suffixes CMS has no description for. Test contracts never get here
 * (cmsService drops them).
 */
const { getPool } = require('../config/db');
const cmsService = require('./cmsService');
const { readCurrent } = require('./contractImportService');
const { upperCase, sentenceCase, titleCase } = require('../utils/textCase');

const tidy = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');
const key = (text) => tidy(text).toUpperCase();

function wanted(suffix) {
  if (!suffix.description) return false;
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

module.exports = { listNotSynced, compare };
