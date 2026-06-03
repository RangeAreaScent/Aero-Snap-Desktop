import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { getADDetail } from "./api";
import type { ADSummary, AircraftCollection } from "./types";

// ===================== Shared envelope for the Rust pdf renderer =====================
//
// `src-tauri/src/pdf.rs` accepts a generic shape:
//   { code, description, note, billable, chapter, block, category }
// We reuse it for AD rows by mapping:
//   code        = AD number
//   description = title
//   note        = user note (favorites) OR per-aircraft compliance note (folders)
//   billable    = "EAD" if emergency, else ""   (the renderer prefixes it with "Status:")
//   chapter     = ATA chapter / 14 CFR Part     (renderer prefixes "Chapter:")
//   block       = effective date / compliance date (renderer prefixes "Note:")
//   category    = unused (renderer ignores it; reserved for future)

interface ExportEntry {
  code: string;
  description: string;
  note: string;
  billable: string;
  chapter: string;
  block: string;
  category: string;
}

// ===================== CSV =====================

/** RFC 4180 quoting. */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function csvOf(header: string[], rows: string[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const FAVORITES_HEADER = [
  "AD Number",
  "Title",
  "Effective Date",
  "ATA Chapter",
  "Emergency",
  "Summary",
];

const FOLDER_HEADER = [
  "AD Number",
  "Title",
  "Effective Date",
  "ATA Chapter",
  "Emergency",
  "Complied",
  "Complied Date",
  "Notes",
];

// ===================== Favorites export =====================

export async function exportFavoritesCSV(ads: ADSummary[]): Promise<boolean> {
  const path = await save({
    defaultPath: "aero-snap-favorites.csv",
    filters: [{ name: "CSV", extensions: ["csv"] }],
  });
  if (!path) return false;
  const rows = ads.map((s) => [
    s.adNumber,
    s.title,
    s.effectiveDate ?? "",
    s.ataChapter ?? "",
    s.isEmergency ? "Yes" : "No",
    s.summary,
  ]);
  await invoke("write_text_file", { path, content: csvOf(FAVORITES_HEADER, rows) });
  return true;
}

export async function exportFavoritesPDF(ads: ADSummary[]): Promise<boolean> {
  const path = await save({
    defaultPath: "aero-snap-favorites.pdf",
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (!path) return false;
  const entries: ExportEntry[] = ads.map((s) => ({
    code: `AD ${s.adNumber}`,
    description: s.title,
    note: s.summary,
    billable: s.isEmergency ? "EAD" : "",
    chapter: s.ataChapter ? `ATA ${s.ataChapter}` : "",
    block: s.effectiveDate ? `Effective ${s.effectiveDate}` : "",
    category: "",
  }));
  await invoke("export_pdf", { path, title: "Aero Snap — Favorites", entries });
  return true;
}

// ===================== Folder (Collection) export =====================
//
// Folders carry per-AD compliance state on the collection item itself
// (complied / compliedAt / per-item notes). The AD's static fields
// (title, effective date, ATA, emergency flag) need to be re-fetched
// from the SQLite at export time — folder items are slim and only
// store the AD number.

async function fetchSummariesFor(
  collection: AircraftCollection,
): Promise<Record<string, ADSummary | null>> {
  const entries = await Promise.all(
    collection.items.map(async (i) => {
      const d = await getADDetail(i.adNumber).catch(() => null);
      return [i.adNumber, d?.summary ?? null] as const;
    }),
  );
  return Object.fromEntries(entries);
}

function fmtDate(unixSec: number | null): string {
  if (!unixSec) return "";
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

export async function exportFolderCSV(c: AircraftCollection): Promise<boolean> {
  const path = await save({
    defaultPath: `${c.name.replace(/\s+/g, "-")}.csv`,
    filters: [{ name: "CSV", extensions: ["csv"] }],
  });
  if (!path) return false;
  const sums = await fetchSummariesFor(c);
  const rows = c.items.map((i) => {
    const s = sums[i.adNumber];
    return [
      i.adNumber,
      s?.title ?? "",
      s?.effectiveDate ?? "",
      s?.ataChapter ?? "",
      (s?.isEmergency ?? false) ? "Yes" : "No",
      i.complied ? "Yes" : "No",
      fmtDate(i.compliedAt),
      i.notes ?? "",
    ];
  });
  await invoke("write_text_file", { path, content: csvOf(FOLDER_HEADER, rows) });
  return true;
}

export async function exportFolderPDF(c: AircraftCollection): Promise<boolean> {
  const path = await save({
    defaultPath: `${c.name.replace(/\s+/g, "-")}.pdf`,
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (!path) return false;
  const sums = await fetchSummariesFor(c);
  const entries: ExportEntry[] = c.items.map((i) => {
    const s = sums[i.adNumber];
    const meta: string[] = [];
    if (i.complied) meta.push(`Complied ${fmtDate(i.compliedAt)}`);
    if (s?.effectiveDate) meta.push(`Effective ${s.effectiveDate}`);
    return {
      code: `AD ${i.adNumber}`,
      description: s?.title ?? "(not in current corpus)",
      note: i.notes ?? "",
      billable: s?.isEmergency ? "EAD" : (i.complied ? "Complied" : "Open"),
      chapter: s?.ataChapter ? `ATA ${s.ataChapter}` : "",
      block: meta.join("  ·  "),
      category: "",
    };
  });
  await invoke("export_pdf", { path, title: c.name, entries });
  return true;
}
