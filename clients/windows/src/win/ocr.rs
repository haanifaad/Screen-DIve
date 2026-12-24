//! Zero-VRAM Windows OCR fallback via `Windows.Media.Ocr`.
//!
//! Used when UI Automation returns too few actionable elements (e.g. canvas,
//! PDF, remote desktop, or unexposed Electron/WebView surfaces). Runs on the
//! OS-provided WinRT OCR engine with zero extra disk or GPU memory footprint.

use screendive_client_core::protocol::AxElement;
use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::DataWriter;

use crate::frame::Bgra;

fn err(what: &'static str) -> impl Fn(windows::core::Error) -> String {
    move |e| format!("ocr: {what}: {e}")
}

/// Minimum actionable UIA element count below which OCR fallback is worthwhile.
pub const SPARSE_UIA_THRESHOLD: usize = 4;

/// Recognize text lines from a BGRA frame and emit synthetic `text` `AxElement`s
/// with bounding boxes in frame pixel coordinates.
pub fn recognize_bgra(img: &Bgra, start_n: u32, max_items: usize) -> Result<Vec<AxElement>, String> {
    if img.width == 0 || img.height == 0 || img.data.is_empty() || max_items == 0 {
        return Ok(Vec::new());
    }
    let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(err("engine"))?;
    let writer = DataWriter::new().map_err(err("writer"))?;
    writer.WriteBytes(&img.data).map_err(err("write bytes"))?;
    let buffer = writer.DetachBuffer().map_err(err("detach buffer"))?;
    let bitmap = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
        &buffer,
        BitmapPixelFormat::Bgra8,
        img.width as i32,
        img.height as i32,
        BitmapAlphaMode::Premultiplied,
    )
    .map_err(err("bitmap"))?;
    let result = engine
        .RecognizeAsync(&bitmap)
        .map_err(err("recognize async"))?
        .join()
        .map_err(err("recognize wait"))?;
    let lines = result.Lines().map_err(err("lines"))?;
    let mut out = Vec::new();
    for line in lines {
        if out.len() >= max_items {
            break;
        }
        let text = line.Text().map_err(err("line text"))?.to_string();
        let trimmed = text.trim();
        if trimmed.is_empty() {
            continue;
        }
        let words = line.Words().map_err(err("words"))?;
        let mut min_x = f32::MAX;
        let mut min_y = f32::MAX;
        let mut max_x = f32::MIN;
        let mut max_y = f32::MIN;
        for w in words {
            let r = w.BoundingRect().map_err(err("word rect"))?;
            min_x = min_x.min(r.X);
            min_y = min_y.min(r.Y);
            max_x = max_x.max(r.X + r.Width);
            max_y = max_y.max(r.Y + r.Height);
        }
        if !min_x.is_finite() || max_x <= min_x || max_y <= min_y {
            continue;
        }
        out.push(AxElement {
            n: Some(start_n + out.len() as u32),
            role: "text".to_string(),
            title: Some(trimmed.chars().take(120).collect()),
            label: None,
            placeholder: None,
            id: Some("winrt-ocr".to_string()),
            value: None,
            enabled: Some(false),
            states: None,
            dialog: None,
            x: min_x.round() as i64,
            y: min_y.round() as i64,
            w: (max_x - min_x).round().max(1.0) as i64,
            h: (max_y - min_y).round().max(1.0) as i64,
        });
    }
    Ok(out)
}
