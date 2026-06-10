// Aero Snap desktop — domain types.
//
// Shapes mirror the iOS `AeroEntities.swift` 1:1 so the same SQLite
// queries return the same row shapes whether we're on iOS or here.
// The Rust side (src-tauri/src/aero.rs) is the authoritative source
// for column names and order.

export interface ADSummary {
  adNumber: string;        // "2024-17-05"
  adYear: number;
  title: string;
  effectiveDate: string | null;   // ISO 8601 YYYY-MM-DD
  ataChapter: string | null;      // "32"
  isEmergency: boolean;
  summary: string;
}

export interface ADDetail {
  summary: ADSummary;
  body: string;            // empty string when full text is not bundled
  cfrAmendment: string | null;
  federalRegisterId: string | null;
  complianceTime: string | null;
  supersedes: string | null;
  supersededBy: string | null;
  pdfUrl: string | null;
  frUrl: string | null;
}

export interface ADApplicability {
  adNumber: string;
  manufacturer: string;
  model: string;
  modelSeries: string | null;
  serialRangeStart: string | null;
  serialRangeEnd: string | null;
  partType: string | null;       // Airframe / Engine / Propeller / Appliance
  notes: string | null;
}

export interface FARSection {
  id: string;              // "14-cfr-43.13"
  partNumber: string;      // "43"
  sectionNumber: string;   // "43.13"
  subpart: string | null;
  heading: string;
  body: string;
  citation: string;        // "14 CFR § 43.13"
  lastAmended: string | null;
}

export interface TCDSummary {
  tcdsNumber: string;      // "3A12"
  category: string;        // "Aircraft" / "Engine" / "Propeller"
  manufacturer: string;
  models: string;          // CSV — split for filter UI
  issueDate: string | null;
  lastRevision: string | null;
  specifications: string;  // JSON blob; parse on demand
  pdfUrl: string | null;
}

export interface ACEntry {
  acNumber: string;        // "AC 43.13-1B"
  title: string;
  issueDate: string | null;
  relatedFar: string | null;
  pdfUrl: string;
}

// MARK: - User state (favorites / collections / notes)

export interface FavoriteAD {
  adNumber: string;
  savedAt: number;        // unix seconds
}

export interface AircraftCollectionItem {
  adNumber: string;
  complied: boolean;
  compliedAt: number | null;  // unix seconds
  notes: string | null;
}

export interface AircraftCollection {
  id: string;
  name: string;            // tail number or folder name
  kind: "aircraft" | "folder";
  model: string | null;
  manufacturer: string | null;
  notes: string | null;
  createdAt: number;       // unix seconds
  items: AircraftCollectionItem[];
}

export interface ADNote {
  adNumber: string;
  body: string;
  updatedAt: number;       // unix seconds
}

export interface BrowseEntry {
  key: string;
  count: number;
}
