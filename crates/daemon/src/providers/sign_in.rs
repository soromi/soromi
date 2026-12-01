//! What a provider's own sign-in command asks of the person, read from what it prints: the
//! provider says how to run it (`Provider::sign_in_args`) and how to read it
//! (`Provider::sign_in_prompt`); these are the pieces each reading is made of.

/// What the person has to do to finish a sign-in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SignInPrompt {
    /// The page to sign in on.
    pub url: String,
    /// A one-time code to enter on that page.
    pub code: Option<String>,
    /// The page ends by showing a code, which the command waits to be typed back.
    pub paste: bool,
    /// The command opened this computer's browser on its own page, and finishes by itself once
    /// signed in there.
    pub opened: bool,
}

/// A terminal's output as the text it shows: without its escape sequences (colours, cursor moves,
/// and the hyperlinks a link is wrapped in, whose text is the link again) or carriage returns.
pub fn terminal_text(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut chars = raw.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\u{1b}' => match chars.next() {
                // CSI: up to its final byte.
                Some('[') => {
                    for c in chars.by_ref() {
                        if ('@'..='~').contains(&c) {
                            break;
                        }
                    }
                }
                // OSC (a hyperlink's target, a title): up to BEL or ESC \.
                Some(']') => {
                    while let Some(c) = chars.next() {
                        if c == '\u{7}' {
                            break;
                        }
                        if c == '\u{1b}' && chars.peek() == Some(&'\\') {
                            chars.next();
                            break;
                        }
                    }
                }
                // Any other escape is two characters long.
                _ => {}
            },
            '\r' => {}
            _ => out.push(c),
        }
    }
    out
}

/// The first web link after `marker`, if it has been printed yet.
pub fn link_after(text: &str, marker: &str) -> Option<String> {
    let rest = &text[text.find(marker)? + marker.len()..];
    let start = rest.find("https://")?;
    let link: String = rest[start..]
        .chars()
        .take_while(|c| !c.is_whitespace())
        .collect();
    // A link still being printed has nothing after it yet.
    rest[start + link.len()..].chars().next()?;
    Some(link)
}

/// The first line with something on it after the line holding `marker`, trimmed.
pub fn line_after(text: &str, marker: &str) -> Option<String> {
    let rest = &text[text.find(marker)?..];
    rest.lines()
        .skip(1)
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_hyperlink_reads_as_its_text() {
        let raw = "visit: \u{1b}]8;;https://a.example/x?y=1\u{1b}\\https://a.example/x?y=1\u{1b}]8;;\u{1b}\\\r\n\u{1b}[1mPaste\u{1b}[22m >";
        assert_eq!(
            terminal_text(raw),
            "visit: https://a.example/x?y=1\nPaste >"
        );
    }

    #[test]
    fn a_link_counts_once_it_is_whole() {
        assert_eq!(link_after("visit: https://a.example/x", "visit:"), None);
        assert_eq!(
            link_after("visit: https://a.example/x\n", "visit:").as_deref(),
            Some("https://a.example/x")
        );
        assert_eq!(link_after("nothing yet", "visit:"), None);
    }

    #[test]
    fn the_line_after_a_heading() {
        let text = "2. Enter this one-time code\n   ABCD-12345\n";
        assert_eq!(
            line_after(text, "one-time code").as_deref(),
            Some("ABCD-12345")
        );
        assert_eq!(
            line_after("2. Enter this one-time code\n", "one-time code"),
            None
        );
    }
}
