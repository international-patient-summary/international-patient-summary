//! The SQL this service runs. Every query binds its values; none builds SQL from input.

use axa::context::Db;
use serde_json::Value;
use sqlx::{PgConnection, types::Json};
use std::time::Duration;
use uuid::Uuid;

use crate::auth::Caller;

/// The tables this service owns, for `db truncate`.
pub const TABLES: &[&str] = &["ips_documents", "ips_access_log", "ips_access_key"];

/// Keep `id` and `hash` as the one access key, replacing any earlier one.
///
/// # Errors
///
/// A database error.
pub async fn replace_key(pool: &Db, id: &str, hash: &str) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO ips_access_key (id, hash) VALUES ($1, $2) \
         ON CONFLICT (single_row) DO UPDATE SET id = $1, hash = $2, created_at = now()",
    )
    .bind(id)
    .bind(hash)
    .execute(pool)
    .await?;
    Ok(())
}

/// The stored hash of the access key with `id`, if that is the current key.
///
/// # Errors
///
/// A database error.
pub async fn find_key(pool: &Db, id: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar("SELECT hash FROM ips_access_key WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await
}

/// Remove the access key.
///
/// # Errors
///
/// A database error.
pub async fn delete_key(pool: &Db) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM ips_access_key")
        .execute(pool)
        .await?;
    Ok(())
}

/// What a caller did to a document, as the access log records it (S-AUDIT-1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Access {
    /// `POST /fhir/Bundle`.
    Create,
    /// `GET /fhir/Bundle/{id}`, or each document of `GET /fhir/Bundle`.
    Read,
    /// `DELETE /fhir/Bundle/{id}`.
    Delete,
}

impl Access {
    fn as_str(self) -> &'static str {
        match self {
            Self::Create => "create",
            Self::Read => "read",
            Self::Delete => "delete",
        }
    }
}

/// Record that `caller` did `access` to the document `id`, answered with `status`.
/// The caller is the id of the access key, never a name or content; `issuer` stays
/// empty, and is filled only in rows from before the access key.
///
/// # Errors
///
/// A database error: the caller then gets a `500`, and no document (S-AUDIT-1).
pub async fn log_access(
    connection: &mut PgConnection,
    caller: &Caller,
    access: Access,
    id: Uuid,
    status: u16,
) -> Result<(), sqlx::Error> {
    let status = status_column(status)?;
    sqlx::query(
        "INSERT INTO ips_access_log (subject, issuer, action, bundle_id, status) \
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(&caller.key_id)
    .bind(None::<&str>)
    .bind(access.as_str())
    .bind(id)
    .bind(status)
    .execute(connection)
    .await?;
    Ok(())
}

/// `value` for the `jsonb` listing, with null for a number `jsonb` cannot hold (it stops at
/// 131,072 digits before the point and 16,383 after). The document itself keeps the number.
fn listable(value: &Value) -> Value {
    match value {
        Value::Number(number) => {
            let text = number.to_string();
            let exponent = text.split(['e', 'E']).nth(1);
            let fits = text.len() <= 1_000
                && exponent.is_none_or(|e| {
                    e.parse::<i32>()
                        .is_ok_and(|e| (-1_000_i32..=1_000_i32).contains(&e))
                });
            if fits { value.clone() } else { Value::Null }
        }
        Value::Array(items) => items.iter().map(listable).collect(),
        Value::Object(fields) => fields
            .iter()
            .map(|(key, field)| (key.clone(), listable(field)))
            .collect(),
        _ => value.clone(),
    }
}

fn listing_projection(bundle: &Value) -> Value {
    let Some(entries) = bundle.get("entry").and_then(Value::as_array) else {
        return serde_json::json!({ "entry": [] });
    };
    let projected: Vec<Value> = entries
        .iter()
        .enumerate()
        .map(|(index, entry)| project_entry(entry, index == 0))
        .collect();
    listable(&serde_json::json!({ "entry": projected }))
}

fn project_entry(entry: &Value, is_first: bool) -> Value {
    if !entry.is_object() {
        return entry.clone();
    }
    let mut out = serde_json::Map::new();
    if let Some(full_url) = entry.get("fullUrl") {
        out.insert("fullUrl".to_owned(), full_url.clone());
    }
    if let Some(resource) = entry.get("resource") {
        out.insert("resource".to_owned(), project_resource(resource, is_first));
    }
    Value::Object(out)
}

fn project_resource(resource: &Value, is_first: bool) -> Value {
    let Some(obj) = resource.as_object() else {
        return resource.clone();
    };
    let mut out = serde_json::Map::new();
    for key in ["resourceType", "id", "name"] {
        if let Some(val) = obj.get(key) {
            out.insert(key.to_owned(), val.clone());
        }
    }
    if let Some(version_id) = obj.get("meta").and_then(|m| m.get("versionId")) {
        out.insert(
            "meta".to_owned(),
            serde_json::json!({ "versionId": version_id }),
        );
    }
    if is_first {
        for key in ["title", "date"] {
            if let Some(val) = obj.get(key) {
                out.insert(key.to_owned(), val.clone());
            }
        }
        if let Some(reference) = obj.get("subject").and_then(|s| s.get("reference")) {
            out.insert(
                "subject".to_owned(),
                serde_json::json!({ "reference": reference }),
            );
        }
    }
    Value::Object(out)
}

/// Store `bundle` under `id`.
///
/// # Errors
///
/// A database error, including the table's check constraint when `bundle.id` is not `id`.
pub async fn insert(
    connection: &mut PgConnection,
    id: Uuid,
    bundle: &Value,
) -> Result<(), sqlx::Error> {
    let listing = listing_projection(bundle);
    let bundle_json =
        serde_json::to_string(bundle).map_err(|err| sqlx::Error::Encode(Box::new(err)))?;
    sqlx::query("INSERT INTO ips_documents (id, bundle, listing) VALUES ($1, $2::json, $3)")
        .bind(id)
        .bind(bundle_json)
        .bind(Json(listing))
        .execute(connection)
        .await?;
    Ok(())
}

/// The Bundle stored under `id`, if any.
///
/// # Errors
///
/// A database error.
pub async fn find(pool: &Db, id: Uuid) -> Result<Option<Value>, sqlx::Error> {
    let row: Option<String> =
        sqlx::query_scalar("SELECT bundle::text FROM ips_documents WHERE id = $1")
            .bind(id)
            .fetch_optional(pool)
            .await?;
    row.map(|raw| serde_json::from_str(&raw).map_err(|err| sqlx::Error::Decode(Box::new(err))))
        .transpose()
}

/// What a list shows of a stored document (spec S-API-7): its id, its storage time in
/// microseconds since the epoch (for the cursor), the Composition with only `title`,
/// `date` and `subject.reference`, and the subject's entry with only its `name` and
/// `meta.versionId`, if the document holds exactly one entry the reference can mean.
#[derive(Debug)]
pub struct Listed {
    /// The document's id.
    pub id: Uuid,
    /// When it was stored, in microseconds since the epoch.
    pub micros: i64,
    /// The subsetted Composition.
    pub composition: Value,
    /// The subsetted entry of the Composition's subject, if the document holds one.
    pub subject: Option<Value>,
}

/// A row of [`list`]'s query, by column position.
#[derive(sqlx::FromRow)]
struct ListedRow(Uuid, i64, Json<Value>, Option<Json<Value>>);

// Keep the grammar shared by the SQL version, reference and base URL checks.
macro_rules! type_id_pattern {
    () => {
        "[A-Z][A-Za-z]+/[A-Za-z0-9.-]{1,64}"
    };
}

/// Shared `SELECT ... FROM` projection for [`list`], building the subsetted listing in SQL
/// without loading full Bundles (`OFFSET 0` works out each document's reference once, not
/// once for every entry it is compared with), guarding field types/sizes (the byte limits of
/// spec S-API-7, which the viewer's `listingOf` shares), and resolving the Composition's
/// subject by the viewer's rule (its `src/lib/fhir/bundle.ts`): a `Type/id` is a type name and a
/// FHIR id, and a full URL that does not end in one has no base.
macro_rules! list_select {
    ($tail:literal) => {
        concat!(
            "SELECT d.id, (extract(epoch FROM d.created_at) * 1000000)::bigint, \
              jsonb_strip_nulls(jsonb_build_object( \
                'resourceType', 'Composition', \
                'title', CASE WHEN jsonb_typeof(c.resource -> 'title') = 'string' \
                               AND octet_length(c.resource ->> 'title') <= 4096 \
                              THEN c.resource -> 'title' END, \
                'date', CASE WHEN jsonb_typeof(c.resource -> 'date') = 'string' \
                              AND octet_length(c.resource ->> 'date') <= 64 \
                             THEN c.resource -> 'date' END, \
                'subject', CASE WHEN octet_length(c.resource #>> '{subject,reference}') <= 4096 \
                                 THEN jsonb_build_object('reference', c.resource #> '{subject,reference}') END)), \
              s.entry \
            FROM ips_documents d \
            CROSS JOIN LATERAL ( \
              SELECT btrim(CASE WHEN octet_length(d.listing #>> '{entry,0,resource,subject,reference}') <= 4096 \
                                THEN d.listing #>> '{entry,0,resource,subject,reference}' END, \
                           E' \\t\\n\\r\\f\\013\\u0085\\u00a0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000') AS ref \
              OFFSET 0 \
            ) subject \
            CROSS JOIN LATERAL ( \
              SELECT d.listing #> '{entry,0,resource}' AS resource, \
                     subject.ref AS raw, \
                     substring(subject.ref from '(?:^|/)", type_id_pattern!(), "/_history/([^/]+)$') AS version, \
                     regexp_replace(subject.ref, '((?:^|/)", type_id_pattern!(), ")/_history/[^/]+$', '\\1') AS reference, \
                     substring(subject.ref from '(?:^|/)(", type_id_pattern!(), ")(?:/_history/[^/]+)?$') AS type_id, \
                     CASE WHEN (d.listing #>> '{entry,0,fullUrl}') ~* '^https?://' \
                           AND (d.listing #>> '{entry,0,fullUrl}') ~ '/", type_id_pattern!(), "(?:/_history/[^/]+)?$' \
                          THEN regexp_replace(d.listing #>> '{entry,0,fullUrl}', '/[^/]+/[^/]+(?:/_history/[^/]+)?$', '') \
                     END AS base, \
                     subject.ref ~ '^/?", type_id_pattern!(), "(?:/_history/[^/]+)?$' AS is_relative \
              OFFSET 0 \
            ) c \
            LEFT JOIN LATERAL ( \
              SELECT ranked.entry FROM ( \
              SELECT matched.entry, \
                     matched.is_patient, \
                     rank() OVER (ORDER BY matched.tier) AS place, \
                     count(*) OVER (PARTITION BY matched.tier) AS tied \
              FROM ( \
              SELECT CASE WHEN (e #>> '{resource,resourceType}') = 'Patient' THEN \
                       jsonb_strip_nulls(jsonb_build_object( \
                         'fullUrl', CASE WHEN jsonb_typeof(e -> 'fullUrl') = 'string' \
                                          AND octet_length(e ->> 'fullUrl') <= 4096 \
                                         THEN e -> 'fullUrl' END, \
                         'resource', jsonb_build_object( \
                           'resourceType', e #> '{resource,resourceType}', \
                           'id', CASE WHEN jsonb_typeof(e #> '{resource,id}') = 'string' \
                                       AND octet_length(e #>> '{resource,id}') <= 64 \
                                      THEN e #> '{resource,id}' END, \
                           'meta', CASE WHEN jsonb_typeof(e #> '{resource,meta,versionId}') = 'string' \
                                         AND octet_length(e #>> '{resource,meta,versionId}') <= 64 \
                                        THEN jsonb_build_object('versionId', e #> '{resource,meta,versionId}') END, \
                           'name', CASE WHEN jsonb_typeof(e #> '{resource,name}') = 'array' \
                                         AND octet_length((e #> '{resource,name}')::text) <= 8192 \
                                        THEN e #> '{resource,name}' END))) \
                     END AS entry, \
                     (e #>> '{resource,resourceType}') = 'Patient' AS is_patient, \
                     CASE \
                       WHEN e ->> 'fullUrl' = c.raw THEN 0 \
                       WHEN e ->> 'fullUrl' = c.reference THEN 1 \
                       WHEN c.is_relative AND c.base IS NOT NULL AND e ->> 'fullUrl' = c.base || '/' || c.type_id THEN 2 \
                       ELSE 3 \
                     END AS tier \
              FROM jsonb_array_elements( \
                     CASE WHEN jsonb_typeof(d.listing -> 'entry') = 'array' \
                          THEN d.listing -> 'entry' ELSE '[]'::jsonb END \
                   ) AS t(e) \
              WHERE c.raw IS NOT NULL \
                AND c.raw !~ '^#' \
                AND jsonb_typeof(e) = 'object' \
                AND jsonb_typeof(e -> 'resource') = 'object' \
                AND (c.version IS NULL OR (jsonb_typeof(e #> '{resource,meta,versionId}') = 'string' \
                     AND e #>> '{resource,meta,versionId}' = c.version)) \
                AND ( \
                  (jsonb_typeof(e -> 'fullUrl') = 'string' AND ( \
                     e ->> 'fullUrl' = c.raw \
                     OR e ->> 'fullUrl' = c.reference \
                     OR (c.is_relative AND c.base IS NOT NULL AND e ->> 'fullUrl' = c.base || '/' || c.type_id))) \
                OR (c.is_relative AND ( \
                  (jsonb_typeof(e #> '{resource,id}') = 'string' \
                   AND (e #>> '{resource,resourceType}') || '/' || (e #>> '{resource,id}') = c.type_id) \
                  OR (strpos(e ->> 'fullUrl', c.type_id) > 0 \
                      AND substring(e ->> 'fullUrl' from '(?:^|/)(", type_id_pattern!(), ")(?:/_history/[^/]+)?$') = c.type_id)))) \
              ) matched \
              ) ranked \
              WHERE ranked.place = 1 AND ranked.tied = 1 AND ranked.is_patient) s ON true ",
            $tail
        )
    };
}

/// The longest a list query runs: under the request timeout, which answers the caller but
/// leaves the query running.
pub const LIST_TIMEOUT: Duration = Duration::from_secs(30);

/// Stop any statement of `transaction` that runs longer than `limit`.
///
/// # Errors
///
/// A database error.
pub async fn limit_statements(
    transaction: &mut PgConnection,
    limit: Duration,
) -> Result<(), sqlx::Error> {
    sqlx::query("SELECT set_config('statement_timeout', $1, true)")
        .bind(limit.as_millis().to_string())
        .execute(transaction)
        .await?;
    Ok(())
}

/// Up to `limit` stored documents, newest first, continuing after the cursor `after`
/// (storage time in microseconds, id) if there is one. A cursor holds a time, not a row,
/// so a page boundary survives the deletion of the document it ended on. The subset is
/// built in SQL, so a page never loads a whole document.
///
/// First-page and cursor-continuation queries are kept separate so PostgreSQL's generic
/// prepared-statement plan always uses an index seek on `ips_documents_created_at`.
///
/// # Errors
///
/// A database error.
pub async fn list(
    pool: &Db,
    limit: i64,
    after: Option<(i64, Uuid)>,
) -> Result<Vec<Listed>, sqlx::Error> {
    let mut transaction = pool.begin().await?;
    limit_statements(&mut transaction, LIST_TIMEOUT).await?;
    let rows: Vec<ListedRow> = match after {
        None => {
            sqlx::query_as(list_select!("ORDER BY d.created_at DESC, d.id DESC LIMIT $1"))
                .bind(limit)
                .fetch_all(&mut *transaction)
                .await?
        }
        Some((micros, id)) => {
            sqlx::query_as(list_select!(
                "WHERE (d.created_at, d.id) < ('epoch'::timestamptz + $1::bigint * interval '1 microsecond', $2::uuid) \
                 ORDER BY d.created_at DESC, d.id DESC LIMIT $3"
            ))
            .bind(micros)
            .bind(id)
            .bind(limit)
            .fetch_all(&mut *transaction)
            .await?
        }
    };
    transaction.commit().await?;
    Ok(rows
        .into_iter()
        .map(|ListedRow(id, micros, Json(composition), subject)| Listed {
            id,
            micros,
            composition,
            subject: subject.map(|Json(entry)| entry),
        })
        .collect())
}

/// Record that `caller` read each of the documents `ids`, answered with `status`.
///
/// # Errors
///
/// A database error: the caller then gets a `500`, and no list (S-AUDIT-1).
pub async fn log_reads(
    connection: &mut PgConnection,
    caller: &Caller,
    ids: &[Uuid],
    status: u16,
) -> Result<(), sqlx::Error> {
    let status = status_column(status)?;
    sqlx::query(
        "INSERT INTO ips_access_log (subject, issuer, action, bundle_id, status) \
         SELECT $1, $2, 'read', unnest($3::uuid[]), $4",
    )
    .bind(&caller.key_id)
    .bind(None::<&str>)
    .bind(ids)
    .bind(status)
    .execute(connection)
    .await?;
    Ok(())
}

/// Delete the Bundle stored under `id`, answering whether there was one.
///
/// # Errors
///
/// A database error.
pub async fn delete(connection: &mut PgConnection, id: Uuid) -> Result<bool, sqlx::Error> {
    let done = sqlx::query("DELETE FROM ips_documents WHERE id = $1")
        .bind(id)
        .execute(connection)
        .await?;
    Ok(done.rows_affected() > 0)
}

/// The `ips_access_log.status` column is a `smallint`. An HTTP status always fits; one that does not is a defect,
/// so it is refused, not logged as some other value (RCA-P-9, RCA-IN-2).
fn status_column(status: u16) -> Result<i16, sqlx::Error> {
    i16::try_from(status)
        .map_err(|_| sqlx::Error::Protocol("ips_access_log.status: does not fit a smallint".into()))
}

#[cfg(test)]
mod tests {
    use super::{listable, status_column};

    #[test]
    fn listing_bounds_exponents_without_signed_overflow() {
        for exponent in [
            i32::MIN,
            -1_001_i32,
            -1_000_i32,
            1_000_i32,
            1_001_i32,
            i32::MAX,
        ] {
            let number = serde_json::from_str(&format!("1e{exponent}")).expect("valid number");
            assert_eq!(
                listable(&number).is_null(),
                !(-1_000_i32..=1_000_i32).contains(&exponent)
            );
        }
    }

    #[test]
    fn a_status_that_fits_the_column_is_kept_and_one_that_does_not_is_refused() {
        assert_eq!(status_column(200).expect("fits"), 200);
        assert_eq!(status_column(599).expect("fits"), 599);
        assert_eq!(
            status_column(i16::MAX.unsigned_abs()).expect("the largest"),
            i16::MAX
        );
        let error = status_column(i16::MAX.unsigned_abs() + 1).expect_err("one past the largest");
        assert!(error.to_string().contains("ips_access_log.status"));
        assert!(status_column(u16::MAX).is_err());
    }
}
