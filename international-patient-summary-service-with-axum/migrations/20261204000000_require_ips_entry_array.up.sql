-- A missing `entry` made the predicate of 20261130000000 SQL NULL, which a CHECK
-- accepts (spec §3). This fails, changing nothing, while such a row exists: find them
-- with  SELECT id FROM ips_documents WHERE jsonb_typeof(bundle->'entry') IS DISTINCT FROM 'array';
-- The service never wrote one, so restore it from its source or delete it.
ALTER TABLE ips_documents DROP CONSTRAINT ips_documents_is_document_bundle;
ALTER TABLE ips_documents ADD CONSTRAINT ips_documents_is_document_bundle CHECK (
    jsonb_typeof(bundle) = 'object'
    AND (bundle->>'resourceType') IS NOT DISTINCT FROM 'Bundle'
    AND (bundle->>'type') IS NOT DISTINCT FROM 'document'
    AND (bundle->>'id') IS NOT DISTINCT FROM id::text
    AND jsonb_typeof(bundle->'entry') IS NOT DISTINCT FROM 'array'
);
