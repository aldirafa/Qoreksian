//! Reads students' answers from a spreadsheet or CSV file (for example a Google Form
//! export): the cells of every row, so the teacher can say which column holds what.

use std::path::Path;

use serde::Serialize;

use crate::error::{AppError, Result};

/// More rows than any class has; stops a wrong file from flooding the screen.
const MAX_ROWS: usize = 2000;

#[derive(Debug, Serialize, PartialEq)]
pub struct SheetRows {
    pub name: String,
    /// Non-empty rows, each without trailing empty cells. Line breaks inside cells stay.
    pub rows: Vec<Vec<String>>,
}

pub fn read_rows(path: &Path) -> Result<Vec<SheetRows>> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    let sheets = match ext.as_str() {
        "xlsx" | "xlsm" | "xls" | "ods" => workbook_rows(path)?,
        "csv" | "tsv" | "txt" => {
            let name = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("CSV")
                .to_string();
            vec![SheetRows {
                name,
                rows: csv_rows(&std::fs::read(path)?)?,
            }]
        }
        other => return Err(AppError::Document(format!("unsupported:{other}"))),
    };
    let sheets: Vec<SheetRows> = sheets.into_iter().filter(|s| !s.rows.is_empty()).collect();
    if sheets.is_empty() {
        return Err(AppError::Document("empty".into()));
    }
    Ok(sheets)
}

fn workbook_rows(path: &Path) -> Result<Vec<SheetRows>> {
    use calamine::{Data, Reader as _, open_workbook_auto};
    let mut book = open_workbook_auto(path).map_err(|_| AppError::Document("corrupt".into()))?;
    let mut out = Vec::new();
    for name in book.sheet_names().to_vec() {
        let Ok(range) = book.worksheet_range(&name) else {
            continue;
        };
        let rows = range.rows().map(|r| {
            r.iter()
                .map(|c| match c {
                    Data::Empty => String::new(),
                    // Whole numbers (NIS, no. absen) without ".0".
                    Data::Float(f) if f.fract() == 0.0 && f.abs() < 1e15 => {
                        format!("{}", *f as i64)
                    }
                    other => other.to_string(),
                })
                .collect()
        });
        out.push(SheetRows {
            name,
            rows: clean(rows),
        });
    }
    Ok(out)
}

/// Parses CSV as Excel and Google Forms write it: UTF-8 with or without a BOM (older
/// Excel writes the Windows code page), separated by `,` `;` or tabs, with quoted cells
/// that may hold separators and line breaks.
pub fn csv_rows(bytes: &[u8]) -> Result<Vec<Vec<String>>> {
    let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes);
    let text = match std::str::from_utf8(bytes) {
        Ok(s) => s.to_string(),
        // Not UTF-8: Latin-1 keeps every byte, and covers Indonesian text.
        Err(_) => bytes.iter().map(|&b| b as char).collect(),
    };
    let delimiter = guess_delimiter(&text);
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .delimiter(delimiter)
        .from_reader(text.as_bytes());
    let mut rows = Vec::new();
    for record in reader.records() {
        let record = record.map_err(|_| AppError::Document("corrupt".into()))?;
        rows.push(record.iter().map(str::to_string).collect::<Vec<_>>());
    }
    Ok(clean(rows.into_iter()))
}

/// The separator used most often in the first line, outside quotes.
fn guess_delimiter(text: &str) -> u8 {
    let mut counts = [(b',', 0), (b';', 0), (b'\t', 0)];
    let mut quoted = false;
    for c in text.chars() {
        match c {
            '"' => quoted = !quoted,
            '\n' if !quoted => break,
            _ if !quoted => {
                for (d, n) in &mut counts {
                    if c == *d as char {
                        *n += 1;
                    }
                }
            }
            _ => {}
        }
    }
    counts
        .iter()
        .max_by_key(|(_, n)| *n)
        .map_or(b',', |(d, n)| if *n == 0 { b',' } else { *d })
}

fn clean(rows: impl Iterator<Item = Vec<String>>) -> Vec<Vec<String>> {
    rows.map(|r| {
        let mut cells: Vec<String> = r
            .into_iter()
            .map(|c| {
                c.replace("\r\n", "\n")
                    .replace('\r', "\n")
                    .trim()
                    .to_string()
            })
            .collect();
        while cells.last().is_some_and(String::is_empty) {
            cells.pop();
        }
        cells
    })
    .filter(|r| !r.is_empty())
    .take(MAX_ROWS)
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_semicolon_csv_with_bom_and_line_breaks() {
        let csv = "\u{FEFF}Nama;NIS;Jawaban\r\nBudi;0012;\"Hutan ditebang;\r\nbanjir.\"\r\n\r\nSiti;0013;\r\n";
        assert_eq!(
            csv_rows(csv.as_bytes()).unwrap(),
            vec![
                vec!["Nama", "NIS", "Jawaban"],
                vec!["Budi", "0012", "Hutan ditebang;\nbanjir."],
                vec!["Siti", "0013"],
            ]
        );
    }

    #[test]
    fn reads_comma_csv_from_google_forms() {
        let csv =
            "Timestamp,Nama lengkap,\"Soal 1, dampak\"\n2026/12/01,Ani,\"Pertama, banjir.\"\n";
        let rows = csv_rows(csv.as_bytes()).unwrap();
        assert_eq!(rows[0][2], "Soal 1, dampak");
        assert_eq!(rows[1], vec!["2026/12/01", "Ani", "Pertama, banjir."]);
    }

    #[test]
    fn reads_windows_code_page_csv() {
        let rows = csv_rows(b"Nama;Jawaban\nJos\xE9;Caf\xE9\n").unwrap();
        assert_eq!(rows[1], vec!["José", "Café"]);
    }

    #[test]
    fn reads_every_sheet_of_a_workbook() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("jawaban.xlsx");
        let mut book = rust_xlsxwriter::Workbook::new();
        let sheet = book.add_worksheet().set_name("Form").unwrap();
        sheet.write(0, 0, "Nama").unwrap();
        sheet.write(0, 1, "NIS").unwrap();
        sheet.write(0, 2, "Jawaban").unwrap();
        sheet.write(1, 0, "Budi").unwrap();
        sheet.write(1, 1, 12345).unwrap();
        sheet.write(1, 2, "Baris satu\nbaris dua").unwrap();
        book.add_worksheet().set_name("Kosong").unwrap();
        book.save(&path).unwrap();
        assert_eq!(
            read_rows(&path).unwrap(),
            vec![SheetRows {
                name: "Form".into(),
                rows: vec![
                    vec!["Nama".into(), "NIS".into(), "Jawaban".into()],
                    vec![
                        "Budi".into(),
                        "12345".into(),
                        "Baris satu\nbaris dua".into()
                    ],
                ],
            }]
        );
    }

    #[test]
    fn rejects_other_files() {
        assert!(matches!(
            read_rows(Path::new("x.docx")),
            Err(AppError::Document(m)) if m == "unsupported:docx"
        ));
    }
}
