//! Linux window-manager & compositor detection (X11, GNOME Wayland, Hyprland, Sway, niri).
//!
//! Provides safe, read-only environment & IPC detection for multiple Linux
//! window managers without assuming identical capabilities across compositors.

use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LinuxDesktop {
    X11,
    GnomeWayland,
    Hyprland,
    Sway,
    Niri,
    WaylandOther,
}

pub fn detect_desktop(
    wayland_display: Option<&str>,
    x11_display: Option<&str>,
    xdg_current_desktop: Option<&str>,
    hyprland_sig: Option<&str>,
    sway_sock: Option<&str>,
    niri_sock: Option<&str>,
) -> LinuxDesktop {
    if wayland_display.unwrap_or("").is_empty() {
        let _ = x11_display;
        return LinuxDesktop::X11;
    }
    if !hyprland_sig.unwrap_or("").is_empty() {
        return LinuxDesktop::Hyprland;
    }
    let desktops: Vec<String> = xdg_current_desktop
        .unwrap_or("")
        .to_lowercase()
        .split(':')
        .map(|s| s.trim().to_string())
        .collect();
    if desktops.iter().any(|d| d == "gnome") {
        return LinuxDesktop::GnomeWayland;
    }
    if desktops.iter().any(|d| d == "hyprland") {
        return LinuxDesktop::Hyprland;
    }
    if desktops.iter().any(|d| d == "niri") && !niri_sock.unwrap_or("").is_empty() {
        return LinuxDesktop::Niri;
    }
    if desktops.iter().any(|d| d == "sway") && !sway_sock.unwrap_or("").is_empty() {
        return LinuxDesktop::Sway;
    }
    LinuxDesktop::WaylandOther
}

/// Parse `hyprctl activewindow -j` into `(address, pid)`.
pub fn parse_hyprland_active_window(json_str: &str, own_pid: u32) -> Result<(String, u32), String> {
    let val: Value = serde_json::from_str(json_str).map_err(|_| "Cannot read Hyprland window.".to_string())?;
    let addr = val
        .get("address")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Focus a window before opening Screen Dive.".to_string())?;
    let pid = val
        .get("pid")
        .and_then(Value::as_u64)
        .and_then(|p| u32::try_from(p).ok())
        .filter(|&p| p > 0)
        .ok_or_else(|| "Focus a window before opening Screen Dive.".to_string())?;
    if pid == own_pid {
        return Err("Focus a window before opening Screen Dive.".into());
    }
    Ok((addr.to_string(), pid))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_all_linux_desktops() {
        assert_eq!(
            detect_desktop(None, Some(":0"), Some("XFCE"), None, None, None),
            LinuxDesktop::X11
        );
        assert_eq!(
            detect_desktop(Some("wayland-0"), None, Some("Hyprland"), Some("sig123"), None, None),
            LinuxDesktop::Hyprland
        );
        assert_eq!(
            detect_desktop(Some("wayland-0"), None, Some("GNOME"), None, None, None),
            LinuxDesktop::GnomeWayland
        );
        assert_eq!(
            detect_desktop(Some("wayland-0"), None, Some("sway"), None, Some("/tmp/s"), None),
            LinuxDesktop::Sway
        );
        assert_eq!(
            detect_desktop(Some("wayland-0"), None, Some("niri"), None, None, Some("/tmp/n")),
            LinuxDesktop::Niri
        );
    }

    #[test]
    fn parses_hyprland_window() {
        let win = parse_hyprland_active_window(r#"{"address":"0x1234","pid":555}"#, 999).unwrap();
        assert_eq!(win, ("0x1234".into(), 555));
        assert!(parse_hyprland_active_window(r#"{"address":"0x1234","pid":999}"#, 999).is_err());
    }
}
