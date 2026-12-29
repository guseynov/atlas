-- Older mirrors can contain raw events without any source relations.
BEGIN;
CREATE TEMP TABLE recovered_links ON COMMIT DROP AS
SELECT e.id AS event_id, item->>'id' AS provider,
       array_agg(btrim(item->>'url') ORDER BY pos) AS urls
FROM "Event" e
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(e.raw->'sources') = 'array'
       THEN e.raw->'sources' ELSE '[]'::jsonb END
) WITH ORDINALITY AS source(item, pos)
LEFT JOIN "EventSource" es ON es."eventId" = e.id AND es."sourceId" = item->>'id'
WHERE es."eventId" IS NULL AND length(item->>'id') > 0
  AND btrim(item->>'url') ~* '^https?://[^[:space:]]+'
GROUP BY e.id, item->>'id';

INSERT INTO "Source" ("id") SELECT DISTINCT provider FROM recovered_links
ON CONFLICT DO NOTHING;

INSERT INTO "EventSource" ("eventId", "sourceId", "urls")
SELECT event_id, provider, urls FROM recovered_links
ON CONFLICT DO NOTHING;
COMMIT;
