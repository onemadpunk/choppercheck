# FR24 comparison and saved Choppers App page, 2 December 2026

The user requested a direct FR24 comparison after the morning feed-overlap
check, then supplied a saved Choppers App HTML page and assets. Baseline:
`664508d`. This was a bounded public-UI and read-only feed investigation.
No live code, provider budget, credentials or subscription was changed.

## Selected FR24 comparisons

| Aircraft | FR24 observation | ChopperCheck comparison | Conclusion within this window |
| --- | --- | --- | --- |
| NOR940 / LN-OID / S92 | Terrestrial ADS-B, moving offshore; observed 08:38–08:45 UTC | At 08:39:49, airplanes.live had a roughly 4-second-old position and OpenSky about 31 seconds | Matched during the paired check; FR24 later reported the flight not tracked, and a later ChopperCheck search showed a separate last-seen report |
| ULR91X / G-MCSN / EC75 | At 08:40, 425 ft / 54 kt at 59.60609, 1.52492; at 08:41, 300 ft / 8 kt with changed coordinates; terrestrial ADS-B | Absent from all four regional buffers and direct airplanes.live at 08:40:41; targeted public airplanes.live, adsb.fi and adsb.lol lookups at 08:41:58 parsed no matching record | A displayed low-altitude offshore segment absent from the app inputs; FR24 subsequently showed 0 ft / 0 kt at 08:43, so do not count it as a continuing airborne gap after that |
| NHZ680 / G-NHVV / EC75 | At 08:42, 3,000 ft / 160 kt at 58.29257, 0.25129; explicitly labelled space-based ADS-B | No matching record in the four buffers/direct source at 08:43 | FR24 itself reported Live flight not found at 08:43; timing prevents treating this as a stable confirmed simultaneous gap |
| HKS36H / G-EMEH / EC75 | Terrestrial ADS-B at 08:49, 1,875 ft / 127 kt near 57.46935, -1.41415 | At 08:50:18, freshest direct position about 2 seconds old; FlyItaly, ADSBHub and adsb.fi also fresh, OpenSky older than the live cutoff | Matched; actual ChopperCheck Crew/Flights search subsequently displayed a 3-second-old airplanes.live report |

The [sanitised receipt](2026-12-02-fr24-comparison.json) contains identity,
original feed ages, displayed positions, source labels, subsequent state
changes and hashes of the locally retained inputs. Selected flight links are
recorded there. A further clicked HKS311 marker immediately produced FR24's
Live flight not found message without position details and is excluded from
the airborne comparison.

These are selected examples across a changing approximately twelve-minute
window, not a census or a coverage percentage. FR24's last receiver timestamps
were not verified: the evidence is its visible live UI and changing telemetry,
not a licensed raw feed or proof of the exact receiver. Source labels do not
identify the receiver owner, location or network agreements.

## ULR91X trace

Its displayed position is 82.7 NM from the North Sea query centre, well inside
the 250 NM circle. An offline-only check with a hypothetical fresh EC75 report
at that position passes the production helicopter classifier. No such free-feed
report was observed or injected into the site. The evidence therefore points
to missing input during this segment rather than a demonstrated geographical
or helicopter-type filter defect. It does not prove that every other missing
aircraft has the same cause or that free networks can never cover this area.

The subsequent actual ChopperCheck search with Loaded coverage found neither a
fresh nor a retained ULR91X report. Both the disappearance from live sets and
FR24's later zero-speed/altitude display must be kept separate from any inference
of landing location, operational task or destination.

## User-supplied Choppers App snapshot

The supplied HTML file was last written at 08:42:47 UK time. Its saved DOM
contains 20 aircraft marker labels, five explicitly On ground. It includes
ULR91X labelled **On ground**, and NOR940/HKS36H labelled **Airborne**. Individual
position ages are not preserved in those marker labels; these counts cannot
be compared directly with ChopperCheck's fresh airborne set or used to rank
receiver coverage.

Reading the supplied frontend files, without executing them, establishes:

- `app.js.download` allows public positions up to 12 minutes old.
- `estimated-position.js.download` supports moving estimates up to 11 minutes,
  with an estimated flag. This is a code capability, not proof that every saved
  marker was estimated or that every current position is that old.
- `aberdeen-position-attribution.js.download` credits adsb.lol for ABZ positions.
  The source of the regional server's positions is not established by the
  frontend. No private account configuration was read or backend queried.

ChopperCheck instead has a 45-second live cutoff, at most 10 seconds of movement
prediction, and a separately labelled ten-minute last-seen set. Ground and
longer retained/estimated markers explain some display differences, alongside
the possibility of genuine source-coverage differences. The saved page does
not establish a new free source with better offshore reception.

## Outcome

The comparison documents an upstream display gap for ULR91X's low offshore
segment and successful matches for two other aircraft. Satellite-labelled
FR24 data was observed for NHZ680, but its subsequent loss of tracking limits
that comparison. No change was made to make old positions look fresh or to
claim the missing-helicopter problem is fixed.
