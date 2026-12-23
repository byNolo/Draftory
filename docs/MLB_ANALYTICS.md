# MLB gameplay counts and feedback

Use **Give feedback on Discord** in the footer to open [the community](https://bnlo.ca/discord). Players choose what to send there. Draftory never uploads a feedback message.

## Deployment

Verify Workers Free and Analytics Engine availability before deploying the binding in wrangler.mlb.json. The dataset is draftory_mlb_v1. Each draft through its first season takes 11 writes, plus one per repeat simulation or sharing panel open. Monitor account usage against [Cloudflare limits](https://developers.cloudflare.com/analytics/analytics-engine/pricing/). Do not upgrade plans for this feature.

## Weekly review

Run this read-only query in Cloudflare Analytics Engine for the beta account. The sample weight accounts for sampling.

```sql
SELECT blob1 AS action, double1 AS year_played, double2 AS milestone,
       SUM(_sample_interval) AS events
FROM draftory_mlb_v1
WHERE timestamp >= NOW() - INTERVAL '7' DAY
GROUP BY blob1, double1, double2
ORDER BY double1 DESC, blob1, double2
```

- Compare start counts by year. Divide pick 9 by starts for approximate lineup completion. Compare successive pick counts to spot drop-off. Picks measure rounds reached once per draft, including after undo and reload.
- For season rows, milestone is wins. Sum counts at 82+ or 90+ and divide by all season counts. Review repeat separately for additional simulations of the same draft.
- Share counts panel opens, including multiple opens. It cannot confirm a Discord post.

These are event totals. Drafts can cross reporting windows. Restores, multiple tabs, opt-outs, fabricated traffic and delivery failures can skew ratios. There is no unique player or next-day retention measure.

## Privacy

Privacy & analytics in the footer turns reporting off for this browser. Global Privacy Control, Do Not Track or inaccessible storage also suppress reporting. The draft progress number stays local to prevent duplicate milestone counts. No cookies, referrer, draft IDs, player names or message text are sent in the event request. Cloudflare still handles normal network metadata. The Worker writes only the validated event, year and number. No public reports or read credentials are bundled.
