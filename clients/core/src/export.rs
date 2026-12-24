//! Redacted diagnostic & session export (no API keys, typed text, or pixels).

use serde::{Deserialize, Serialize};

use crate::diagnostics::CheckRow;
use crate::protocol::Mode;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportReport {
    pub client: String,
    pub platform: String,
    pub mode: Mode,
    pub capture_scope: String,
    pub steps_executed: usize,
    pub last_status: String,
    pub checks: Vec<CheckRow>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_error: Option<String>,
}

/// Scrub any accidental bearer/API token patterns before exporting.
pub fn redact_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for word in input.split_inclusive(char::is_whitespace) {
        let trimmed = word.trim();
        let looks_secret = trimmed.starts_with("sk-")
            || trimmed.starts_with("AIza")
            || trimmed.starts_with("ghp_")
            || (trimmed.len() >= 32 && trimmed.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
        if looks_secret {
            let ws_len = word.len() - word.trim_end().len();
            out.push_str("[REDACTED]");
            out.push_str(&word[word.len() - ws_len..]);
        } else {
            out.push_str(word);
        }
    }
    out
}

impl ExportReport {
    pub fn to_json_pretty(&self) -> Result<String, serde_json::Error> {
        let mut clean = self.clone();
        clean.last_error = clean.last_error.as_deref().map(redact_text);
        serde_json::to_string_pretty(&clean)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_api_keys_in_export() {
        let r = ExportReport {
            client: "screendive-windows/0.3".into(),
            platform: "windows".into(),
            mode: Mode::DryRun,
            capture_scope: "screen".into(),
            steps_executed: 4,
            last_status: "done".into(),
            checks: vec![],
            last_error: Some("auth failed with sk-1234567890abcdef1234567890abcdef".into()),
        };
        let json = r.to_json_pretty().unwrap();
        assert!(!json.contains("sk-1234567890"));
        assert!(json.contains("[REDACTED]"));
    }
}
