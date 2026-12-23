//! Writes grading results to an Excel file. The frontend decides the columns and rows.

use std::path::Path;

use rust_xlsxwriter::{Format, FormatAlign, Workbook};
use serde::Deserialize;
use serde_json::Value;

use crate::error::{AppError, Result};

#[derive(Debug, Deserialize)]
pub struct Sheet {
    pub name: String,
    pub columns: Vec<Column>,
    /// Cells are strings, numbers or null.
    pub rows: Vec<Vec<Value>>,
}

#[derive(Debug, Deserialize)]
pub struct Column {
    pub header: String,
    /// Width in characters.
    pub width: Option<f64>,
}

pub fn write_xlsx(path: &Path, sheets: &[Sheet]) -> Result<()> {
    let err = |e: rust_xlsxwriter::XlsxError| AppError::Engine(format!("excel: {e}"));
    let mut book = Workbook::new();
    let header = Format::new().set_bold().set_background_color("#E8EEF7");
    let wrap = Format::new().set_text_wrap().set_align(FormatAlign::Top);
    for sheet in sheets {
        let ws = book.add_worksheet();
        // Excel limits sheet names to 31 characters and forbids some symbols.
        let name: String = sheet
            .name
            .chars()
            .filter(|c| !"[]:*?/\\".contains(*c))
            .take(31)
            .collect();
        ws.set_name(if name.is_empty() { "Sheet1" } else { &name })
            .map_err(err)?;
        for (c, col) in sheet.columns.iter().enumerate() {
            let c = c as u16;
            ws.write_with_format(0, c, &col.header, &header)
                .map_err(err)?;
            ws.set_column_width(c, col.width.unwrap_or(14.0))
                .map_err(err)?;
        }
        for (r, row) in sheet.rows.iter().enumerate() {
            let r = r as u32 + 1;
            for (c, cell) in row.iter().enumerate() {
                let c = c as u16;
                match cell {
                    Value::Number(n) => {
                        ws.write_with_format(r, c, n.as_f64().unwrap_or(0.0), &wrap)
                            .map_err(err)?;
                    }
                    Value::String(s) => {
                        ws.write_with_format(r, c, s, &wrap).map_err(err)?;
                    }
                    Value::Null => {}
                    other => {
                        ws.write_with_format(r, c, other.to_string(), &wrap)
                            .map_err(err)?;
                    }
                }
            }
        }
        ws.set_freeze_panes(1, 0).map_err(err)?;
    }
    book.save(path).map_err(err)?;
    Ok(())
}

/// Writes a PDF the app made (feedback for students). Only to a `.pdf` file, and only
/// bytes that are a PDF, so this cannot be used to write anything else on the laptop.
pub fn write_pdf(path: &Path, bytes: &[u8]) -> Result<()> {
    let is_pdf = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("pdf"));
    if !is_pdf || !bytes.starts_with(b"%PDF-") {
        return Err(AppError::InvalidFile("not a PDF".into()));
    }
    std::fs::write(path, bytes)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn writes_only_pdfs() {
        let dir = std::env::temp_dir().join(format!("qoreksian-pdf-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let ok = dir.join("Budi.PDF");
        super::write_pdf(&ok, b"%PDF-1.7 x").unwrap();
        assert_eq!(std::fs::read(&ok).unwrap(), b"%PDF-1.7 x");
        assert!(super::write_pdf(&dir.join("x.txt"), b"%PDF-1.7").is_err());
        assert!(super::write_pdf(&dir.join("x.pdf"), b"#!/bin/sh").is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    use super::*;
    use serde_json::json;

    #[test]
    fn writes_a_readable_workbook() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("hasil.xlsx");
        let sheets: Vec<Sheet> = serde_json::from_value(json!([{
            "name": "Hasil: Esai/IPA",
            "columns": [{"header": "Kriteria", "width": 30}, {"header": "Skor"}],
            "rows": [["Isi", 4], ["Bahasa", null]]
        }]))
        .unwrap();
        write_xlsx(&path, &sheets).unwrap();
        let text = crate::documents::read_text(&path).unwrap();
        assert_eq!(
            text,
            "[Hasil EsaiIPA]\n- Kriteria: Isi | Skor: 4\n- Kriteria: Bahasa"
        );
    }
}
