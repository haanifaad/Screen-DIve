//! Guided 3-step onboarding coach state machine for native Windows/Linux UIs.
//!
//! Displays practice prompts without touching user data or bypassing safety.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CoachCard {
    pub index: usize,
    pub total: usize,
    pub title: &'static str,
    pub prompt: &'static str,
    pub example_command: &'static str,
    pub completed: bool,
}

#[derive(Debug, Clone)]
pub struct CoachFlow {
    step: usize,
    completed: [bool; 3],
}

impl Default for CoachFlow {
    fn default() -> Self {
        Self {
            step: 0,
            completed: [false; 3],
        }
    }
}

impl CoachFlow {
    pub fn current(&self) -> CoachCard {
        let (title, prompt, example_command) = match self.step {
            0 => (
                "Try a local command",
                "Type or say 'scroll down' to move the page without calling any AI model.",
                "scroll down",
            ),
            1 => (
                "Inspect your setup",
                "Run 'check my computer' to verify screen capture, display bounds, and voice.",
                "check my computer",
            ),
            _ => (
                "Show numbered controls",
                "Type 'show numbers' in an app to label buttons locally before clicking.",
                "show numbers",
            ),
        };
        CoachCard {
            index: self.step,
            total: 3,
            title,
            prompt,
            example_command,
            completed: self.completed[self.step],
        }
    }

    pub fn mark_done(&mut self) {
        self.completed[self.step] = true;
    }

    pub fn next(&mut self) -> bool {
        if self.step + 1 < 3 {
            self.step += 1;
            true
        } else {
            false
        }
    }

    pub fn back(&mut self) -> bool {
        if self.step > 0 {
            self.step -= 1;
            true
        } else {
            false
        }
    }

    pub fn is_finished(&self) -> bool {
        self.completed.iter().all(|&c| c)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coach_steps_advance_and_complete() {
        let mut flow = CoachFlow::default();
        assert_eq!(flow.current().index, 0);
        flow.mark_done();
        assert!(flow.next());
        assert_eq!(flow.current().index, 1);
        flow.mark_done();
        assert!(flow.next());
        flow.mark_done();
        assert!(flow.is_finished());
        assert!(!flow.next());
    }
}
