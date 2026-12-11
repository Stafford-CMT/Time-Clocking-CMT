# Standard tile pictures

One picture per standard suffix code. CMS gives every contract the same template of
multi-letter codes (ZO-ZZ, ZN, LL, LB, SLS, SLC), so a code means the same thing on
every contract and one picture serves them all. Single-letter suffixes (A-N) are machine
sections and get real pictures uploaded by hand; ZR (Electrical panel) does too.

- `standard.json`: code -> description exactly as CMS gives it. The picture shows it in sentence case.
- `<CODE>.png`: made from `standard.json` by `branding/tile-pictures/make-tile-pictures.ps1 -Mode standard`.

At start-up the server adds these to the picture library, and any tile with one of these
codes and no picture gets its code's picture (also after every save).

To add or change one: edit `standard.json`, run the script, commit the PNGs. Changing a
picture that is already in use: also raise PICTURE_VERSION in
`src/services/standardPicturesService.js`, so tiles move to the new picture.
