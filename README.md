# callgate

A small web app that manages one shared whitelist of phone numbers for a
voip.ms DID + Grandstream HT801 landline, for both incoming and outgoing
calls, plus a call log. 911 is always allowed outgoing and is not part of
the editable list.

## How it works

- **Incoming**: the DID's default routing is set to reject unmatched calls;
  one voip.ms CallerID Filtering rule per allowed number routes matching
  callers through to the HT801's sub-account. Anyone else gets rejected by
  voip.ms before it ever reaches the house.
- **Outgoing**: the HT801's FXS "Dial Plan" is regenerated from the same
  list (plus 911) and pushed to the device via provisioning. The device
  only dials numbers that match the plan — anything else is rejected by the
  ATA itself, with no dependency on this app being online at the moment of
  the call.
- **callgate's own SQLite database is the source of truth.** Edits save
  locally and return immediately; a background reconciler then makes
  voip.ms and the HT801 match. It runs after edits (debounced, default 30s,
  so rapid edits don't each restart the phone line), every 15 minutes to
  catch drift, and on boot. If voip.ms fails (it is often slow, and
  sometimes down), it retries on its own with backoff (1, 2, 5, 10, then
  every 15 minutes) until it succeeds. The HT801 half is local and never
  waits on voip.ms, and the device is only nudged when the outgoing set
  actually changed.
- **Active hours** (optional, one daily window each for incoming/outgoing):
  outside the window, only numbers flagged "always allowed" still work; 911
  is never affected by this. A per-minute watcher
  (`schedule/watcher.ts`) checks for window transitions and only triggers a
  sync when the effective number set actually changes, so it doesn't poll
  voip.ms or touch the HT801 every minute. The HT801 provisioning endpoint
  also computes the schedule-aware dial plan fresh on every device pull, so
  the device gets the right state even on its own periodic poll, not only
  right after an app-triggered resync.

## One-time setup required before this works for real

Several integration details are **not fully confirmed from documentation**
(voip.ms's own API docs site blocks automated fetches; Grandstream doesn't
publish exact provisioning P-values) and need to be nailed down against the
real account/device. Do these in order:

1. **Whitelist this server's public IP in voip.ms**: Portal → Main Menu →
   SOAP & REST/JSON API → add the homelab's public IP, enable the API, and
   set an API password (not your portal login password).
2. **Confirm `getCallerIDFiltering`/`setCallerIDFiltering` param shapes**:
   call `getCallerIDFiltering` read-only first and inspect the response.
   Make one manual `setCallerIDFiltering` test with a throwaway number,
   re-`get` it to see the exact round-tripped fields, then
   `delCallerIDFiltering` it. Update `server/src/voipms/callerIdFiltering.ts`
   if the real field names differ from the current best-guess
   (`filter`/`routing`/`account:<subaccount>`).
3. **Confirm the DID's default routing mechanism** and that CallerID
   Filtering entries actually take precedence over it, before flipping the
   DID's default to reject-everything.
4. **Confirm `getCDR` param/field names and timestamp timezone** with a
   known date range; adjust `server/src/voipms/cdr.ts` if needed.
5. ~~Find the HT801's Dial Plan P-value~~ - done: **P4200** (FXS Port 1
   Dial Plan on the HT801 V2, taken from the firmware's web UI field map and
   confirmed by reading it back via `/cgi-bin/api.values.get`). Config
   Server Path is P237, Config Upgrade via is P212 (2 = HTTPS), DHCP option
   override is P145.
6. ~~Confirm resync vs. reboot behavior~~ - done: the HT801 V2 does **not**
   re-fetch config on a SIP NOTIFY resync, but does on boot. callgate
   reboots it through its web API (`server/src/ht801/reboot.ts`), only when
   the outgoing number set actually changed.

Steps 2 and 4 are done too: CallerID Filtering and getCDR shapes were
confirmed against the live API on 2026-12-02 (see the comments in
`server/src/voipms/callerIdFiltering.ts` and `server/src/voipms/cdr.ts`).

## Rollout plan (avoid locking the kids out or breaking routing)

1. Deploy with the DID's current routing untouched - CRUD + call log work
   against the real API with zero risk to live calls.
2. Write down the DID's current routing config somewhere safe (e.g. this
   README's bottom section) as a manual fallback.
3. Add one throwaway test number through the app, confirm an unlisted
   number is rejected and the test number connects, *before* flipping the
   DID's default routing to reject-by-default.
4. Flip the DID default only after step 3 passes, then add the kids' real
   contacts.
5. Confirm 911 is always in the dial plan via the unit test in
   `server/src/ht801/dialPlan.test.ts` and/or the HT801's own effective
   dial-plan display - don't place a real test call to 911.
6. Test outgoing: one allowed number dials out, an unlisted number is
   rejected by the ATA itself.
7. Watch the call log's "Allowed?" column for a few days post-cutover.

## Manual fallback

If this app or its sync ever misbehaves, voip.ms routing can be restored by
hand in under a minute: **Portal → DIDs → [the number] → Routing → set back
to `account:575931` (the main account; recorded 2026-12-02, before cutover).**

## voip.ms API whitelist banner

voip.ms only accepts API calls from whitelisted IPs. If the homelab's public
IP changes, every API call starts failing with `ip_not_enabled` (after a
20-40s stall). A checker (`jobs/apiAccessChecker.ts`) runs `getIP` +
`getBalance` every 5 minutes, and every other API call also reports its
outcome. While voip.ms is rejecting the server, the UI shows a red banner
with the current public IP to whitelist. Rules already applied on voip.ms
and the HT801 keep enforcing in the meantime.

## HT801 offline handling

callgate opens a TCP connection to the HT801's web port every minute
(`ht801/deviceProbe.ts`). While it's unreachable the UI shows an "offline"
banner, and outgoing-whitelist changes wait (status "waiting for device")
instead of erroring. The device pulls the current dial plan itself when it
boots; that fetch, when it comes from `HT801_IP`, marks the plan applied, so
callgate doesn't reboot it a second time. A device that just came back is
left alone for 2 minutes so a reboot can't cut into its own boot-time fetch.

## Environment variables

See `server/.env.example` for the full list. Secrets go in the homelab's
`/home/andrew/docker/.env`, never in this repo.

## Deploying

```
ssh 192.168.219.100
git clone https://github.com/avens19/callgate.git /home/andrew/git/callgate
# add the env vars from server/.env.example to /home/andrew/docker/.env
# paste deploy/docker-compose.snippet.yml into /home/andrew/docker/docker-compose.yml
# paste deploy/Caddyfile.snippet into /home/andrew/.caddy/conf/Caddyfile
mkdir -p /home/andrew/.callgate
cd /home/andrew/docker
docker compose up -d --build callgate
docker exec caddy caddy reload --config /etc/caddy/Caddyfile
```
