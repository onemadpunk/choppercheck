# adsb.fi morning coverage comparison, 2 December 2026

The user requested a daytime comparison after the overnight checks proved only
that the new source worked. Baseline: main `05c9bbf`. No live configuration,
provider budget, subscription, application code or Pi access was changed.

## Result

In three matched morning samples, adsb.fi added **zero fresh helicopters** and
**zero fresher helicopter positions** to the existing full pool. The direct
browser airplanes.live path was included; omitting it would overstate the
new source's contribution. This is a limited observation, not a claim that
adsb.fi can never add coverage or that the Flightradar24 gap is resolved.

| UTC sample | Fresh helicopters with adsb.fi | Without adsb.fi | adsb.fi fresh helicopters | Additional / fresher |
| --- | ---: | ---: | ---: | --- |
| 08:06:27 | 18 | 18 | 0 | 0 / 0 |
| 08:07:57 | 18 | 18 | 15 | 0 / 0 |
| 08:08:59 | 19 | 19 | 14 | 0 / 0 |

An additional offline pass removed airplanes.live from the same captured data
to evaluate the shared-buffer fallback when that browser path is unavailable:

| UTC sample | Shared feeds with adsb.fi | Shared feeds without adsb.fi | Restored helicopter reports |
| --- | ---: | ---: | --- |
| 08:06:27 | 14 | 14 | None |
| 08:07:57 | 16 | 14 | GPJCN and OOKST |
| 08:08:59 | 19 | 16 | HKS251, NOR781 and GPJCN |

HKS251 / LN-OQH and NOR781 / LN-OIG are S-92s with CHC/Bristow callsign
identification. The restored reports were approximately 34–42 seconds old,
near the unchanged live cutoff. This demonstrates incremental backup positions
in those captured sets, subject to that freshness window. All actual direct
requests succeeded; an airplanes.live outage was **not** observed. Do not
present this conditional result as extra helicopters in the working full pool,
or claim that every restored helicopter had an offshore mission.

Each sample contained 12 helicopters with offshore operator/type identifiers,
including Bristow, CHC, NHV and OHS examples. These identifiers do not confirm
flight purpose or destination. The North Sea circle contained 11 fresh
helicopters in each sample; the Norway-central circle contained none. The
southern Norway coast also falls within the North Sea circle. Regional counts
overlap and must not be added together.

## Method and freshness

Each sample sequentially requested the four existing regional buffers and the
same four airplanes.live circle endpoints used by the browser, with at least
1.1 seconds between direct requests. Three health reads checked upload/source
status. No extra adsb.fi snapshot request was made; its existing Pi collector
continued on its authorised 30-second schedule.

The exact captured data were evaluated with the production `normalizeTraffic`,
`classifyLiveAircraft` and `keepIdentity` functions at a common timestamp per
sample. Independent with/without-adsb.fi passes reset identity state, pool
original observation times and apply the unchanged 45-second live cutoff.
No prior 20-minute browser identity memory is assumed. The
[sanitised evidence](2026-12-02-adsbfi-daytime.json) preserves per-source,
per-region, helicopter and health details; full raw answers remain in ignored
local scratch files, with hashes in the receipt.

The adsb.fi source reported healthy collection/upload status in all three
samples. Its collection ages were approximately 48.7, 34.7 and 41.9 seconds.
In the first sample, every adsb.fi position was beyond the live cutoff. In the
other samples, its fresh helicopters were already available at least as
recently elsewhere. This is an observed freshness limitation; health status
alone is not evidence of live aircraft. No timestamps or expiry limits were
altered to make older data look live.

## Actual website and limits

A subsequent actual Crew/Flights check with Loaded coverage displayed 11
fresh reports in the browser's current North Sea area, including Bristow, CHC,
OHS and NHV aircraft, plus three separately labelled last-seen reports. This
was a different time and narrower loaded area than the four-region diagnostic
union. BHL78C was shown from OpenSky; other examples used airplanes.live. It
does not change the paired adsb.fi result.

The window was approximately two and a half minutes in the early morning,
with active helicopter traffic. It is not a full-day or peak-flight study.
No simultaneous FR24 example was checked, so it cannot quantify the number of
helicopters FR24 currently shows that ChopperCheck misses. It provides no
evidence to promise complete offshore reception or FR24 parity. It demonstrates
some backup value when the direct browser source is excluded.
