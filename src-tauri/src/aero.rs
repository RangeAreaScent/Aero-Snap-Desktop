// Aero Snap — SQLite query layer.
//
// Authoritative shape for the React types in `src/types.ts`. Mirrors
// the iOS `AeroRepository.swift` so the two ports speak the same row
// schema to the same bundled SQLite.

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

// ===================== Row types =====================

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ADSummary {
    pub ad_number: String,
    pub ad_year: i64,
    pub title: String,
    pub effective_date: Option<String>,
    pub ata_chapter: Option<String>,
    pub is_emergency: bool,
    pub summary: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ADDetail {
    pub summary: ADSummary,
    pub body: String,           // empty string when full text is not bundled
    pub cfr_amendment: Option<String>,
    pub federal_register_id: Option<String>,
    pub compliance_time: Option<String>,
    pub supersedes: Option<String>,
    pub superseded_by: Option<String>,
    pub pdf_url: Option<String>,
    pub fr_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ADApplicability {
    pub ad_number: String,
    pub manufacturer: String,
    pub model: String,
    pub model_series: Option<String>,
    pub serial_range_start: Option<String>,
    pub serial_range_end: Option<String>,
    pub part_type: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FARSection {
    pub id: String,
    pub part_number: String,
    pub section_number: String,
    pub subpart: Option<String>,
    pub heading: String,
    pub body: String,
    pub citation: String,
    pub last_amended: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TCDSummary {
    pub tcds_number: String,
    pub category: String,
    pub manufacturer: String,
    pub models: String,
    pub issue_date: Option<String>,
    pub last_revision: Option<String>,
    pub specifications: String,
    pub pdf_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ACEntry {
    pub ac_number: String,
    pub title: String,
    pub issue_date: Option<String>,
    pub related_far: Option<String>,
    pub pdf_url: String,
}

// ===================== Row readers =====================

fn read_ad_summary(row: &Row<'_>) -> rusqlite::Result<ADSummary> {
    Ok(ADSummary {
        ad_number: row.get(0)?,
        ad_year: row.get(1)?,
        title: row.get(2)?,
        effective_date: row.get(3)?,
        ata_chapter: row.get(4)?,
        is_emergency: row.get::<_, i64>(5)? != 0,
        summary: row.get(6)?,
    })
}

const AD_SUMMARY_COLS: &str =
    "ad_number, ad_year, title, effective_date, ata_chapter, is_emergency, summary";

// ===================== Searches =====================

pub fn search_ad_by_number(
    db_path: &Path,
    prefix: &str,
    limit: usize,
) -> Result<Vec<ADSummary>, String> {
    let conn = open(db_path)?;
    let sql = format!(
        "SELECT {AD_SUMMARY_COLS} FROM airworthiness_directives \
         WHERE ad_number LIKE ?1 \
         ORDER BY effective_date DESC NULLS LAST \
         LIMIT ?2"
    );
    // AD numbers are stored as YYYY-MM-SS (e.g. "2024-07-05"). If the user
    // omits the zero-pad on the sequence part ("2024-7") we normalise each
    // dash-separated segment to 2 digits so "2024-7" → "2024-07%".
    // Segments already ≥ 2 chars (incl. revision suffixes like "R1") are
    // kept verbatim.
    let normalised = prefix
        .split('-')
        .enumerate()
        .map(|(i, seg)| {
            // Year segment (index 0) — never zero-pad (4 digits already).
            if i == 0 || seg.len() != 1 { seg.to_string() }
            else { format!("0{}", seg) }
        })
        .collect::<Vec<_>>()
        .join("-");
    let needle = format!("{}%", normalised);
    let mut stmt = conn.prepare(&sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![needle, limit as i64], read_ad_summary)
        .map_err(stringify)?;
    collect(rows)
}

pub fn search_ad_by_make_model(
    db_path: &Path,
    query: &str,
    limit: usize,
) -> Result<Vec<ADSummary>, String> {
    let conn = open(db_path)?;
    // For each whitespace-separated token we build a LIKE needle.
    // Additionally we strip a leading "C" or "C-" from model designators
    // (e.g. "C172" → also search "172", "C-172" → "172") because the FAA
    // applicability table stores plain numeric designators for Cessna models.
    // The extra alias search is OR'd with the original so it never loses results.
    let raw_tokens: Vec<String> = query
        .split_whitespace()
        .filter(|t| !t.is_empty())
        .map(|t| t.to_lowercase())
        .collect();
    if raw_tokens.is_empty() {
        return Ok(vec![]);
    }

    // Build per-token aliases. Each token may match manufacturer OR model;
    // tokens that look like Cessna model designators also match without the
    // leading "c" (e.g. "c172" → additionally try "172").
    let mut clause_parts: Vec<String> = Vec::new();
    let mut binds: Vec<rusqlite::types::Value> = Vec::new();
    for tok in &raw_tokens {
        let needle = format!("%{}%", tok);
        // Alternate: strip leading 'c' or 'c-' for Cessna-style designators.
        let alt: Option<String> = {
            let stripped = tok.strip_prefix("c-").or_else(|| {
                if tok.starts_with('c') && tok.len() > 1
                    && tok.chars().nth(1).map(|c| c.is_ascii_digit()).unwrap_or(false)
                {
                    Some(&tok[1..])
                } else {
                    None
                }
            });
            stripped.map(|s| format!("%{}%", s))
        };
        if let Some(ref a) = alt {
            clause_parts.push(
                "(LOWER(a.manufacturer) LIKE ? OR LOWER(a.model) LIKE ? OR LOWER(a.model) LIKE ?)".to_string()
            );
            binds.push(needle.clone().into());
            binds.push(needle.into());
            binds.push(a.clone().into());
        } else {
            clause_parts.push(
                "(LOWER(a.manufacturer) LIKE ? OR LOWER(a.model) LIKE ?)".to_string()
            );
            binds.push(needle.clone().into());
            binds.push(needle.into());
        }
    }
    let clause = clause_parts.join(" AND ");
    let sql = format!(
        "SELECT DISTINCT ad.ad_number, ad.ad_year, ad.title, ad.effective_date, \
                         ad.ata_chapter, ad.is_emergency, ad.summary \
         FROM ad_applicability a \
         JOIN airworthiness_directives ad USING (ad_number) \
         WHERE {clause} \
         ORDER BY ad.effective_date DESC NULLS LAST \
         LIMIT ?"
    );
    binds.push((limit as i64).into());
    let mut stmt = conn.prepare(&sql).map_err(stringify)?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(binds.iter()), read_ad_summary)
        .map_err(stringify)?;
    collect(rows)
}

pub fn search_ad_by_ata(
    db_path: &Path,
    chapter: &str,
    limit: usize,
) -> Result<Vec<ADSummary>, String> {
    let conn = open(db_path)?;
    // ATA chapters are stored as zero-padded 2-digit strings ("05", "27", "53").
    // Allow prefix matching so a single digit "5" returns all 5x chapters
    // (53 Fuselage, 55 Stabilizers, 57 Wings, etc.) and an exact 2-digit entry
    // returns just that chapter. Also normalise single-digit input to its
    // padded form so "5" → "05%" (exact) and "53" → "53%" (exact ATA 53).
    let needle = match chapter.trim() {
        s if s.len() == 1 => format!("0{}%", s),   // "5"  → "05%"  (ATA 05 only; prefix of one chapter)
        s => format!("{}%", s),                      // "53" → "53%", "5" two-digit → prefix
    };
    let sql = format!(
        "SELECT {AD_SUMMARY_COLS} FROM airworthiness_directives \
         WHERE ata_chapter LIKE ?1 \
         ORDER BY effective_date DESC NULLS LAST \
         LIMIT ?2"
    );
    let mut stmt = conn.prepare(&sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![needle, limit as i64], read_ad_summary)
        .map_err(stringify)?;
    collect(rows)
}

pub fn search_ad_fts(
    db_path: &Path,
    query: &str,
    limit: usize,
) -> Result<Vec<ADSummary>, String> {
    let conn = open(db_path)?;
    let fts_query = build_fts_query(query);
    if fts_query.is_empty() {
        return Ok(vec![]);
    }
    let sql = format!(
        "SELECT {AD_SUMMARY_COLS} FROM airworthiness_directives \
         WHERE ad_number IN ( \
            SELECT ad_number FROM ad_fts WHERE ad_fts MATCH ?1 LIMIT ?2 \
         ) \
         ORDER BY effective_date DESC NULLS LAST"
    );
    let mut stmt = conn.prepare(&sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![fts_query, limit as i64], read_ad_summary)
        .map_err(stringify)?;
    collect(rows)
}

/// Builds a safe FTS5 MATCH expression from raw user input.
///
/// FTS5 treats `.`, `-`, and quotes as syntactic operators, so passing
/// a citation like `43.13` or an AD number like `2024-17-05` straight
/// through produces `syntax error near "."`. We tokenize on FTS5
/// punctuation, double-quote each token (FTS5 phrase syntax), and AND
/// them together. The last token gets a `*` suffix so incremental typing
/// matches partial words (e.g. "corro" → "corrosion").
fn build_fts_query(raw: &str) -> String {
    let tokens: Vec<&str> = raw
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    if tokens.is_empty() {
        return String::new();
    }
    let last = tokens.len() - 1;
    tokens
        .iter()
        .enumerate()
        .map(|(i, t)| {
            if i == last {
                format!("\"{}\"*", t)
            } else {
                format!("\"{}\"", t)
            }
        })
        .collect::<Vec<_>>()
        .join(" AND ")
}

pub fn search_far(
    db_path: &Path,
    query: &str,
    limit: usize,
) -> Result<Vec<FARSection>, String> {
    let conn = open(db_path)?;
    let needle = format!("%{}%", query.trim());
    let sql = "SELECT id, part_number, section_number, subpart, heading, body, citation, last_amended \
               FROM far_sections \
               WHERE section_number LIKE ?1 OR heading LIKE ?1 OR citation LIKE ?1 \
               ORDER BY CAST(part_number AS INTEGER), section_number \
               LIMIT ?2";
    let mut stmt = conn.prepare(sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![needle, limit as i64], |row| {
            Ok(FARSection {
                id: row.get(0)?,
                part_number: row.get(1)?,
                section_number: row.get(2)?,
                subpart: row.get(3)?,
                heading: row.get(4)?,
                body: row.get(5)?,
                citation: row.get(6)?,
                last_amended: row.get(7)?,
            })
        })
        .map_err(stringify)?;
    collect(rows)
}

pub fn search_tcds(
    db_path: &Path,
    query: &str,
    limit: usize,
) -> Result<Vec<TCDSummary>, String> {
    let conn = open(db_path)?;
    let needle = format!("%{}%", query.trim().to_lowercase());
    let sql = "SELECT tcds_number, category, manufacturer, models, issue_date, last_revision, specifications, pdf_url \
               FROM type_certificates \
               WHERE LOWER(manufacturer) LIKE ?1 OR LOWER(models) LIKE ?1 OR LOWER(tcds_number) LIKE ?1 \
               ORDER BY manufacturer, tcds_number \
               LIMIT ?2";
    let mut stmt = conn.prepare(sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![needle, limit as i64], |row| {
            Ok(TCDSummary {
                tcds_number: row.get(0)?,
                category: row.get(1)?,
                manufacturer: row.get(2)?,
                models: row.get(3)?,
                issue_date: row.get(4)?,
                last_revision: row.get(5)?,
                specifications: row.get(6)?,
                pdf_url: row.get(7)?,
            })
        })
        .map_err(stringify)?;
    collect(rows)
}

pub fn search_ac(
    db_path: &Path,
    query: &str,
    limit: usize,
) -> Result<Vec<ACEntry>, String> {
    let conn = open(db_path)?;
    let needle = format!("%{}%", query.trim().to_lowercase());
    let sql = "SELECT ac_number, title, issue_date, related_far, pdf_url \
               FROM advisory_circulars \
               WHERE LOWER(ac_number) LIKE ?1 OR LOWER(title) LIKE ?1 \
               ORDER BY ac_number \
               LIMIT ?2";
    let mut stmt = conn.prepare(sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![needle, limit as i64], |row| {
            Ok(ACEntry {
                ac_number: row.get(0)?,
                title: row.get(1)?,
                issue_date: row.get(2)?,
                related_far: row.get(3)?,
                pdf_url: row.get(4)?,
            })
        })
        .map_err(stringify)?;
    collect(rows)
}

// ===================== Detail loaders =====================

pub fn get_ad_detail(db_path: &Path, ad_number: &str) -> Result<Option<ADDetail>, String> {
    let conn = open(db_path)?;
    let sql = "SELECT ad_number, ad_year, title, effective_date, ata_chapter, is_emergency, summary, \
                      body, cfr_amendment, federal_register_id, compliance_time, \
                      supersedes, superseded_by, pdf_url, fr_url \
               FROM airworthiness_directives WHERE ad_number = ?1";
    let mut stmt = conn.prepare(sql).map_err(stringify)?;
    let row = stmt
        .query_row(params![ad_number], |row| {
            Ok(ADDetail {
                summary: ADSummary {
                    ad_number: row.get(0)?,
                    ad_year: row.get(1)?,
                    title: row.get(2)?,
                    effective_date: row.get(3)?,
                    ata_chapter: row.get(4)?,
                    is_emergency: row.get::<_, i64>(5)? != 0,
                    summary: row.get(6)?,
                },
                body: row.get(7)?,
                cfr_amendment: row.get(8)?,
                federal_register_id: row.get(9)?,
                compliance_time: row.get(10)?,
                supersedes: row.get(11)?,
                superseded_by: row.get(12)?,
                pdf_url: row.get(13)?,
                fr_url: row.get(14)?,
            })
        })
        .optional()
        .map_err(stringify)?;
    Ok(row)
}

pub fn get_applicability(
    db_path: &Path,
    ad_number: &str,
) -> Result<Vec<ADApplicability>, String> {
    let conn = open(db_path)?;
    let sql = "SELECT ad_number, manufacturer, model, model_series, \
                      serial_range_start, serial_range_end, part_type, notes \
               FROM ad_applicability WHERE ad_number = ?1";
    let mut stmt = conn.prepare(sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![ad_number], |row| {
            Ok(ADApplicability {
                ad_number: row.get(0)?,
                manufacturer: row.get(1)?,
                model: row.get(2)?,
                model_series: row.get(3)?,
                serial_range_start: row.get(4)?,
                serial_range_end: row.get(5)?,
                part_type: row.get(6)?,
                notes: row.get(7)?,
            })
        })
        .map_err(stringify)?;
    collect(rows)
}

// ===================== Browse =====================

/// One row in a browse category list (ATA chapter or manufacturer).
#[derive(Debug, Serialize)]
pub struct BrowseEntry {
    pub key: String,
    pub count: i64,
}

/// All ATA chapters present in the database, sorted ascending, with AD count.
pub fn list_ata_chapters(db_path: &Path) -> Result<Vec<BrowseEntry>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT ata_chapter, COUNT(*) AS cnt \
             FROM airworthiness_directives \
             WHERE ata_chapter IS NOT NULL AND ata_chapter != '' \
             GROUP BY ata_chapter \
             ORDER BY ata_chapter ASC",
        )
        .map_err(stringify)?;
    let rows = stmt
        .query_map([], |row| {
            Ok(BrowseEntry {
                key: row.get(0)?,
                count: row.get(1)?,
            })
        })
        .map_err(stringify)?;
    collect(rows)
}

/// All manufacturers in ad_applicability, sorted by AD count descending.
pub fn list_manufacturers(db_path: &Path) -> Result<Vec<BrowseEntry>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT manufacturer, COUNT(DISTINCT ad_number) AS cnt \
             FROM ad_applicability \
             WHERE manufacturer IS NOT NULL AND TRIM(manufacturer) != '' \
             GROUP BY manufacturer \
             ORDER BY cnt DESC, manufacturer ASC",
        )
        .map_err(stringify)?;
    let rows = stmt
        .query_map([], |row| {
            Ok(BrowseEntry {
                key: row.get(0)?,
                count: row.get(1)?,
            })
        })
        .map_err(stringify)?;
    collect(rows)
}

/// All emergency ADs, most recent first.
pub fn get_emergency_ads(db_path: &Path, limit: usize) -> Result<Vec<ADSummary>, String> {
    let conn = open(db_path)?;
    let sql = format!(
        "SELECT {AD_SUMMARY_COLS} FROM airworthiness_directives \
         WHERE is_emergency = 1 \
         ORDER BY effective_date DESC NULLS LAST \
         LIMIT ?1"
    );
    let mut stmt = conn.prepare(&sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![limit as i64], read_ad_summary)
        .map_err(stringify)?;
    collect(rows)
}

// ===================== Meta =====================

pub fn database_meta(db_path: &Path) -> Result<HashMap<String, String>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn
        .prepare("SELECT key, value FROM meta")
        .map_err(stringify)?;
    let rows = stmt
        .query_map([], |row| {
            let k: String = row.get(0)?;
            let v: String = row.get(1)?;
            Ok((k, v))
        })
        .map_err(stringify)?;
    let mut out = HashMap::new();
    for r in rows {
        let (k, v) = r.map_err(stringify)?;
        out.insert(k, v);
    }
    Ok(out)
}

// ===================== Helpers =====================

fn open(db_path: &Path) -> Result<Connection, String> {
    Connection::open_with_flags(
        db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(stringify)
}

fn stringify(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn collect<T>(
    rows: rusqlite::MappedRows<'_, impl FnMut(&Row<'_>) -> rusqlite::Result<T>>,
) -> Result<Vec<T>, String> {
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(stringify)?);
    }
    Ok(out)
}
