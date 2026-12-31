import type { SqlClient } from '../database.js';
import { ContentValidationError } from './content.policy.js';

/** Shared by placement creation/display and by enquiries about that placement. */
export async function requireDifferentServiceAreas(client: SqlClient, offeringId: string, postPlaceId: string) {
  const valid = await client.query<{ total: string; approved: string; post_approved: boolean }>(
    `SELECT count(*)::text AS total,count(*) FILTER(WHERE p.status='approved' AND p.is_fine)::text AS approved,
      EXISTS(SELECT 1 FROM places post_place WHERE post_place.id=$2 AND post_place.status='approved' AND post_place.is_fine) AS post_approved
     FROM offering_areas oa JOIN places p ON p.id=oa.place_id WHERE oa.offering_id=$1`, [offeringId, postPlaceId],
  );
  const row = valid.rows[0];
  if (!row?.post_approved || Number(row.total) === 0 || row.total !== row.approved) throw new ContentValidationError('The post and every service operating area need approved fine localities.');
  const overlap = await client.query<{ overlaps: boolean }>(
    `WITH RECURSIVE ancestors AS (
       SELECT p.id AS origin,p.id,p.parent_id,ARRAY[p.id] AS path FROM places p
       JOIN (SELECT $2::uuid AS id UNION SELECT place_id FROM offering_areas WHERE offering_id=$1) start ON start.id=p.id
       UNION ALL
       SELECT a.origin,p.id,p.parent_id,a.path || p.id FROM ancestors a JOIN places p ON p.id=a.parent_id
       WHERE NOT p.id=ANY(a.path) AND array_length(a.path,1)<64
     ) SELECT EXISTS(SELECT 1 FROM ancestors a WHERE
       (a.origin=$2 AND a.id IN (SELECT place_id FROM offering_areas WHERE offering_id=$1)) OR
       (a.id=$2 AND a.origin IN (SELECT place_id FROM offering_areas WHERE offering_id=$1))) AS overlaps`, [offeringId, postPlaceId],
  );
  if (overlap.rows[0]?.overlaps) throw new ContentValidationError('This service covers the area of the post, so it needs Max or Ultra to stand here.');
}

/**
 * The same rule for many services at once, for reading: the pairs that would be refused now, as "offering:place".
 * One read for a whole page of posts (M-111).
 */
export async function sameServiceAreas(client: Pick<SqlClient, 'query'>, pairs: { offeringId: string; placeId: string }[]): Promise<Set<string>> {
  if (!pairs.length) return new Set();
  const { rows } = await client.query<{ offering_id: string; place_id: string }>(
    `WITH RECURSIVE pairs AS (SELECT DISTINCT * FROM unnest($1::uuid[],$2::uuid[]) AS t(offering_id,place_id)),
     ancestors AS (
       SELECT p.id AS origin,p.id,p.parent_id,ARRAY[p.id] AS path FROM places p
       -- One set joined by id, never "in this list or in that one", which reads every place there is.
       JOIN (SELECT unnest($2::uuid[]) AS id UNION SELECT place_id FROM offering_areas WHERE offering_id=ANY($1::uuid[])) start ON start.id=p.id
       UNION ALL
       SELECT a.origin,p.id,p.parent_id,a.path || p.id FROM ancestors a JOIN places p ON p.id=a.parent_id
       WHERE NOT p.id=ANY(a.path) AND array_length(a.path,1)<64
     ) SELECT t.offering_id,t.place_id FROM pairs t WHERE
       NOT EXISTS(SELECT 1 FROM places w WHERE w.id=t.place_id AND w.status='approved' AND w.is_fine)
       OR NOT EXISTS(SELECT 1 FROM offering_areas oa WHERE oa.offering_id=t.offering_id)
       OR EXISTS(SELECT 1 FROM offering_areas oa JOIN places w ON w.id=oa.place_id WHERE oa.offering_id=t.offering_id AND NOT (w.status='approved' AND w.is_fine))
       OR EXISTS(SELECT 1 FROM offering_areas oa JOIN ancestors a ON (a.origin=t.place_id AND a.id=oa.place_id) OR (a.origin=oa.place_id AND a.id=t.place_id)
         WHERE oa.offering_id=t.offering_id)`, [pairs.map((pair) => pair.offeringId), pairs.map((pair) => pair.placeId)]);
  return new Set(rows.map((row) => row.offering_id + ':' + row.place_id));
}
