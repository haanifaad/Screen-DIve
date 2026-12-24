//! Non-destructive, privacy-safe computer readiness diagnostics (`check my computer`).
//!
//! Probes capture, display geometry, focus/accessibility, pointer bounds, and
//! voice readiness without recording screenshots, window titles, or secrets.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CheckRow {
    pub name: String,
    pub ok: bool,
    pub detail: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub skipped: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DisplayGeom {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub scale: f64,
}

impl DisplayGeom {
    pub fn is_valid(&self) -> bool {
        self.x.is_finite()
            && self.y.is_finite()
            && self.width.is_finite()
            && self.height.is_finite()
            && self.scale.is_finite()
            && self.width > 0.0
            && self.height > 0.0
            && self.scale > 0.0
    }

    pub fn contains(&self, px: f64, py: f64) -> bool {
        self.is_valid()
            && px.is_finite()
            && py.is_finite()
            && px >= self.x
            && px < self.x + self.width
            && py >= self.y
            && py < self.y + self.height
    }
}

pub struct ProbeInput<'a> {
    pub platform: &'a str,
    pub restricted: bool,
    pub screen_ready: bool,
    pub input_ready: bool,
    pub mic_ready: bool,
    pub capture_ok: bool,
    pub display: Option<DisplayGeom>,
    pub focus_ok: Option<bool>,
    pub pointer: Option<[f64; 2]>,
    pub voice_local_ok: Option<bool>,
}

pub fn run_computer_check(input: &ProbeInput<'_>) -> Vec<CheckRow> {
    let mut rows = Vec::with_capacity(5);

    if input.restricted {
        rows.push(CheckRow {
            name: "Screen capture".into(),
            ok: false,
            detail: "Private mode is active. Full-screen test skipped.".into(),
            skipped: true,
        });
    } else if input.screen_ready && input.capture_ok {
        rows.push(CheckRow {
            name: "Screen capture".into(),
            ok: true,
            detail: "The test picture was discarded.".into(),
            skipped: false,
        });
    } else {
        let detail = if input.platform == "windows" {
            "Screen Dive could not capture the screen. Check screen access in Windows Settings."
        } else {
            "Turn on Screen Recording access and reopen Screen Dive."
        };
        rows.push(CheckRow {
            name: "Screen capture".into(),
            ok: false,
            detail: detail.into(),
            skipped: false,
        });
    }

    let valid_display = input.display.filter(|d| d.is_valid());
    rows.push(match valid_display {
        Some(d) => CheckRow {
            name: "Display".into(),
            ok: true,
            detail: format!("{} x {} ({}%)", d.width as i64, d.height as i64, (d.scale * 100.0).round() as i64),
            skipped: false,
        },
        None => CheckRow {
            name: "Display".into(),
            ok: false,
            detail: "No active display geometry found.".into(),
            skipped: false,
        },
    });

    match (input.input_ready, input.focus_ok) {
        (true, None) => rows.push(CheckRow {
            name: "Keyboard focus".into(),
            ok: false,
            detail: "This desktop cannot report keyboard focus.".into(),
            skipped: true,
        }),
        (true, Some(true)) => rows.push(CheckRow {
            name: "Keyboard focus".into(),
            ok: true,
            detail: "The active window was identified.".into(),
            skipped: false,
        }),
        _ => rows.push(CheckRow {
            name: "Keyboard focus".into(),
            ok: false,
            detail: "Check Accessibility / input access and focus a window.".into(),
            skipped: false,
        }),
    }

    let pt_ok = matches!((valid_display, input.pointer), (Some(d), Some([px, py])) if d.contains(px, py));
    rows.push(CheckRow {
        name: "Pointer".into(),
        ok: pt_ok,
        detail: if pt_ok {
            "Position checked without clicking.".into()
        } else {
            "Move the pointer onto the selected display.".into()
        },
        skipped: false,
    });

    let voice_row = if !input.mic_ready {
        CheckRow {
            name: "Voice".into(),
            ok: false,
            detail: "Check microphone access.".into(),
            skipped: false,
        }
    } else {
        match input.voice_local_ok {
            None => CheckRow {
                name: "Voice".into(),
                ok: true,
                detail: "Voice is off or handled remotely.".into(),
                skipped: false,
            },
            Some(true) => CheckRow {
                name: "Voice".into(),
                ok: true,
                detail: "Local speech recognition is ready.".into(),
                skipped: false,
            },
            Some(false) => CheckRow {
                name: "Voice".into(),
                ok: false,
                detail: "Local speech model is not installed or failed to respond.".into(),
                skipped: false,
            },
        }
    };
    rows.push(voice_row);

    rows
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_ready_passes() {
        let rows = run_computer_check(&ProbeInput {
            platform: "windows",
            restricted: false,
            screen_ready: true,
            input_ready: true,
            mic_ready: true,
            capture_ok: true,
            display: Some(DisplayGeom {
                x: 0.0,
                y: 0.0,
                width: 1920.0,
                height: 1080.0,
                scale: 1.0,
            }),
            focus_ok: Some(true),
            pointer: Some([100.0, 200.0]),
            voice_local_ok: Some(true),
        });
        assert_eq!(rows.len(), 5);
        assert!(rows.iter().all(|r| r.ok));
    }
}
