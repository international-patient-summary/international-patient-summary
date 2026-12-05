-- Harden ips_documents_is_document_bundle against SQL NULL CHECK bypass,
-- ensure `bundle` is a JSON object with an array `entry`, and index
-- ips_access_log by timestamp for audit retention queries.
ALTER TABLE ips_documents DROP CONSTRAINT ips_documents_is_document_bundle;
ALTER TABLE ips_documents ADD CONSTRAINT ips_documents_is_document_bundle CHECK (
    jsonb_typeof(bundle) = 'object'
    AND (bundle->>'resourceType') IS NOT DISTINCT FROM 'Bundle'
    AND (bundle->>'type') IS NOT DISTINCT FROM 'document'
    AND (bundle->>'id') IS NOT DISTINCT FROM id::text
    AND jsonb_typeof(bundle->'entry') = 'array'
);

CREATE INDEX ips_access_log_at ON ips_access_log (at);
