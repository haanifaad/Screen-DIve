//! Sway and niri Wayland compositor IPC rules (pure, tested on any OS).
//!
//! Neither Sway nor niri allows independent pointer-movement verification
//! across arbitrary clients, so only explicit local `scroll` and `copy_region`
//! on a single active display are permitted here; keyboard and drive injection
//! are refused.

use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WaylandCompositor {
    Sway,
    Niri,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActiveWindow {
    pub id: i64,
    pub pid: u32,
}

pub fn detect_compositor(
    wayland_display: Option<&str>,
    xdg_current_desktop: Option<&str>,
    hyprland_sig: Option<&str>,
    sway_sock: Option<&str>,
    niri_sock: Option<&str>,
) -> Option<WaylandCompositor> {
    if wayland_display.unwrap_or("").is_empty() || !hyprland_sig.unwrap_or("").is_empty() {
        return None;
    }
    let desktops: Vec<String> = xdg_current_desktop
        .unwrap_or("")
        .to_lowercase()
        .split(':')
        .map(|s| s.trim().to_string())
        .collect();
    if desktops.iter().any(|d| d == "gnome" || d == "hyprland") {
        return None;
    }
    let is_niri = desktops.iter().any(|d| d == "niri");
    let is_sway = desktops.iter().any(|d| d == "sway");
    if is_niri == is_sway {
        return None;
    }
    if is_niri && !niri_sock.unwrap_or("").is_empty() {
        return Some(WaylandCompositor::Niri);
    }
    if is_sway && !sway_sock.unwrap_or("").is_empty() {
        return Some(WaylandCompositor::Sway);
    }
    None
}

pub fn parse_active_outputs(compositor: WaylandCompositor, json_str: &str) -> Result<Vec<String>, String> {
    let val: Value = serde_json::from_str(json_str).map_err(|_| "Cannot read Wayland outputs.".to_string())?;
    let mut names = Vec::new();
    match compositor {
        WaylandCompositor::Sway => {
            let arr = val.as_array().ok_or("Expected Sway outputs array.")?;
            for item in arr {
                if item.get("active").and_then(Value::as_bool) == Some(true) {
                    if let Some(name) = item.get("name").and_then(Value::as_str) {
                        if !name.is_empty() {
                            names.push(name.to_string());
                        }
                    }
                }
            }
        }
        WaylandCompositor::Niri => {
            let obj = val.as_object().ok_or("Expected niri outputs map.")?;
            for (key, item) in obj {
                if item.get("logical").is_some_and(|v| !v.is_null()) && !key.is_empty() {
                    names.push(key.clone());
                }
            }
        }
    }
    if names.len() != 1 {
        return Err("Use one active display on niri or Sway.".into());
    }
    Ok(names)
}

pub fn parse_focused_window(compositor: WaylandCompositor, json_str: &str, own_pid: u32) -> Result<ActiveWindow, String> {
    let val: Value = serde_json::from_str(json_str).map_err(|_| "Cannot read Wayland window.".to_string())?;
    let found = match compositor {
        WaylandCompositor::Niri => {
            if val.get("is_focused").and_then(Value::as_bool) != Some(true) {
                return Err("Focus a window before opening Screen Dive.".into());
            }
            extract_window(&val)
        }
        WaylandCompositor::Sway => find_sway_focused(&val),
    };
    let win = found.ok_or_else(|| "Focus a window before opening Screen Dive.".to_string())?;
    if win.pid == own_pid {
        return Err("Focus a window before opening Screen Dive.".into());
    }
    Ok(win)
}

fn extract_window(node: &Value) -> Option<ActiveWindow> {
    let id = node.get("id").and_then(Value::as_i64)?;
    let pid = node.get("pid").and_then(Value::as_u64).and_then(|p| u32::try_from(p).ok())?;
    (pid > 0).then_some(ActiveWindow { id, pid })
}

fn find_sway_focused(node: &Value) -> Option<ActiveWindow> {
    if node.get("focused").and_then(Value::as_bool) == Some(true) {
        if let Some(win) = extract_window(node) {
            return Some(win);
        }
    }
    for key in ["nodes", "floating_nodes"] {
        if let Some(arr) = node.get(key).and_then(Value::as_array) {
            for child in arr {
                if let Some(win) = find_sway_focused(child) {
                    return Some(win);
                }
            }
        }
    }
    None
}

pub fn validate_action(action: &str) -> Result<(), &'static str> {
    match action {
        "scroll" | "copy_region" => Ok(()),
        _ => Err("Unsupported action on experimental Sway/niri mode"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_niri_and_sway_safely() {
        assert_eq!(
            detect_compositor(Some("wayland-1"), Some("niri"), None, None, Some("/tmp/niri.sock")),
            Some(WaylandCompositor::Niri)
        );
        assert_eq!(
            detect_compositor(Some("wayland-1"), Some("sway"), None, Some("/tmp/sway.sock"), None),
            Some(WaylandCompositor::Sway)
        );
        assert_eq!(
            detect_compositor(Some("wayland-1"), Some("GNOME"), None, Some("/tmp/sway.sock"), None),
            None
        );
    }

    #[test]
    fn requires_single_display_and_refuses_typing() {
        assert!(parse_active_outputs(WaylandCompositor::Sway, r#"[{"name":"DP-1","active":true}]"#).is_ok());
        assert!(parse_active_outputs(WaylandCompositor::Sway, r#"[{"name":"DP-1","active":true},{"name":"HDMI-1","active":true}]"#).is_err());
        assert!(validate_action("scroll").is_ok());
        assert!(validate_action("type").is_err());
    }
}
