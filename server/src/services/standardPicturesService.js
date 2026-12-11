'use strict';

/* Pictures for the standard suffixes. CMS gives every contract the same template
 * of multi-letter codes (ZO-ZZ, ZN, LL, LB, SLS, SLC), so ZW is Software on every
 * contract and one picture serves them all. The pictures and their list live in
 * assets/tile-pictures (see the README there). Single-letter suffixes (machine
 * sections) and ZR (Electrical panel) get real pictures by hand, so they are not
 * in the list and are never touched here.
 *
 * - At start-up (ensureLibrary): the pictures go into the library, and once per
 *   PICTURE_VERSION every tile with a standard code moves to its code's picture
 *   (the first time, this replaces the hand-attached pictures of the old design).
 * - After every save (fill): a tile with a standard code and no picture gets its
 *   code's picture -- new tiles from CMS, and any a browser cleared. A tile given
 *   a different picture by hand keeps it.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const imagesRepo = require('../repositories/imagesRepo');

const DIR = path.join(__dirname, '..', '..', 'assets', 'tile-pictures');
const PICTURE_VERSION = 1; // raise when a picture already in use changes, so tiles move to the new one

// The words as the picture shows them: sentence case, Clifford keeps its capital (as the picture script does).
const sentence = (text) => { const s = text.trim().toLowerCase(); return (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\bclifford\b/g, 'Clifford'); };
const idFor = (data) => `img-${crypto.createHash('sha256').update(data).digest('hex').slice(0, 32)}`; // as imagesService

let pictures = null;
function load() {
  if (!pictures) {
    const list = JSON.parse(fs.readFileSync(path.join(DIR, 'standard.json'), 'utf8'));
    pictures = Object.entries(list).map(([code, description]) => {
      const data = fs.readFileSync(path.join(DIR, `${code}.png`));
      return { code: code.toUpperCase(), id: idFor(data), data, name: `${code} ${sentence(description)}` };
    });
  }
  return pictures;
}

async function setPictures(db, replace) {
  const list = load();
  await db.query(
    `UPDATE contracts c SET image_id = p.id
     FROM unnest($1::text[], $2::text[]) AS p(code, id)
     WHERE NOT c.system AND upper(trim(c.suffix)) = p.code
       AND EXISTS (SELECT 1 FROM images i WHERE i.id = p.id)
       AND (c.image_id IS NULL OR ($3::boolean AND c.image_id <> p.id))`,
    [list.map((p) => p.code), list.map((p) => p.id), replace]
  );
}

async function ensureLibrary(db) {
  for (const p of load()) await imagesRepo.add(db, { id: p.id, mime: 'image/png', data: p.data, name: p.name, width: 1280, height: 720 });
  const done = (await db.query('SELECT version AS v FROM standard_pictures_state WHERE id = 1')).rows[0];
  const replace = Boolean(done) && done.v < PICTURE_VERSION;
  await setPictures(db, replace);
  if (replace) await db.query('UPDATE standard_pictures_state SET version = $1 WHERE id = 1', [PICTURE_VERSION]);
}

const fill = (db) => setPictures(db, false);

module.exports = { ensureLibrary, fill };
