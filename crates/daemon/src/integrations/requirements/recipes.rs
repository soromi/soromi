//! What integrations need on the machine, and how each is put there on each system. This is the
//! only place a command that installs anything is written: the app picks one by name.

/// A system something can be installed on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Os {
    Macos,
    Linux,
    Windows,
}

impl Os {
    /// The one this is; `None` on any other.
    pub fn here() -> Option<Self> {
        match std::env::consts::OS {
            "macos" => Some(Os::Macos),
            "linux" => Some(Os::Linux),
            "windows" => Some(Os::Windows),
            _ => None,
        }
    }
}

/// A way to put something on the machine.
pub struct Install {
    pub id: &'static str,
    /// What it is called: the package manager, or the maker's own installer.
    pub label: &'static str,
    pub on: &'static [Os],
    /// A program it goes through, which has to be there already, and what that is called.
    pub needs: Option<(&'static str, &'static str)>,
    pub how: How,
}

pub enum How {
    /// Run as it is, with nothing in between.
    Command(&'static [&'static str]),
    /// A line for the shell: the makers' "download this and run it".
    Shell(&'static str),
    /// For the person to do: it needs their password, or clicks through an installer.
    Page(&'static str),
}

/// How something on the machine is signed in, for what has a login of its own.
pub struct SignIn {
    pub args: &'static [&'static str],
    pub status_args: &'static [&'static str],
    /// Whether that says it is signed in; `None` when it does not say.
    pub signed_in: fn(&str) -> Option<bool>,
    /// What it prints before the page to open (it may print other links first), and before the
    /// code that page shows.
    pub page_after: &'static str,
    pub code_after: &'static str,
}

/// A further look at a program that is there without being of use: Xcode's, which a Mac has even
/// without Xcode.
pub struct Probe {
    pub args: &'static [&'static str],
    /// Whether what it prints says it is of use.
    pub ok: fn(&str) -> bool,
}

/// Something an integration needs on the machine.
pub struct Recipe {
    pub id: &'static str,
    pub name: &'static str,
    /// What it is, in a line.
    pub about: &'static str,
    /// The systems it is for: on any other there is nothing of it to have.
    pub on: &'static [Os],
    /// The program looked for.
    pub program: &'static str,
    pub probe: Option<Probe>,
    /// Where it may be without being on the path, `~` for the home folder.
    pub dirs: &'static [&'static str],
    /// What is set while installing: to leave the person's shell settings alone, not to ask.
    pub env: &'static [(&'static str, &'static str)],
    pub installs: &'static [Install],
    pub sign_in: Option<SignIn>,
    pub docs: &'static str,
}

const BREW: Option<(&str, &str)> = Some(("brew", "Homebrew"));
const WINGET: Option<(&str, &str)> = Some(("winget", "winget"));
const UV: Option<(&str, &str)> = Some(("uv", "uv"));
const PIPX: Option<(&str, &str)> = Some(("pipx", "pipx"));
const CURL: Option<(&str, &str)> = Some(("curl", "curl"));
const POWERSHELL: Option<(&str, &str)> = Some(("powershell", "PowerShell"));

use Os::{Linux, Macos, Windows};

const EVERY: &[Os] = &[Macos, Linux, Windows];

/// Each recipe's ways to install are in the order they are offered: what can be undone by the same
/// tool first, the maker's own installer after, and what the person does themselves last.
pub static RECIPES: &[Recipe] = &[
    Recipe {
        id: "revyl",
        name: "Revyl CLI",
        about: "Runs the server, and uploads the builds it tests",
        on: EVERY,
        program: "revyl",
        probe: None,
        dirs: &["~/.revyl/bin", "~/.local/bin"],
        // Soromi finds it in its own folder: no need to touch the shell's settings.
        env: &[("REVYL_NO_MODIFY_PATH", "1")],
        installs: &[
            Install {
                id: "brew",
                label: "Homebrew",
                on: &[Macos, Linux],
                needs: BREW,
                how: How::Command(&["brew", "install", "RevylAI/tap/revyl"]),
            },
            Install {
                id: "script",
                label: "Revyl's installer",
                on: &[Macos, Linux],
                needs: CURL,
                how: How::Shell("curl -fsSL https://revyl.com/install.sh | sh"),
            },
            Install {
                id: "uv",
                label: "uv",
                on: &[Macos, Linux, Windows],
                needs: UV,
                how: How::Command(&["uv", "tool", "install", "revyl"]),
            },
            Install {
                id: "pipx",
                label: "pipx",
                on: &[Macos, Linux, Windows],
                needs: PIPX,
                how: How::Command(&["pipx", "install", "revyl"]),
            },
            Install {
                id: "powershell",
                label: "Revyl's installer",
                on: &[Windows],
                needs: POWERSHELL,
                how: How::Shell(
                    "irm https://raw.githubusercontent.com/RevylAI/revyl-cli/main/scripts/install.ps1 | iex",
                ),
            },
        ],
        sign_in: Some(SignIn {
            args: &["auth", "login"],
            status_args: &["auth", "status", "--json"],
            signed_in: revyl_signed_in,
            page_after: "Open this URL",
            code_after: "Code:",
        }),
        docs: "https://docs.revyl.com/install",
    },
    Recipe {
        id: "node",
        name: "Node.js",
        about: "Runs servers published as npm packages (npx)",
        on: EVERY,
        program: "npx",
        probe: None,
        dirs: &["/opt/homebrew/bin", "/usr/local/bin"],
        env: &[],
        installs: &[
            Install {
                id: "brew",
                label: "Homebrew",
                on: &[Macos, Linux],
                needs: BREW,
                how: How::Command(&["brew", "install", "node"]),
            },
            Install {
                id: "winget",
                label: "winget",
                on: &[Windows],
                needs: WINGET,
                how: How::Command(&["winget", "install", "-e", "--id", "OpenJS.NodeJS.LTS"]),
            },
            Install {
                id: "page",
                label: "nodejs.org",
                on: &[Macos, Linux, Windows],
                needs: None,
                how: How::Page("https://nodejs.org/en/download"),
            },
        ],
        sign_in: None,
        docs: "https://nodejs.org/en/download",
    },
    Recipe {
        id: "uv",
        name: "uv",
        about: "Runs servers published as Python packages (uvx)",
        on: EVERY,
        program: "uvx",
        probe: None,
        dirs: &["~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin"],
        env: &[("UV_NO_MODIFY_PATH", "1")],
        installs: &[
            Install {
                id: "brew",
                label: "Homebrew",
                on: &[Macos, Linux],
                needs: BREW,
                how: How::Command(&["brew", "install", "uv"]),
            },
            Install {
                id: "script",
                label: "Astral's installer",
                on: &[Macos, Linux],
                needs: CURL,
                how: How::Shell("curl -LsSf https://astral.sh/uv/install.sh | sh"),
            },
            Install {
                id: "winget",
                label: "winget",
                on: &[Windows],
                needs: WINGET,
                how: How::Command(&["winget", "install", "-e", "--id", "astral-sh.uv"]),
            },
        ],
        sign_in: None,
        docs: "https://docs.astral.sh/uv/getting-started/installation/",
    },
    Recipe {
        id: "docker",
        name: "Docker",
        about: "Runs servers published as containers",
        on: EVERY,
        program: "docker",
        probe: None,
        dirs: &["/usr/local/bin", "/opt/homebrew/bin"],
        env: &[],
        installs: &[Install {
            id: "page",
            label: "docker.com",
            on: &[Macos, Linux, Windows],
            needs: None,
            how: How::Page("https://docs.docker.com/get-docker/"),
        }],
        sign_in: None,
        docs: "https://docs.docker.com/get-docker/",
    },
    Recipe {
        id: "adb",
        name: "Android platform tools",
        about: "For Android phones and emulators (adb)",
        on: EVERY,
        program: "adb",
        probe: None,
        // Where Android Studio puts them on each system, and the servers look besides the path.
        dirs: &[
            "~/Library/Android/sdk/platform-tools",
            "~/Android/Sdk/platform-tools",
            "~/AppData/Local/Android/Sdk/platform-tools",
            "/opt/homebrew/bin",
            "/usr/local/bin",
        ],
        env: &[],
        installs: &[
            Install {
                id: "brew",
                label: "Homebrew",
                on: &[Macos],
                needs: BREW,
                how: How::Command(&["brew", "install", "--cask", "android-platform-tools"]),
            },
            Install {
                id: "winget",
                label: "winget",
                on: &[Windows],
                needs: WINGET,
                how: How::Command(&["winget", "install", "-e", "--id", "Google.PlatformTools"]),
            },
            Install {
                id: "page",
                label: "developer.android.com",
                on: EVERY,
                needs: None,
                how: How::Page("https://developer.android.com/tools/releases/platform-tools"),
            },
        ],
        sign_in: None,
        docs: "https://developer.android.com/tools/releases/platform-tools",
    },
    Recipe {
        id: "xcode",
        name: "Xcode",
        about: "For iOS simulators, and to sign what goes on an iPhone",
        on: &[Macos],
        program: "xcode-select",
        // Only says which tools are chosen: asking Xcode's own would offer to install them.
        probe: Some(Probe {
            args: &["-p"],
            ok: is_xcode,
        }),
        dirs: &[],
        env: &[],
        installs: &[Install {
            id: "page",
            label: "the App Store",
            on: &[Macos],
            needs: None,
            how: How::Page("https://apps.apple.com/app/xcode/id497799835"),
        }],
        sign_in: None,
        docs: "https://developer.apple.com/xcode/",
    },
];

pub fn recipe(id: &str) -> Option<&'static Recipe> {
    RECIPES.iter().find(|recipe| recipe.id == id)
}

impl Install {
    /// The command, as it is shown before it is run; `None` for what the person does.
    pub fn command_line(&self) -> Option<String> {
        match self.how {
            How::Command(words) => Some(words.join(" ")),
            How::Shell(line) => Some(line.to_string()),
            How::Page(_) => None,
        }
    }

    /// The page it is done from, for what the person does.
    pub fn page(&self) -> Option<&'static str> {
        match self.how {
            How::Page(url) => Some(url),
            _ => None,
        }
    }

    /// What is run: exactly what `command_line` shows, by the shell where it is a line for one.
    pub fn run(&self) -> Option<(String, Vec<String>)> {
        let strings = |words: &[&str]| words.iter().map(|word| word.to_string()).collect();
        match self.how {
            How::Command([program, args @ ..]) => Some((program.to_string(), strings(args))),
            How::Shell(line) if cfg!(windows) => Some((
                "powershell".to_string(),
                strings(&["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", line]),
            )),
            How::Shell(line) => Some(("sh".to_string(), strings(&["-c", line]))),
            How::Command([]) | How::Page(_) => None,
        }
    }
}

/// `revyl auth status --json`: `{"authenticated": true, …}`, or false, ending well either way.
fn revyl_signed_in(output: &str) -> Option<bool> {
    let value: serde_json::Value = serde_json::from_str(output.trim()).ok()?;
    let signed_in = value.get("authenticated")?.as_bool()?;
    let expired = value.get("expired").and_then(serde_json::Value::as_bool);
    Some(signed_in && expired != Some(true))
}

/// `xcode-select -p` names a folder of Xcode's (`/Applications/Xcode.app/Contents/Developer`), and
/// not of the command line tools alone, which have no simulators.
fn is_xcode(output: &str) -> bool {
    output.trim().ends_with(".app/Contents/Developer")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn everything_needed_can_be_had_on_every_system() {
        for recipe in RECIPES {
            for &os in recipe.on {
                let ways: Vec<&Install> = recipe
                    .installs
                    .iter()
                    .filter(|install| install.on.contains(&os))
                    .collect();
                assert!(!ways.is_empty(), "{} on {os:?}", recipe.id);
                for install in &ways {
                    let same = ways.iter().filter(|other| other.id == install.id).count();
                    assert_eq!(same, 1, "{} of {} on {os:?}", install.id, recipe.id);
                }
            }
            assert!(recipe.docs.starts_with("https://"), "{}", recipe.id);
        }
    }

    #[test]
    fn what_is_run_is_what_is_shown_and_never_as_another_user() {
        for install in RECIPES.iter().flat_map(|recipe| recipe.installs) {
            let Some((program, args)) = install.run() else {
                assert!(
                    install
                        .page()
                        .is_some_and(|url| url.starts_with("https://"))
                );
                continue;
            };
            let shown = install.command_line().unwrap();
            let run = match install.how {
                How::Shell(_) => args.last().unwrap().clone(),
                _ => [vec![program], args].concat().join(" "),
            };
            assert_eq!(run, shown);
            assert!(!shown.contains("sudo"), "{shown}");
            assert!(!shown.contains("http://"), "{shown}");
        }
    }

    #[test]
    fn the_command_line_tools_alone_are_not_xcode() {
        assert!(is_xcode("/Applications/Xcode.app/Contents/Developer\n"));
        assert!(is_xcode("/Applications/Xcode-beta.app/Contents/Developer"));
        assert!(!is_xcode("/Library/Developer/CommandLineTools\n"));
        assert!(!is_xcode(""));
    }

    #[test]
    fn revyl_says_whether_it_is_signed_in() {
        assert_eq!(
            revyl_signed_in("{\n  \"authenticated\": false\n}\n"),
            Some(false)
        );
        assert_eq!(
            revyl_signed_in(r#"{"authenticated":true,"email":"a@b.c","expired":false}"#),
            Some(true)
        );
        assert_eq!(
            revyl_signed_in(r#"{"authenticated":true,"expired":true}"#),
            Some(false)
        );
        assert_eq!(revyl_signed_in("Error: no network"), None);
    }
}
