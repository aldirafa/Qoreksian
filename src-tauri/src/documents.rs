//! Reads the text of a rubric file the teacher picks: Word (.docx), Excel (.xlsx, .xls,
//! .ods), PDF or plain text. Tables keep their shape as one line per row with cells
//! separated by " | ", so the AI can tell criteria, levels and scores apart.

use std::io::Read;
use std::path::Path;

use quick_xml::Reader;
use quick_xml::events::Event;

use crate::error::{AppError, Result};

/// Longest text returned. A rubric is a page or two; anything far longer is most likely
/// the wrong file and would not fit in the model's context anyway.
pub const MAX_CHARS: usize = 20_000;

pub fn read_text(path: &Path) -> Result<String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    let text = match ext.as_str() {
        "docx" => docx_text(path)?,
        "xlsx" | "xlsm" | "xls" | "ods" => sheet_text(path)?,
        "pdf" => pdf_text(path)?,
        "txt" | "md" | "csv" => std::fs::read_to_string(path)?,
        "doc" => return Err(unsupported("doc")),
        other => return Err(unsupported(other)),
    };
    let text = tidy(&text);
    if text.is_empty() {
        return Err(AppError::Document("empty".into()));
    }
    Ok(truncate(text))
}

fn unsupported(ext: &str) -> AppError {
    AppError::Document(format!("unsupported:{ext}"))
}

fn docx_text(path: &Path) -> Result<String> {
    let file = std::fs::File::open(path)?;
    let mut zip = zip::ZipArchive::new(file).map_err(|_| AppError::Document("corrupt".into()))?;
    let mut xml = String::new();
    zip.by_name("word/document.xml")
        .map_err(|_| AppError::Document("corrupt".into()))?
        .read_to_string(&mut xml)?;
    Ok(docx_xml_text(&xml))
}

/// Text of a Word document body: paragraphs on their own lines, table rows on one line.
pub fn docx_xml_text(xml: &str) -> String {
    let mut reader = Reader::from_str(xml);
    let mut out = String::new();
    // Nesting depth of tables, and whether the current cell already has text.
    let mut table_depth = 0usize;
    let mut cell = String::new();
    let mut row: Vec<String> = Vec::new();
    let mut in_text = false;

    let push = |s: &str, table_depth: usize, cell: &mut String, out: &mut String| {
        if table_depth > 0 {
            cell.push_str(s);
        } else {
            out.push_str(s);
        }
    };

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => match e.local_name().as_ref() {
                "tbl" => table_depth += 1,
                "tc" => cell.clear(),
                "t" => in_text = true,
                _ => {}
            },
            Ok(Event::Empty(e)) => match e.local_name().as_ref() {
                "ta" => push("\t", table_depth, &mut cell, &mut out),
                "br" => push("\n", table_depth, &mut cell, &mut out),
                _ => {}
            },
            Ok(Event::Text(t)) if in_text => {
                push(&t.into_inner(), table_depth, &mut cell, &mut out);
            }
            Ok(Event::GeneralRef(r)) if in_text => {
                let s = entity(&r.into_inner()).unwrap_or_default();
                push(&s, table_depth, &mut cell, &mut out);
            }
            Ok(Event::End(e)) => match e.local_name().as_ref() {
                "t" => in_text = false,
                // Paragraphs inside a cell are joined with spaces.
                "p" => push(
                    if table_depth > 0 { " " } else { "\n" },
                    table_depth,
                    &mut cell,
                    &mut out,
                ),
                "tc" => row.push(cell.split_whitespace().collect::<Vec<_>>().join(" ")),
                "tr" => {
                    let line = row.join(" | ");
                    row.clear();
                    if table_depth > 1 {
                        cell.push_str(&line);
                        cell.push(' ');
                    } else {
                        out.push_str(&line);
                        out.push('\n');
                    }
                }
                "tbl" => {
                    table_depth = table_depth.saturating_sub(1);
                    if table_depth == 0 {
                        out.push('\n');
                    }
                }
                _ => {}
            },
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    out
}

/// The character an XML entity reference (`amp`, `#233`, `#x2013`) stands for.
fn entity(name: &str) -> Option<String> {
    let c = match name {
        "amp" => '&',
        "lt" => '<',
        "gt" => '>',
        "quot" => '"',
        "apos" => '\'',
        _ => {
            let code = name.strip_prefix('#')?;
            let n = match code.strip_prefix('x') {
                Some(hex) => u32::from_str_radix(hex, 16).ok()?,
                None => code.parse().ok()?,
            };
            char::from_u32(n)?
        }
    };
    Some(c.to_string())
}

fn sheet_text(path: &Path) -> Result<String> {
    use calamine::{Data, Reader as _, open_workbook_auto};
    let mut book = open_workbook_auto(path).map_err(|_| AppError::Document("corrupt".into()))?;
    let mut out = String::new();
    let names = book.sheet_names().to_vec();
    for name in names {
        let Ok(range) = book.worksheet_range(&name) else {
            continue;
        };
        let rows: Vec<String> = range
            .rows()
            .map(|r| {
                r.iter()
                    .map(|c| match c {
                        Data::Empty => String::new(),
                        Data::Float(f) if f.fract() == 0.0 => format!("{}", *f as i64),
                        other => other
                            .to_string()
                            .split_whitespace()
                            .collect::<Vec<_>>()
                            .join(" "),
                    })
                    .collect::<Vec<_>>()
            })
            .filter(|cells| cells.iter().any(|c| !c.is_empty()))
            .map(|cells| trim_trailing_empty(cells).join(" | "))
            .collect();
        if rows.is_empty() {
            continue;
        }
        out.push_str(&format!("[{name}]\n"));
        for r in rows {
            out.push_str(&r);
            out.push('\n');
        }
        out.push('\n');
    }
    Ok(out)
}

fn trim_trailing_empty(mut cells: Vec<String>) -> Vec<String> {
    while cells.last().is_some_and(String::is_empty) {
        cells.pop();
    }
    cells
}

fn pdf_text(path: &Path) -> Result<String> {
    let bytes = std::fs::read(path)?;
    // The PDF parser can panic on unusual files; treat that as unreadable.
    std::panic::catch_unwind(|| pdf_extract::extract_text_from_mem(&bytes))
        .map_err(|_| AppError::Document("corrupt".into()))?
        .map_err(|_| AppError::Document("corrupt".into()))
}

/// Normalizes line endings and spaces and drops runs of blank lines.
pub fn tidy(text: &str) -> String {
    let mut out = Vec::new();
    let mut blank = false;
    for line in text.replace("\r\n", "\n").replace('\r', "\n").lines() {
        let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if line.is_empty() {
            if !blank && !out.is_empty() {
                out.push(String::new());
            }
            blank = true;
        } else {
            out.push(line);
            blank = false;
        }
    }
    out.join("\n").trim().to_string()
}

fn truncate(text: String) -> String {
    match text.char_indices().nth(MAX_CHARS) {
        Some((i, _)) => text[..i].to_string(),
        None => text,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const DOCX: &str = r#"<w:document xmlns:w="w"><w:body>
<w:p><w:r><w:t>Rubrik Penilaian &amp; Skor &#8211; Esai</w:t></w:r></w:p>
<w:tbl>
 <w:tr><w:tc><w:p><w:r><w:t>Aspek</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Skor 4</w:t></w:r></w:p></w:tc></w:tr>
 <w:tr><w:tc><w:p><w:r><w:t>Isi</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Lengkap</w:t></w:r></w:p><w:p><w:r><w:t>dan tepat</w:t></w:r></w:p></w:tc></w:tr>
</w:tbl>
<w:p><w:r><w:t xml:space="preserve">Nilai = </w:t></w:r><w:r><w:t>skor/16</w:t></w:r></w:p>
</w:body></w:document>"#;

    #[test]
    fn reads_word_paragraphs_and_tables() {
        let text = tidy(&docx_xml_text(DOCX));
        assert_eq!(
            text,
            "Rubrik Penilaian & Skor – Esai\nAspek | Skor 4\nIsi | Lengkap dan tepat\n\nNilai = skor/16"
        );
    }

    #[test]
    fn tidies_whitespace() {
        assert_eq!(tidy("  a  b \r\n\r\n\r\n c\n\n"), "a b\n\nc");
    }

    #[test]
    fn rejects_old_word_files() {
        let err = read_text(Path::new("rubrik.doc")).unwrap_err();
        assert!(matches!(err, AppError::Document(ref m) if m == "unsupported:doc"));
    }

    #[test]
    fn reads_spreadsheets() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("rubrik.xlsx");
        let mut book = rust_xlsxwriter::Workbook::new();
        let sheet = book.add_worksheet().set_name("Rubrik").unwrap();
        sheet.write(0, 0, "Kriteria").unwrap();
        sheet.write(0, 1, "Skor").unwrap();
        sheet.write(1, 0, "Isi   lengkap").unwrap();
        sheet.write(1, 1, 4).unwrap();
        book.save(&path).unwrap();
        assert_eq!(
            read_text(&path).unwrap(),
            "[Rubrik]\nKriteria | Skor\nIsi lengkap | 4"
        );
    }
}
