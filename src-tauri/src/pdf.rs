//! Collection -> PDF export, generated natively with printpdf 0.8.
//!
//! The WebView's window.print() is unreliable across platforms (unsupported
//! in macOS WKWebView), so the PDF is built here. The bundled NanumGothic
//! font is embedded so Korean (and other non-Latin) text renders correctly;
//! printpdf subsets the font to just the glyphs used, keeping output small.

use printpdf::*;
use serde::Deserialize;

/// NanumGothic (SIL OFL 1.1). License: src-tauri/resources/fonts/OFL.txt
const NANUM_REGULAR: &[u8] = include_bytes!("../resources/fonts/NanumGothic-Regular.ttf");
const NANUM_BOLD: &[u8] = include_bytes!("../resources/fonts/NanumGothic-Bold.ttf");

#[derive(Deserialize)]
pub struct ExportEntry {
    pub code: String,
    pub description: String,
    pub note: String,
    pub billable: String,
    pub chapter: String,
    pub block: String,
    #[allow(dead_code)]
    pub category: String,
}

// US Letter, in millimetres.
const PAGE_W: f32 = 215.9;
const PAGE_H: f32 = 279.4;
const MARGIN: f32 = 18.0;
const BOTTOM_LIMIT: f32 = 16.0;
const MM_PER_PT: f32 = 0.352_777_8;

fn mm_to_pt(mm: f32) -> f32 {
    mm / MM_PER_PT
}

/// Approximate display width of a character in half-em units. CJK / Hangul
/// glyphs are roughly full-width (2 units); Latin glyphs about half-em (1).
fn char_units(c: char) -> usize {
    let u = c as u32;
    let wide = (0x1100..=0x11FF).contains(&u)   // Hangul Jamo
        || (0x2E80..=0xA4CF).contains(&u)        // CJK radicals .. Yi
        || (0xAC00..=0xD7A3).contains(&u)        // Hangul syllables
        || (0xF900..=0xFAFF).contains(&u)        // CJK compatibility ideographs
        || (0xFF00..=0xFF60).contains(&u);       // fullwidth forms
    if wide {
        2
    } else {
        1
    }
}

fn units(s: &str) -> usize {
    s.chars().map(char_units).sum()
}

/// Greedy word wrap. Width is estimated in half-em units so Latin and CJK
/// text both wrap close to the page edge.
fn wrap(s: &str, font_size: f32, avail_mm: f32) -> Vec<String> {
    let unit_mm = 0.5 * font_size * MM_PER_PT;
    let max_units = ((avail_mm / unit_mm).floor() as usize).max(8);
    let mut lines: Vec<String> = Vec::new();

    for raw in s.split('\n') {
        let mut cur = String::new();
        let mut cur_units = 0;
        for word in raw.split_whitespace() {
            let w_units = units(word);
            if cur.is_empty() {
                cur = word.to_string();
                cur_units = w_units;
            } else if cur_units + 1 + w_units <= max_units {
                cur.push(' ');
                cur.push_str(word);
                cur_units += 1 + w_units;
            } else {
                lines.push(std::mem::take(&mut cur));
                cur = word.to_string();
                cur_units = w_units;
            }
            // Hard-break a single word that is wider than the line.
            while cur_units > max_units {
                let mut head = String::new();
                let mut head_units = 0;
                let mut rest = cur.chars().peekable();
                while let Some(&c) = rest.peek() {
                    let cu = char_units(c);
                    if head_units + cu > max_units {
                        break;
                    }
                    head.push(c);
                    head_units += cu;
                    rest.next();
                }
                lines.push(head);
                cur = rest.collect();
                cur_units = units(&cur);
            }
        }
        lines.push(cur);
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

/// Accumulates text into pages, flowing onto a new page at the bottom margin.
struct Layout {
    regular: FontId,
    bold: FontId,
    pages: Vec<Vec<Op>>,
    cur: Vec<Op>,
    y: f32, // mm from the page bottom
}

impl Layout {
    fn new(regular: FontId, bold: FontId) -> Self {
        Self {
            regular,
            bold,
            pages: Vec::new(),
            cur: vec![Op::StartTextSection],
            y: PAGE_H - MARGIN,
        }
    }

    fn new_page(&mut self) {
        self.cur.push(Op::EndTextSection);
        let finished = std::mem::replace(&mut self.cur, vec![Op::StartTextSection]);
        self.pages.push(finished);
        self.y = PAGE_H - MARGIN;
    }

    fn gap(&mut self, mm: f32) {
        self.y -= mm;
        if self.y < BOTTOM_LIMIT {
            self.new_page();
        }
    }

    /// Writes wrapped text at the given point size and left indent (mm).
    fn text(&mut self, s: &str, size: f32, indent: f32, bold: bool) {
        let font = if bold {
            self.bold.clone()
        } else {
            self.regular.clone()
        };
        let line_h = size * 1.34 * MM_PER_PT;
        let avail = PAGE_W - 2.0 * MARGIN - indent;
        for line in wrap(s, size, avail) {
            if self.y < BOTTOM_LIMIT {
                self.new_page();
            }
            let x = mm_to_pt(MARGIN + indent);
            let y = mm_to_pt(self.y);
            self.cur.push(Op::SetTextMatrix {
                matrix: TextMatrix::Translate(Pt(x), Pt(y)),
            });
            self.cur.push(Op::SetFontSize {
                size: Pt(size),
                font: font.clone(),
            });
            self.cur.push(Op::WriteText {
                items: vec![TextItem::Text(line)],
                font: font.clone(),
            });
            self.y -= line_h;
        }
    }

    /// Polish Pack §10.6 — thin grey horizontal rule between two rows.
    /// Sits ~4.5mm above `self.y` so it falls in the natural gap below
    /// the previous row's baseline and never crosses the next row's
    /// letters. Tariff UK pattern; ported verbatim (Aero rows use a
    /// similar 10.5pt body so the 4.5mm offset is still right).
    fn hr(&mut self) {
        self.cur.push(Op::EndTextSection);
        self.cur.push(Op::SetOutlineColor {
            col: Color::Rgb(Rgb {
                r: 0.85,
                g: 0.85,
                b: 0.85,
                icc_profile: None,
            }),
        });
        self.cur.push(Op::SetOutlineThickness { pt: Pt(0.4) });
        let y = mm_to_pt(self.y + 4.5);
        let x_left = mm_to_pt(MARGIN);
        let x_right = mm_to_pt(PAGE_W - MARGIN);
        self.cur.push(Op::DrawLine {
            line: Line {
                points: vec![
                    LinePoint { p: Point { x: Pt(x_left),  y: Pt(y) }, bezier: false },
                    LinePoint { p: Point { x: Pt(x_right), y: Pt(y) }, bezier: false },
                ],
                is_closed: false,
            },
        });
        self.cur.push(Op::StartTextSection);
    }

    /// Polish Pack §10.6 — center-aligned single-line text. Approximate
    /// width via units() × half-font-size — proportional fonts won't be
    /// pixel-perfect but is good enough for a header line.
    fn text_centered(&mut self, s: &str, size: f32, bold: bool) {
        let font = if bold { self.bold.clone() } else { self.regular.clone() };
        let line_h = size * 1.34 * MM_PER_PT;
        if self.y < BOTTOM_LIMIT {
            self.new_page();
        }
        let text_units = units(s);
        let unit_mm = 0.5 * size * MM_PER_PT;
        let text_width_mm = (text_units as f32) * unit_mm;
        let left_mm = (PAGE_W - text_width_mm) / 2.0;
        let x = mm_to_pt(left_mm.max(MARGIN));
        let y = mm_to_pt(self.y);
        self.cur.push(Op::SetTextMatrix {
            matrix: TextMatrix::Translate(Pt(x), Pt(y)),
        });
        self.cur.push(Op::SetFontSize { size: Pt(size), font: font.clone() });
        self.cur.push(Op::WriteText {
            items: vec![TextItem::Text(s.to_string())],
            font,
        });
        self.y -= line_h;
    }

    fn finish(mut self) -> Vec<PdfPage> {
        if self.cur.len() > 1 {
            self.cur.push(Op::EndTextSection);
            self.pages.push(self.cur);
        }
        if self.pages.is_empty() {
            self.pages
                .push(vec![Op::StartTextSection, Op::EndTextSection]);
        }
        self.pages
            .into_iter()
            .map(|ops| PdfPage::new(Mm(PAGE_W), Mm(PAGE_H), ops))
            .collect()
    }
}

pub fn export(path: &str, title: &str, entries: &[ExportEntry]) -> Result<(), String> {
    let mut doc = PdfDocument::new(title);
    let regular = ParsedFont::from_bytes(NANUM_REGULAR, 0, &mut Vec::new())
        .ok_or_else(|| "failed to parse embedded font".to_string())?;
    let bold = ParsedFont::from_bytes(NANUM_BOLD, 0, &mut Vec::new())
        .ok_or_else(|| "failed to parse embedded bold font".to_string())?;
    let regular_id = doc.add_font(&regular);
    let bold_id = doc.add_font(&bold);

    let mut layout = Layout::new(regular_id, bold_id);

    // Polish Pack §10.6 — centered header + small subtitle. Mirrors the
    // Tariff UK Calculator export so collection PDFs across the Snap
    // series share a visual identity.
    layout.text_centered(title, 18.0, true);
    layout.gap(1.5);
    layout.text_centered(
        &format!("{} entries  -  Aero Snap", entries.len()),
        9.0,
        false,
    );
    layout.gap(5.0);

    for (i, e) in entries.iter().enumerate() {
        layout.text(&e.code, 13.0, 0.0, true);
        layout.text(&e.description, 10.5, 0.0, false);
        if !e.note.trim().is_empty() {
            layout.text(&format!("Note: {}", e.note), 9.5, 5.0, false);
        }
        // Aero reuses a generic envelope inherited from the sibling Snap apps: `billable`
        // is reused as a free-form status/flag string ("EAD" / "EMERGENCY"
        // / "" for ADs); `chapter` carries the ATA chapter or 14 CFR Part;
        // `block` carries a secondary descriptor (effective date, category).
        // The React export.ts decides what goes where per row type.
        let mut meta = format!("Status: {}", if e.billable.is_empty() { "—" } else { &e.billable });
        if !e.chapter.is_empty() {
            meta.push_str(&format!("   |   Chapter: {}", e.chapter));
        }
        if !e.block.is_empty() {
            meta.push_str(&format!("   |   Note: {}", e.block));
        }
        layout.text(&meta, 8.5, 5.0, false);
        layout.gap(4.5);
        // Polish Pack §10.6 — thin grey rule between entries (not after the last).
        if i < entries.len() - 1 {
            layout.hr();
        }
    }

    // Source attribution. The bundled FAA / 14 CFR / TCDS / AC datasets
    // are works of the U.S. Federal Government in the public domain under
    // 17 U.S.C. § 105, so no license clause is required — just clear
    // sourcing so the printed page tells the reader where to verify.
    layout.gap(4.0);
    layout.text(
        "Source: FAA Airworthiness Directives (Federal Register), \
         14 CFR (eCFR), Type Certificate Data Sheets (FAA DRS), \
         Advisory Circulars (FAA). Public-domain U.S. federal records \
         (17 U.S.C. \u{00A7} 105). Verify currency at drs.faa.gov before \
         compliance use.",
        7.5, 0.0, false,
    );

    let pages = layout.finish();
    let bytes = doc
        .with_pages(pages)
        .save(&PdfSaveOptions::default(), &mut Vec::new());
    std::fs::write(path, bytes).map_err(|e| format!("cannot write PDF: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(code: &str, note: &str) -> ExportEntry {
        ExportEntry {
            code: code.into(),
            description: "Creatinine [Mass/volume] in Serum or Plasma with a \
                fairly long description so word wrapping and page flow are \
                exercised"
                .into(),
            note: note.into(),
            billable: "ACTIVE".into(),
            chapter: "CHEM".into(),
            block: "Ser/Plas".into(),
            category: String::new(),
        }
    }

    #[test]
    fn produces_a_valid_ascii_pdf() {
        let path = std::env::temp_dir().join("aerosnap_pdf_ascii.pdf");
        let path = path.to_str().unwrap();
        let entries: Vec<ExportEntry> = (0..40)
            .map(|i| entry(&format!("{i}-0"), if i % 3 == 0 { "Check reference range" } else { "" }))
            .collect();
        export(path, "Test Collection", &entries).expect("export should succeed");

        let bytes = std::fs::read(path).expect("output file should exist");
        assert_eq!(&bytes[..5], b"%PDF-", "missing PDF header");
        assert!(bytes.windows(5).any(|w| w == b"%%EOF"), "missing EOF marker");
    }

    #[test]
    fn produces_a_small_korean_pdf() {
        let path = std::env::temp_dir().join("aerosnap_pdf_korean.pdf");
        let path = path.to_str().unwrap();
        let entries = vec![entry("2160-0", "환자 크레아티닌 — 신장 기능 모니터링")];
        export(path, "신장 패널 모음", &entries).expect("korean export should succeed");

        let bytes = std::fs::read(path).expect("output file should exist");
        assert_eq!(&bytes[..5], b"%PDF-", "missing PDF header");
        // Subsetting must keep the embedded font tiny (full font is ~2 MB).
        assert!(
            bytes.len() < 400_000,
            "korean pdf is {} bytes — font subsetting may have failed",
            bytes.len(),
        );
    }

    #[test]
    fn wrap_handles_long_words_and_cjk() {
        assert_eq!(wrap("", 10.0, 100.0), vec![String::new()]);
        assert!(wrap(&"x".repeat(500), 10.0, 80.0).len() > 1, "long word must wrap");
        assert!(wrap(&"가".repeat(200), 10.0, 80.0).len() > 1, "long Korean run must wrap");
    }
}
