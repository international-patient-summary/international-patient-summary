DROP INDEX ips_access_log_at;

ALTER TABLE ips_documents DROP CONSTRAINT ips_documents_is_document_bundle;
ALTER TABLE ips_documents ADD CONSTRAINT ips_documents_is_document_bundle CHECK (
    bundle->>'resourceType' = 'Bundle'
    AND bundle->>'type' = 'document'
    AND bundle->>'id' = id::text
);
