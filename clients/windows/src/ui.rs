//! Native Windows UI state & tray/bar contract (no Electron).
//!
//! Coordinates the Windows system tray icon, floating command bar, disclosure
//! consent prompt, and per-action confirmation dialog without duplicating any
//! safety or planning logic from `screendive-client-core`.

use screendive_client_core::protocol::Mode;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BarStatus {
    Idle,
    Listening,
    Thinking,
    Working,
    Paused,
    WaitingForConfirmation,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingConfirm {
    pub confirm_id: String,
    pub summary: String,
    pub irreversible: bool,
}

#[derive(Debug, Clone)]
pub struct NativeBarState {
    pub visible: bool,
    pub status: BarStatus,
    pub mode: Mode,
    pub target_app: Option<String>,
    pub consent_accepted: bool,
    pub pending_confirm: Option<PendingConfirm>,
    pub last_reply: Option<String>,
}

impl Default for NativeBarState {
    fn default() -> Self {
        Self {
            visible: false,
            status: BarStatus::Idle,
            mode: Mode::DryRun,
            target_app: None,
            consent_accepted: false,
            pending_confirm: None,
            last_reply: None,
        }
    }
}

impl NativeBarState {
    pub fn show_bar(&mut self) {
        self.visible = true;
    }

    pub fn hide_bar(&mut self) {
        self.visible = false;
        if self.status == BarStatus::Listening {
            self.status = BarStatus::Idle;
        }
    }

    pub fn request_confirm(&mut self, confirm_id: String, summary: String, irreversible: bool) {
        self.status = BarStatus::WaitingForConfirmation;
        self.pending_confirm = Some(PendingConfirm {
            confirm_id,
            summary,
            irreversible,
        });
    }

    pub fn resolve_confirm(&mut self) -> Option<PendingConfirm> {
        self.status = BarStatus::Working;
        self.pending_confirm.take()
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bar_state_transitions_and_confirm() {
        let mut bar = NativeBarState::default();
        assert!(!bar.visible);
        bar.show_bar();
        assert!(bar.visible);
        bar.request_confirm("c1".into(), "Send email".into(), true);
        assert_eq!(bar.status, BarStatus::WaitingForConfirmation);
        let c = bar.resolve_confirm().unwrap();
        assert_eq!(c.confirm_id, "c1");
        assert_eq!(bar.status, BarStatus::Working);
        bar.hide_bar();
        assert!(!bar.visible);
    }
}
