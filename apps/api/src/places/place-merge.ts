import type { SqlClient } from '../database.js';

/**
 * Moves everything that uses one place onto another and marks the first one merged
 * (M-088 review merges, and staff merging two approved duplicates). The merged place keeps its row,
 * pointing at the place that replaced it, so history and links still resolve. Its source mappings
 * move too, so the weekly import updates the kept place instead of adding the duplicate back,
 * and its names become other names for the kept place, so searches for them still find something.
 */
export async function mergePlaceInto(client: SqlClient, from: string, to: string) {
  await client.query('UPDATE posts SET place_id=$2 WHERE place_id=$1', [from, to]);
  await client.query('UPDATE post_drafts SET place_id=$2 WHERE place_id=$1', [from, to]);
  await client.query('UPDATE content_offerings SET place_id=$2 WHERE place_id=$1', [from, to]);
  await client.query('DELETE FROM offering_areas a WHERE a.place_id=$1 AND EXISTS (SELECT 1 FROM offering_areas b WHERE b.offering_id=a.offering_id AND b.place_id=$2)', [from, to]);
  await client.query('UPDATE offering_areas SET place_id=$2 WHERE place_id=$1', [from, to]);
  const optional = await client.query<{ campaigns: string | null; sponsorships: string | null; sources: string | null }>(
    "SELECT to_regclass('public.promotion_campaigns')::text AS campaigns, to_regclass('public.ad_sponsorships')::text AS sponsorships, to_regclass('public.place_sources')::text AS sources");
  if (optional.rows[0]?.campaigns) await client.query('UPDATE promotion_campaigns SET place_id=$2 WHERE place_id=$1', [from, to]);
  if (optional.rows[0]?.sponsorships) await client.query('UPDATE ad_sponsorships SET place_id=$2 WHERE place_id=$1', [from, to]);
  if (optional.rows[0]?.sources) await client.query('UPDATE place_sources SET place_id=$2,updated_at=now() WHERE place_id=$1', [from, to]);
  await client.query('UPDATE places SET parent_id=$2 WHERE parent_id=$1 AND id<>$2', [from, to]);
  await client.query(
    `UPDATE places t SET updated_at=now(),aliases=coalesce(t.aliases,'{}') || ARRAY(
       SELECT word FROM (
         SELECT DISTINCT ON (lower(word)) word, n FROM places f, unnest(array_prepend(f.name,f.aliases)) WITH ORDINALITY AS named(word,n)
         WHERE f.id=$1 AND lower(word)<>lower(t.name) AND NOT EXISTS (SELECT 1 FROM unnest(t.aliases) AS has WHERE lower(has)=lower(word))
         ORDER BY lower(word), n) once ORDER BY n)
     WHERE t.id=$2`, [from, to]);
  await client.query("UPDATE places SET status='merged',replaced_by_id=$2,updated_at=now() WHERE id=$1", [from, to]);
  // Places joined to it earlier follow, so one step always leads to the place in use.
  await client.query('UPDATE places SET replaced_by_id=$2,updated_at=now() WHERE replaced_by_id=$1 AND id<>$2', [from, to]);
}
