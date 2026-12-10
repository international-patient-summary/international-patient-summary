-- Store full Bundles as `json` so PostgreSQL keeps the exact number tokens
-- written by the client (including exponents such as `1.20e3` and extreme
-- values such as `1e-21`), alongside a parsed `jsonb` `listing` projection
-- for `GET /fhir/Bundle`. Tokens normalized by older `jsonb` rows cannot be
-- reconstructed from the stored value alone.
ALTER TABLE ips_documents DROP CONSTRAINT ips_documents_is_document_bundle;

ALTER TABLE ips_documents ADD COLUMN listing jsonb;

UPDATE ips_documents
SET listing = jsonb_build_object(
    'entry',
    COALESCE((
        SELECT jsonb_agg(
            CASE
                WHEN jsonb_typeof(e) <> 'object' THEN e
                ELSE jsonb_strip_nulls(jsonb_build_object(
                    'fullUrl', e -> 'fullUrl',
                    'resource', CASE
                        WHEN jsonb_typeof(e -> 'resource') <> 'object' THEN e -> 'resource'
                        ELSE jsonb_strip_nulls(jsonb_build_object(
                            'resourceType', e #> '{resource,resourceType}',
                            'id', e #> '{resource,id}',
                            'meta', CASE
                                WHEN (e #> '{resource,meta,versionId}') IS NOT NULL
                                THEN jsonb_build_object('versionId', e #> '{resource,meta,versionId}')
                            END,
                            'name', e #> '{resource,name}',
                            'title', CASE WHEN at = 1 THEN e #> '{resource,title}' END,
                            'date', CASE WHEN at = 1 THEN e #> '{resource,date}' END,
                            'subject', CASE
                                WHEN at = 1 AND (e #> '{resource,subject,reference}') IS NOT NULL
                                THEN jsonb_build_object('reference', e #> '{resource,subject,reference}')
                            END
                        ))
                    END
                ))
            END
            ORDER BY at
        )
        FROM jsonb_array_elements(bundle -> 'entry') WITH ORDINALITY AS t(e, at)
    ), '[]'::jsonb)
);

ALTER TABLE ips_documents ALTER COLUMN listing SET NOT NULL;
ALTER TABLE ips_documents ALTER COLUMN bundle TYPE json USING bundle::text::json;

ALTER TABLE ips_documents ADD CONSTRAINT ips_documents_is_document_bundle CHECK (
    json_typeof(bundle) = 'object'
    AND (bundle->>'resourceType') IS NOT DISTINCT FROM 'Bundle'
    AND (bundle->>'type') IS NOT DISTINCT FROM 'document'
    AND (bundle->>'id') IS NOT DISTINCT FROM id::text
    AND json_typeof(bundle->'entry') IS NOT DISTINCT FROM 'array'
    AND jsonb_typeof(listing) = 'object'
    AND jsonb_typeof(listing->'entry') IS NOT DISTINCT FROM 'array'
);
