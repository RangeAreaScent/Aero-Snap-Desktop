// Thin TS bridges over the Tauri `#[command]`s in src-tauri/src/lib.rs.
// One file = one canonical place to see the desktop's RPC surface.

import { invoke } from "@tauri-apps/api/core";
import type {
  ADApplicability,
  ADDetail,
  ADSummary,
  ACEntry,
  BrowseEntry,
  FARSection,
  TCDSummary,
} from "./types";

// ---------- Search ----------

export function searchADByNumber(prefix: string, limit = 50): Promise<ADSummary[]> {
  return invoke<ADSummary[]>("search_ad_by_number", { prefix, limit });
}

export function searchADByMakeModel(query: string, limit = 50): Promise<ADSummary[]> {
  return invoke<ADSummary[]>("search_ad_by_make_model", { query, limit });
}

export function searchADByATA(chapter: string, limit = 50): Promise<ADSummary[]> {
  return invoke<ADSummary[]>("search_ad_by_ata", { chapter, limit });
}

export function searchADBodyFTS(query: string, limit = 50): Promise<ADSummary[]> {
  return invoke<ADSummary[]>("search_ad_fts", { query, limit });
}

export function searchFAR(query: string, limit = 50): Promise<FARSection[]> {
  return invoke<FARSection[]>("search_far", { query, limit });
}

export function searchTCDS(query: string, limit = 50): Promise<TCDSummary[]> {
  return invoke<TCDSummary[]>("search_tcds", { query, limit });
}

export function searchAC(query: string, limit = 50): Promise<ACEntry[]> {
  return invoke<ACEntry[]>("search_ac", { query, limit });
}

// ---------- Detail ----------

export function getADDetail(adNumber: string): Promise<ADDetail | null> {
  return invoke<ADDetail | null>("get_ad_detail", { adNumber });
}

export function getApplicability(adNumber: string): Promise<ADApplicability[]> {
  return invoke<ADApplicability[]>("get_applicability", { adNumber });
}

// ---------- Meta ----------

export function databaseMeta(): Promise<Record<string, string>> {
  return invoke<Record<string, string>>("database_meta");
}

// ---------- Browse ----------

export function listAtaChapters(): Promise<BrowseEntry[]> {
  return invoke<BrowseEntry[]>("list_ata_chapters");
}

export function listManufacturers(): Promise<BrowseEntry[]> {
  return invoke<BrowseEntry[]>("list_manufacturers");
}

export function getEmergencyAds(limit?: number): Promise<ADSummary[]> {
  return invoke<ADSummary[]>("get_emergency_ads", { limit });
}

// ---------- Generic JSON KV ----------

export async function storeRead<T>(name: string): Promise<T | null> {
  const raw = await invoke<string | null>("store_read", { name });
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function storeWrite(name: string, value: unknown): Promise<void> {
  return invoke<void>("store_write", {
    name,
    content: JSON.stringify(value),
  });
}

// ---------- Filesystem (export) ----------

export function writeTextFile(path: string, content: string): Promise<void> {
  return invoke<void>("write_text_file", { path, content });
}

export interface PDFExportEntry {
  code: string;
  description: string;
  notes?: string | null;
}

export function exportPDF(
  path: string,
  title: string,
  entries: PDFExportEntry[],
): Promise<void> {
  return invoke<void>("export_pdf", { path, title, entries });
}

// ---------- License (premium) ----------

export interface LicenseState {
  unlocked: boolean;
  email?: string | null;
  key?: string | null;
  source?: string | null;  // "lemonsqueezy" | "override" | null
  lastValidatedAt?: number | null;
}

export function licenseStatus(): Promise<LicenseState> {
  return invoke<LicenseState>("license_status");
}

export function licenseActivate(key: string): Promise<LicenseState> {
  return invoke<LicenseState>("license_activate", { key });
}

export function licenseValidate(): Promise<LicenseState> {
  return invoke<LicenseState>("license_validate");
}

export function licenseDeactivate(): Promise<LicenseState> {
  return invoke<LicenseState>("license_deactivate");
}

export function licenseToggleOverride(): Promise<LicenseState> {
  return invoke<LicenseState>("license_toggle_override");
}
