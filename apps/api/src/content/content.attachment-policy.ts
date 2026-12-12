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
       WHERE p.id=$2 OR p.id IN (SELECT place_id FROM offering_areas WHERE offering_id=$1)
       UNION ALL
       SELECT a.origin,p.id,p.parent_id,a.path || p.id FROM ancestors a JOIN places p ON p.id=a.parent_id
       WHERE NOT p.id=ANY(a.path) AND array_length(a.path,1)<64
     ) SELECT EXISTS(SELECT 1 FROM ancestors a WHERE
       (a.origin=$2 AND a.id IN (SELECT place_id FROM offering_areas WHERE offering_id=$1)) OR
       (a.id=$2 AND a.origin IN (SELECT place_id FROM offering_areas WHERE offering_id=$1))) AS overlaps`, [offeringId, postPlaceId],
  );
  if (overlap.rows[0]?.overlaps) throw new ContentValidationError('This service covers the post’s locality. Same-area third-party attachments require Max or Ultra.');
}
