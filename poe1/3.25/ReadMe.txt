poe1/3.25 -- Path of Exile 1 filter bundle (game patch 3.25, Phrecia era)

CURRENT FILTER
  POE1_3_25.filter -- currently a byte-identical copy of the stock NeverSink
  5-UBER-STRICT tier (v8.19.3). Not yet customized on FilterBlade. Once it is
  customized there (https://www.FilterBlade.xyz?game=Poe1) and re-downloaded,
  this file becomes the export, exactly like poe2/0.5/POE2_0_0_5.filter.

SOUNDS
  None. The stock filter uses only built-in PlayAlertSound -- there are no
  CustomAlertSound references and therefore no .mp3 files to deploy. If a
  future FilterBlade customization adds CustomAlertSound lines, the referenced
  .mp3 files must be added HERE and deployed alongside the filter (a missing
  sound file is silent, not an error).

DEPLOY
  Copy POE1_3_25.filter into: C:\Users\User\Documents\My Games\Path of Exile\
  (note: NOT "Path of Exile 2"). In-game: Escape -> Options -> UI -> select
  the filter. Re-select to reload after any change.

REFERENCE DATA
  neversink/ -- the 7 stock NeverSink tiers, unmodified, v8.19.3. Read-only;
  used by `npm run update` as the three-way baseline.
