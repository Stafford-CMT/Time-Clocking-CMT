-- Standard tile pictures (src/services/standardPicturesService.js): which version of
-- the pictures every standard-suffix tile (ZO-ZZ, ZN, LL, LB, SLS, SLC) was last moved
-- to. 0 = never: the next start-up moves them all to the new pictures, once.
CREATE TABLE standard_pictures_state (
  id      INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 0
);
INSERT INTO standard_pictures_state (id, version) VALUES (1, 0);
