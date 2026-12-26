//! Texts that strangers have written.

/// Longest name of a server that is shown.
const MAX_CHARS: usize = 100;

/// Removes characters that could reorder the line, hide something or break the
/// layout, and shortens the rest.
pub fn clean(text: &str) -> String {
    let is_harmful = |c: char| {
        c.is_control()
            || matches!(c, '\u{ad}' | '\u{61c}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}'
                | '\u{2060}'..='\u{206f}' | '\u{feff}')
    };
    let kept: String = text.chars().filter(|c| !is_harmful(*c)).collect();
    let words: Vec<_> = kept.split_whitespace().collect();
    words.join(" ").chars().take(MAX_CHARS).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_cannot_disturb_the_list() {
        assert_eq!(clean("  a\u{202e}b   c "), "ab c");
        assert_eq!(clean("Сервер №1 🎮"), "Сервер №1 🎮");
        assert_eq!(clean(&"x".repeat(500)).len(), MAX_CHARS);
    }
}
