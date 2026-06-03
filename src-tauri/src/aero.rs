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
    pub body: String,
    pub body_dropped: bool,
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
    let needle = format!("{}%", prefix);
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
    let tokens: Vec<String> = query
        .split_whitespace()
        .filter(|t| !t.is_empty())
        .map(|t| format!("%{}%", t.to_lowercase()))
        .collect();
    if tokens.is_empty() {
        return Ok(vec![]);
    }
    // (LOWER(mfr) LIKE ? OR LOWER(model) LIKE ?) AND … for each token.
    let clause =
        std::iter::repeat_n("(LOWER(a.manufacturer) LIKE ? OR LOWER(a.model) LIKE ?)", tokens.len())
            .collect::<Vec<_>>()
            .join(" AND ");
    let sql = format!(
        "SELECT DISTINCT ad.ad_number, ad.ad_year, ad.title, ad.effective_date, \
                         ad.ata_chapter, ad.is_emergency, ad.summary \
         FROM ad_applicability a \
         JOIN airworthiness_directives ad USING (ad_number) \
         WHERE {clause} \
         ORDER BY ad.effective_date DESC NULLS LAST \
         LIMIT ?"
    );
    let mut binds: Vec<rusqlite::types::Value> = Vec::new();
    for tok in &tokens {
        binds.push(tok.clone().into());
        binds.push(tok.clone().into());
    }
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
    let sql = format!(
        "SELECT {AD_SUMMARY_COLS} FROM airworthiness_directives \
         WHERE ata_chapter = ?1 \
         ORDER BY effective_date DESC NULLS LAST \
         LIMIT ?2"
    );
    let mut stmt = conn.prepare(&sql).map_err(stringify)?;
    let rows = stmt
        .query_map(params![chapter, limit as i64], read_ad_summary)
        .map_err(stringify)?;
    collect(rows)
}

pub fn search_ad_fts(
    db_path: &Path,
    query: &str,
    limit: usize,
) -> Result<Vec<ADSummary>, String> {
    let conn = open(db_path)?;
    let trimmed = query.trim();
    if trimmed.is_empty() {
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
        .query_map(params![trimmed, limit as i64], read_ad_summary)
        .map_err(stringify)?;
    collect(rows)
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
                      body, body_dropped, cfr_amendment, federal_register_id, compliance_time, \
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
                body_dropped: row.get::<_, i64>(8)? != 0,
                cfr_amendment: row.get(9)?,
                federal_register_id: row.get(10)?,
                compliance_time: row.get(11)?,
                supersedes: row.get(12)?,
                superseded_by: row.get(13)?,
                pdf_url: row.get(14)?,
                fr_url: row.get(15)?,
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
