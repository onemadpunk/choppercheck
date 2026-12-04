# Aircraft identity and photo gap investigation, 4 December 2026

Read-only investigation against main `f634b66`. No application changes or
deployment are included in this report. The user asked how to fill the
missing profile/photo for GXSAS, hex 4082A1, seen in their screenshots.

## Current evidence

- Airplanes.live's targeted hex response supplied fresh position/telemetry
  and category A7, but no `r`, `t` or `ownOp`. This identifies a helicopter
  category without establishing its model, owner or mission.
- ADSBDB aircraft lookups by hex and registration returned HTTP 404; its
  callsign route lookup also returned 404.
- Planespotters' hex lookup returned HTTP 200 with an empty photos array.
  Registration requests with and without a hyphen returned HTTP 403 from
  the checking client; this is not proof that no photograph exists.
- Airport-Data's documented canonical aircraft-info, hex-thumbnail and
  registration-thumbnail endpoints returned HTTP 404 for this aircraft.
- The current tar1090-db `40.js` block and original Mictronics weekly
  `indexedDB_old.zip` export both lacked 4082A1. Adding either alone would
  therefore not fix this specific aircraft. No full dataset was saved.
- The user's FR24 screenshot and original photographer's
  [JetPhotos page](https://www.jetphotos.com/photo/12224114) identify G-XSAS
  as an Airbus H145 operated by Gama Aviation, serial 21419. The screenshot
  gives EC45, hex 4082A1 and Scottish Air Ambulance branding. Other web
  sources disagree about nearby hex assignments, so do not infer identities
  by registration sequence or neighbouring hex codes.
- FR24's screenshot also leaves the destination unavailable. Neither the
  profile nor a photograph establishes this flight's mission/destination.

## Free-source findings

- [Mictronics aircraft-database](https://github.com/Mictronics/aircraft-database)
  explicitly publishes weekly exports under ODC-By. A credited periodically
  updated local copy is a viable base for aircraft identities, with coverage
  gaps and its dated provenance retained. Its licence is not a photo licence.
- [HexDB's current terms](https://hexdb.io/terms) require a paid yearly plan
  for public-facing applications, even free websites. It is not a free
  ChopperCheck production option; no plan, key or API use was initiated.
- [CAA G-INFO guidance](https://www.caa.co.uk/aircraft-register/g-info/guidance-on-using-g-info/)
  describes web searches as read-only and directs downloads to its other
  services. The [download product](https://www.caa.co.uk/Aircraft-register/G-INFO/G-INFO-Forms-and-Fees/)
  is paid/licensed, so it is not a free bulk replacement. Individual manual
  checks are distinct from copying/re-publishing its database.
- [OpenSky's aircraft database page](https://opensky-network.org/data/aircraft)
  says its existing dataset is out of date; it is not a verified solution
  for this newer aircraft. The disabled OpenSky position API is unchanged.
- [Airport-Data documents](https://airport-data.com/api/doc/) separate
  aircraft-info and thumbnail endpoints, but the targeted tests above did
  not identify this aircraft or supply a picture.
- The JetPhotos page names the photographer and says to contact them for
  terms of use. A public image and photographer credit alone do not establish
  permission to copy/display it. No photo was downloaded or republished and
  no permission email or third-party correction was sent.

## Proposed implementation (not yet built)

1. Use one periodically refreshed, attributed identity directory shared by
   all visitors, keyed by exact aircraft hex. Store reference source/check
   date separately from position observations. Fill missing identity fields
   without renewing positions or overriding conflicting fresh feed identity.
2. Maintain a small checked-correction layer for locally relevant aircraft
   missing from the base, beginning with G-XSAS after validating its exact
   identity. Do not treat a registration-shaped callsign alone as proof.
3. Repair the existing dossier pipeline: `FlightDossierPanel.tsx` currently
   reads ADSBDB manufacturer/model/owner but does not retain its documented
   `registration` and `icao_type`. Photo lookup runs concurrently using only
   the feed registration, so a registration learned from the metadata task
   cannot trigger its registration-photo fallback. Resolve identity first,
   use the returned fields, then request the matching photo as needed.
4. Keep permitted thumbnails linked/credited under their provider rules.
   Where no permitted image is returned, show an explicit photo-unavailable
   state or a source link, not a photograph of a different aircraft. A
   photographer contribution or free permission can fill an individual gap.
5. Use A7 for an honest "Helicopter — model unavailable" fallback rather than
   the unhelpful generic "Tracked Aircraft / ACFT" label. Keep departure,
   destination, assignment and mission unknown unless separately supported.

The investigation establishes a feasible free identity improvement, not an
automatic complete catalogue or a verified free photo for G-XSAS.
