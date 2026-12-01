# OpenSky agreement request — conditional feeder permission received

**Sent on 1 December 2026, following the user's explicit request.** Gmail's compose-only view confirmed **Message sent**; that result was recorded at 12:15 UTC. No inbox was read. Destination published in OpenSky's [terms](https://opensky-network.org/about/terms-of-use): contact@opensky-network.org.

**A conditional permission response was supplied by the user on 1 December 2026.** OpenSky's acknowledgement states that a purely personal, non-commercial public website may integrate the API while its owner feeds OpenSky, within the API credit limits. Its conditions exclude a commercial entity, subscriptions, donations, advertisements or other payments. It states that no additional written confirmation will be provided for qualifying feeders and that cloud servers will not be whitelisted. The user explicitly confirmed eligibility, and the feeder is now linked to the correct account with **Online / Approved** status. An authenticated API test succeeded from the Pi. The subsequent [shared integration](audits/2026-12-01-supplemental-buffer.md) is now released; [live evidence](audits/2026-12-01-supplemental-release.json) records its source health and standard credit pacing. Do not keep waiting for another permission email once the stated conditions are actually met; do not treat this response as unconditional permission or unlimited access.

The user authorised API credential creation and private storage on the Pi. One broad regional query returned 1,022 states and `X-Rate-Limit-Remaining: 3996`, matching the initial standard 4,000-credit allowance. Do not assume the 8,000-credit feeder enhancement has activated. The [access receipt](audits/2026-12-01-feeder-access.json) and [handover](HANDOVER.md#additional-feed-access-1-december-2026) record the setup without receiver identifiers or credentials.

The existing filename is retained so earlier documentation links continue working. The text below records the request; the sent message was signed Steven and used “The website screen” in the final paragraph.

Current [feeder guidance](https://opensky-network.org/feed) describes the enhanced 8,000-credit daily allowance after a receiver exceeds 30% uptime in the current month and the entitlement recalculation takes effect. The [REST API documentation](https://openskynetwork.github.io/opensky-api/rest.html) specifies 4,000 daily credits for standard users, 8,000 for active feeders, and up to four credits per broad-area state query. Actual allowance must be checked; website refresh frequency is separate from this supplementary source's collection cadence. Existing cloud endpoints may be blocked, so collection from the receiver's network is the intended design for evaluation. No extra account or cloud-whitelisting request is needed to bypass limits.

Subject: Permission and no-cost access enquiry for ChopperCheck helicopter tracking

Hello OpenSky team,

I maintain ChopperCheck (https://choppercheck.com), a public offshore helicopter tracking and weather-outlook website used by offshore workers. It covers UK and Norwegian waters, including West of Shetland. The site is free to use. Its purpose includes crew travel information and situational awareness; radar tracks do not establish a confirmed destination or landing clearance.

A bounded coverage check on 30 November 2026 found a fresh HKS977 / LN-OQC position in OpenSky while several other community networks lacked a fresh position. I would like to explore adding OpenSky as a supplementary source, with attribution, original timestamps and shared server-side caching. Visitors would read the shared buffer rather than each polling your API.

Your current terms say that live REST integration needs a prior written agreement. Could you advise whether you can authorise this use at no cost, and what polling, geographic scope, display, redistribution and retention conditions would apply? I am willing to contribute data from an existing ADS-B receiver if that is useful. Please also confirm the appropriate account/API entitlement and credit allowance for the authorised use.

I would agree a collection interval and request area with you before enabling the integration. The website's screen can refresh independently of how often a supplementary source is collected. No operational OpenSky integration is enabled at present.

Thank you.
