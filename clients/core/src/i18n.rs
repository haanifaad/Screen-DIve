//! Closed 74-language registry & localized voice stop/shortcut matching.
//!
//! Mirrors OpenSky's closed-list design: never interpolate raw user settings
//! into model instructions or Whisper parameters.

use std::collections::HashSet;
use std::sync::LazyLock;

const WHISPER_CODES: &[&str] = &[
    "af", "am", "ar", "as", "az", "ba", "be", "bg", "bn", "bo", "br", "bs",
    "ca", "cs", "cy", "da", "de", "el", "en", "es", "et", "eu", "fa", "fi",
    "fr", "gl", "gu", "ha", "haw", "he", "hi", "hr", "ht", "hu", "hy", "id",
    "is", "it", "ja", "jw", "ka", "kk", "km", "kn", "ko", "la", "lb", "ln",
    "lo", "lt", "lv", "mg", "mi", "mk", "ml", "mn", "mr", "ms", "mt", "my",
    "ne", "nl", "nn", "no", "oc", "pa", "pl", "ps", "pt", "ro", "ru", "sa",
    "sd", "si", "sk", "sl", "sn", "so", "sq", "sr", "su", "sv", "sw", "ta",
    "te", "tg", "th", "tk", "tl", "tr", "tt", "uk", "ur", "uz", "vi", "yi",
    "yo", "zh", "fo",
];

const EXTRA_CODES: &[&str] = &[
    "ab", "ace", "ak", "ast", "awa", "az-Arab", "bal", "ban", "bem", "bho",
    "bm", "brx", "ckb", "co", "cv", "doi", "dyo", "dv", "dz", "ee", "eo",
    "ff", "fil", "fon", "fy", "ga", "gd", "gom", "gsw", "hil", "hmn", "ig",
    "ilo", "jv", "kab", "kam", "kg", "ki", "kok", "kr", "ks", "ku", "ky",
    "lg", "lu", "lua", "luo", "mai", "mni", "mos", "nd", "nds", "new", "nso",
    "ny", "om", "or", "os", "pcm", "raj", "rn", "rw", "sat", "sc", "scn",
    "se", "sg", "ss", "st", "syr", "ti", "tn", "ts", "ug", "ve", "wal", "wo",
    "xh", "yue", "za", "zgh", "zu", "zh-Hans", "zh-Hant", "pt-BR", "pt-PT",
    "sr-Latn", "pa-Arab", "nb",
];

static SUPPORTED: LazyLock<HashSet<&'static str>> = LazyLock::new(|| {
    let mut set: HashSet<&'static str> = WHISPER_CODES.iter().copied().collect();
    set.extend(EXTRA_CODES.iter().copied());
    for deprecated in ["tl", "jw", "no"] {
        set.remove(deprecated);
    }
    set
});

static WHISPER_SET: LazyLock<HashSet<&'static str>> =
    LazyLock::new(|| WHISPER_CODES.iter().copied().collect());

pub fn language_code(value: &str) -> &str {
    if SUPPORTED.contains(value) {
        value
    } else {
        "auto"
    }
}

pub fn whisper_language(value: &str) -> Option<&str> {
    let id = language_code(value);
    if id == "auto" {
        return Some("auto");
    }
    let base = id.split('-').next().unwrap_or(id);
    let token = match base {
        "fil" => "tl",
        "jv" => "jw",
        "nb" => "no",
        other => other,
    };
    WHISPER_SET.contains(token).then_some(token)
}

pub fn is_spoken_stop(text: &str) -> bool {
    let clean = text
        .trim()
        .trim_end_matches(['.', '!', '?', '。', '！', '？'])
        .to_lowercase();
    matches!(
        clean.as_str(),
        "stop" | "stop listening" | "停止" | "停止聆听" | "停止聆聽" | "중지" | "듣기 중지"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_closed_language_list() {
        assert_eq!(language_code("en"), "en");
        assert_eq!(language_code("zh-Hans"), "zh-Hans");
        assert_eq!(language_code("inject-prompt"), "auto");
        assert_eq!(whisper_language("fil"), Some("tl"));
        assert_eq!(whisper_language("auto"), Some("auto"));
        assert!(is_spoken_stop("Stop listening."));
        assert!(is_spoken_stop("停止"));
    }
}
