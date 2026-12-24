//! Signed update manifest types & semver comparison for Rust clients.
//!
//! Mirrors `src/screendive/update.py` so Windows and Linux clients can
//! validate `screendive-update.json` payloads locally before delegating
//! verified downloads to `screendive update download`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

pub const MANIFEST_NAME: &str = "screendive-update.json";
pub const SIGNATURE_NAME: &str = "screendive-update.json.sig";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlatformAsset {
    pub name: String,
    pub sha256: String,
    pub size: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub team_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub publisher: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateManifest {
    pub schema: u32,
    pub version: String,
    pub tag: String,
    pub published: String,
    pub notes_url: String,
    pub assets: BTreeMap<String, PlatformAsset>,
}

pub fn parse_semver(v: &str) -> Option<(u32, u32, u32)> {
    let clean = v.strip_prefix('v').unwrap_or(v);
    let mut parts = clean.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next()?.parse::<u32>().ok()?;
    let patch = parts.next()?.parse::<u32>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    match (parse_semver(current), parse_semver(candidate)) {
        (Some(cur), Some(cand)) => cand > cur,
        _ => false,
    }
}

impl UpdateManifest {
    pub fn validate(&self, platform_key: &str) -> Result<&PlatformAsset, &'static str> {
        if self.schema != 1 {
            return Err("unsupported manifest schema");
        }
        if parse_semver(&self.version).is_none() {
            return Err("invalid manifest version");
        }
        if self.tag != format!("v{}", self.version) {
            return Err("manifest tag mismatch");
        }
        let asset = self.assets.get(platform_key).ok_or("no asset for platform")?;
        if asset.sha256.len() != 64 || !asset.sha256.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
            return Err("invalid asset sha256");
        }
        if asset.size == 0 {
            return Err("invalid asset size");
        }
        Ok(asset)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_semver_and_manifest() {
        assert!(is_newer_version("0.3.0", "0.3.1"));
        assert!(!is_newer_version("0.3.0", "0.3.0"));
        assert!(!is_newer_version("0.3.1", "0.3.0"));

        let mut assets = BTreeMap::new();
        assets.insert(
            "windows-x64".into(),
            PlatformAsset {
                name: "ScreenDive-0.3.1-x64.msi".into(),
                sha256: "a".repeat(64),
                size: 1024,
                team_id: None,
                publisher: Some("Zohin-X".into()),
            },
        );
        let m = UpdateManifest {
            schema: 1,
            version: "0.3.1".into(),
            tag: "v0.3.1".into(),
            published: "2026-12-24T00:00:00Z".into(),
            notes_url: "https://github.com/Zohin-X/screen-dive/releases/tag/v0.3.1".into(),
            assets,
        };
        assert!(m.validate("windows-x64").is_ok());
        assert!(m.validate("linux-x86_64").is_err());
    }
}
