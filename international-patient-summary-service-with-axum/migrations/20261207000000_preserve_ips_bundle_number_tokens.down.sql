ALTER TABLE ips_documents DROP CONSTRAINT ips_documents_is_document_bundle;
ALTER TABLE ips_documents DROP COLUMN listing;
ALTER TABLE ips_documents ALTER COLUMN bundle TYPE jsonb USING bundle::jsonb;
ALTER TABLE ips_documents ADD CONSTRAINT ips_documents_is_document_bundle CHECK (
    jsonb_typeof(bundle) = 'object'
    AND (bundle->>'resourceType') IS NOT DISTINCT FROM 'Bundle'
    AND (bundle->>'type') IS NOT DISTINCT FROM 'document'
    AND (bundle->>'id') IS NOT DISTINCT FROM id::text
    AND jsonb_typeof(bundle->'entry') IS NOT DISTINCT FROM 'array'
);
