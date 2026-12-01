//! Pull requests from the GitHub CLI (`gh`), for the Code review tab: the ones that concern the
//! person in a repository, and one in full. Read-only, as whoever the CLI is signed in as; Soromi
//! keeps no token of its own. Like `git.rs` this shells out, but every call here goes to the
//! network, so callers keep it off the message loop, and a repository's list is remembered for a
//! minute between asks.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use reqwest::Url;

use serde_json::Value;
use soromi_protocol::{
    CheckState, MergeState, PullCommentKind, PullRequestComment, PullRequestDetail,
    PullRequestSummary, ReviewDecision,
};

/// How long a repository's list is remembered before `gh` is asked again.
const LIST_TTL: Duration = Duration::from_secs(60);
/// The most pull requests taken per search.
const LIMIT: &str = "50";
/// What a summary is made of, as `gh` names the fields.
const SUMMARY_FIELDS: &str = "number,title,url,author,baseRefName,headRefName,additions,deletions,\
changedFiles,isDraft,updatedAt,reviewDecision,mergeable,reviewRequests,statusCheckRollup";
/// The searches whose results make the list: the person's own, and the ones they were asked to
/// review.
const SEARCHES: [&str; 2] = ["author:@me", "review-requested:@me"];

const NOT_SIGNED_IN: &str = "Sign in to GitHub first: run `gh auth login` in a terminal.";
const NOT_GITHUB: &str = "This folder is not a GitHub repository.";
/// How long a picture may take to come.
const FETCH_LIMIT: Duration = Duration::from_secs(20);
/// The largest picture fetched for a viewport.
const MAX_IMAGE: u64 = 8 * 1024 * 1024;

/// A repository's pull requests as the list shows them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PullRequests {
    /// The repository, as `owner/name`.
    pub repo: String,
    /// Who the CLI is signed in as (their login).
    pub viewer: String,
    pub pulls: Vec<PullRequestSummary>,
}

fn cache() -> &'static Mutex<HashMap<PathBuf, (Instant, PullRequests)>> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, (Instant, PullRequests)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Runs `gh` in `dir` and gives what it printed, or what is wrong in words for the person.
fn gh(dir: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new("gh")
        .args(args)
        .current_dir(dir)
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .output()
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                "The GitHub CLI (gh) is not installed. Install it, then run `gh auth login`."
                    .to_string()
            } else {
                format!("Couldn't run gh: {error}")
            }
        })?;
    if output.status.success() {
        return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    let lower = stderr.to_lowercase();
    if lower.contains("gh auth login") || lower.contains("not logged in") {
        return Err(NOT_SIGNED_IN.into());
    }
    if lower.contains("no git remotes")
        || lower.contains("not a git repository")
        || lower.contains("could not determine base repo")
        || lower.contains("none of the git remotes")
    {
        return Err(NOT_GITHUB.into());
    }
    Err(stderr
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("gh failed")
        .to_string())
}

/// Who the CLI is signed in as (their login), remembered once known.
fn viewer(dir: &Path) -> Result<String, String> {
    static VIEWER: Mutex<Option<String>> = Mutex::new(None);
    if let Some(login) = VIEWER.lock().unwrap().clone() {
        return Ok(login);
    }
    let login = gh(dir, &["api", "user", "--jq", ".login"])?
        .trim()
        .to_string();
    if login.is_empty() {
        return Err(NOT_SIGNED_IN.into());
    }
    *VIEWER.lock().unwrap() = Some(login.clone());
    Ok(login)
}

/// The repository `dir` is a checkout of, as `owner/name`.
fn repo(dir: &Path) -> Result<String, String> {
    let name = gh(
        dir,
        &[
            "repo",
            "view",
            "--json",
            "nameWithOwner",
            "--jq",
            ".nameWithOwner",
        ],
    )?
    .trim()
    .to_string();
    if name.is_empty() {
        return Err(NOT_GITHUB.into());
    }
    Ok(name)
}

/// The open pull requests of the repository at `dir` that concern the person: theirs, and the ones
/// they were asked to review, most recently changed first. Remembered for a minute; `fresh` asks
/// again regardless.
pub fn list(dir: &Path, fresh: bool) -> Result<PullRequests, String> {
    let key = dir.to_path_buf();
    if !fresh
        && let Some((at, found)) = cache().lock().unwrap().get(&key)
        && at.elapsed() < LIST_TTL
    {
        return Ok(found.clone());
    }
    let viewer = viewer(dir)?;
    let repo = repo(dir)?;
    let mut pulls: Vec<PullRequestSummary> = Vec::new();
    for search in SEARCHES {
        let out = gh(
            dir,
            &[
                "pr",
                "list",
                "--state",
                "open",
                "--limit",
                LIMIT,
                "--search",
                search,
                "--json",
                SUMMARY_FIELDS,
            ],
        )?;
        let items: Vec<Value> = serde_json::from_str(&out).map_err(unreadable)?;
        for item in &items {
            let one = summary(item, &viewer);
            if !pulls.iter().any(|known| known.number == one.number) {
                pulls.push(one);
            }
        }
    }
    pulls.sort_by_key(|pull| std::cmp::Reverse(pull.updated_at));
    let found = PullRequests {
        repo,
        viewer,
        pulls,
    };
    cache()
        .lock()
        .unwrap()
        .insert(key, (Instant::now(), found.clone()));
    Ok(found)
}

/// One pull request of the repository at `dir` in full: its summary, its description, and its
/// remarks (conversation comments, reviews with their verdicts, notes on lines), oldest first.
pub fn detail(dir: &Path, number: u32) -> Result<PullRequestDetail, String> {
    let viewer = viewer(dir)?;
    let number_arg = number.to_string();
    let fields = format!("{SUMMARY_FIELDS},body,comments,reviews");
    let out = gh(dir, &["pr", "view", &number_arg, "--json", &fields])?;
    let item: Value = serde_json::from_str(&out).map_err(unreadable)?;
    let summary = summary(&item, &viewer);
    let body = text(&item, "body");

    let mut comments: Vec<PullRequestComment> = items(&item, "comments")
        .iter()
        .map(|comment| PullRequestComment {
            author: login(&comment["author"]),
            body: text(comment, "body"),
            created_at: when(&text(comment, "createdAt")),
            kind: PullCommentKind::Comment,
            path: None,
        })
        .collect();
    for review in items(&item, "reviews") {
        let kind = match text(&review, "state").as_str() {
            "APPROVED" => PullCommentKind::Approved,
            "CHANGES_REQUESTED" => PullCommentKind::ChangesRequested,
            _ => PullCommentKind::Reviewed,
        };
        let body = text(&review, "body");
        // A review that neither says anything nor gives a verdict is only noise.
        if body.trim().is_empty() && kind == PullCommentKind::Reviewed {
            continue;
        }
        comments.push(PullRequestComment {
            author: login(&review["author"]),
            body,
            created_at: when(&text(&review, "submittedAt")),
            kind,
            path: None,
        });
    }
    // Notes on lines come from the REST API; the CLI's view of a pull request has none.
    let path = format!("repos/{{owner}}/{{repo}}/pulls/{number}/comments?per_page=100");
    if let Ok(out) = gh(dir, &["api", &path])
        && let Ok(notes) = serde_json::from_str::<Vec<Value>>(&out)
    {
        for note in &notes {
            comments.push(PullRequestComment {
                author: login(&note["user"]),
                body: text(note, "body"),
                created_at: when(&text(note, "created_at")),
                kind: PullCommentKind::Comment,
                path: Some(text(note, "path")).filter(|path| !path.is_empty()),
            });
        }
    }
    comments.sort_by_key(|comment| comment.created_at);

    Ok(PullRequestDetail {
        summary,
        body,
        comments,
    })
}

fn unreadable(error: serde_json::Error) -> String {
    format!("Couldn't read gh's answer: {error}")
}

/// A pull request as `gh` describes it, read into a summary. `viewer` is who the CLI is signed in
/// as, for whose it is and who is asked to review it.
fn summary(item: &Value, viewer: &str) -> PullRequestSummary {
    let title = text(item, "title");
    let head = text(item, "headRefName");
    let author = login(&item["author"]);
    PullRequestSummary {
        number: number(item, "number"),
        url: text(item, "url"),
        base: text(item, "baseRefName"),
        additions: number(item, "additions"),
        deletions: number(item, "deletions"),
        changed_files: number(item, "changedFiles"),
        draft: item["isDraft"].as_bool().unwrap_or(false),
        updated_at: when(&text(item, "updatedAt")),
        review: match text(item, "reviewDecision").as_str() {
            "APPROVED" => ReviewDecision::Approved,
            "CHANGES_REQUESTED" => ReviewDecision::ChangesRequested,
            "REVIEW_REQUIRED" => ReviewDecision::ReviewRequired,
            _ => ReviewDecision::None,
        },
        checks: checks(&items(item, "statusCheckRollup")),
        merge: match text(item, "mergeable").as_str() {
            "MERGEABLE" => MergeState::Mergeable,
            "CONFLICTING" => MergeState::Conflicting,
            _ => MergeState::Unknown,
        },
        review_requested: items(item, "reviewRequests")
            .iter()
            .any(|request| login(request) == viewer),
        mine: author == viewer,
        ticket: ticket(&head).or_else(|| ticket(&title)),
        author,
        title,
        head,
    }
}

/// How a pull request's checks stand, from its rollup: check runs (`status`/`conclusion`) and
/// commit statuses (`state`) together. One failure fails it; anything still going holds it.
fn checks(rollup: &[Value]) -> CheckState {
    if rollup.is_empty() {
        return CheckState::None;
    }
    let mut pending = false;
    for item in rollup {
        let status = text(item, "status");
        let conclusion = text(item, "conclusion");
        let state = text(item, "state");
        if matches!(
            conclusion.as_str(),
            "FAILURE" | "TIMED_OUT" | "CANCELLED" | "ACTION_REQUIRED" | "STARTUP_FAILURE"
        ) || matches!(state.as_str(), "FAILURE" | "ERROR")
        {
            return CheckState::Failing;
        }
        if (!status.is_empty() && status != "COMPLETED")
            || matches!(state.as_str(), "PENDING" | "EXPECTED")
        {
            pending = true;
        }
    }
    if pending {
        CheckState::Pending
    } else {
        CheckState::Passing
    }
}

/// A ticket named in `text`, as issue trackers name them: capital letters, a dash, digits
/// (`BKR-118`), standing on its own.
pub fn ticket(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let starts_word = i == 0 || !bytes[i - 1].is_ascii_alphanumeric();
        if !(starts_word && bytes[i].is_ascii_uppercase()) {
            i += 1;
            continue;
        }
        let start = i;
        while i < bytes.len() && bytes[i].is_ascii_uppercase() {
            i += 1;
        }
        if i - start < 2 || i >= bytes.len() || bytes[i] != b'-' {
            continue;
        }
        let mut end = i + 1;
        while end < bytes.len() && bytes[end].is_ascii_digit() {
            end += 1;
        }
        if end > i + 1 && (end == bytes.len() || !bytes[end].is_ascii_alphanumeric()) {
            return Some(text[start..end].to_string());
        }
    }
    None
}

/// An RFC 3339 time as `gh` prints them, in Unix seconds; 0 for one that does not read.
fn when(stamp: &str) -> u32 {
    chrono::DateTime::parse_from_rfc3339(stamp)
        .map(|time| time.timestamp().clamp(0, i64::from(u32::MAX)) as u32)
        .unwrap_or(0)
}

fn text(value: &Value, key: &str) -> String {
    value[key].as_str().unwrap_or("").to_string()
}

fn number(value: &Value, key: &str) -> u32 {
    value[key].as_u64().unwrap_or(0).min(u64::from(u32::MAX)) as u32
}

fn items(value: &Value, key: &str) -> Vec<Value> {
    value[key].as_array().cloned().unwrap_or_default()
}

/// An actor's login (`author`, `user`, a review request): users have one; teams go by name.
fn login(actor: &Value) -> String {
    actor["login"]
        .as_str()
        .or_else(|| actor["name"].as_str())
        .unwrap_or("")
        .to_string()
}

/// The GitHub CLI's token, remembered once known; none without the CLI or a login (public
/// pictures still come).
fn token() -> Option<String> {
    static TOKEN: Mutex<Option<String>> = Mutex::new(None);
    if let Some(token) = TOKEN.lock().unwrap().clone() {
        return Some(token);
    }
    let output = Command::new("gh").args(["auth", "token"]).output().ok()?;
    let token = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !output.status.success() || token.is_empty() {
        return None;
    }
    *TOKEN.lock().unwrap() = Some(token.clone());
    Some(token)
}

/// Whether a picture at `url` is one the daemon fetches for a viewport: an attachment on GitHub
/// (`github.com/user-attachments/…`, a repository's `assets`) or one of GitHub's picture hosts.
fn picture_host(url: &Url) -> bool {
    match url.host_str() {
        Some("github.com") => {
            let path = url.path();
            path.starts_with("/user-attachments/assets/")
                || path.split('/').filter(|s| !s.is_empty()).nth(2) == Some("assets")
        }
        Some(host) => host.ends_with(".githubusercontent.com"),
        None => false,
    }
}

/// A signed attachment link as its lasting one. GitHub's pages embed
/// `private-user-images.githubusercontent.com/<user>/<n>-<uuid>.<ext>?jwt=…`, which dies within
/// minutes; `github.com/user-attachments/assets/<uuid>` serves the same picture to a signed-in
/// request for good.
fn lasting(url: Url) -> Url {
    if url.host_str() != Some("private-user-images.githubusercontent.com") {
        return url;
    }
    let Some(file) = url.path_segments().and_then(|mut parts| parts.next_back()) else {
        return url;
    };
    let stem = file.rsplit_once('.').map(|(stem, _)| stem).unwrap_or(file);
    match stem.split_once('-') {
        Some((_, uuid)) if uuid.len() == 36 => Url::parse(&format!(
            "https://github.com/user-attachments/assets/{uuid}"
        ))
        .unwrap_or(url),
        _ => url,
    }
}

/// A picture on GitHub, for a viewport that cannot fetch it itself: its media type and bytes.
/// Asked with the CLI's token on `github.com`, which is what makes a private repository's
/// attachment come; the token is not sent on to wherever that redirects.
pub async fn image(raw: &str) -> Result<(String, Vec<u8>), String> {
    let url = Url::parse(raw).map_err(|_| "That is not a link.".to_string())?;
    if !picture_host(&url) {
        return Err("Only pictures on GitHub are fetched this way.".into());
    }
    let url = lasting(url);
    let token = if url.host_str() == Some("github.com") {
        tokio::task::spawn_blocking(token).await.ok().flatten()
    } else {
        None
    };
    let client = reqwest::Client::builder()
        .timeout(FETCH_LIMIT)
        .build()
        .map_err(|error| error.to_string())?;
    let mut request = client.get(url).header("User-Agent", "soromi");
    if let Some(token) = token {
        request = request.header("Authorization", format!("token {token}"));
    }
    let response = request
        .send()
        .await
        .map_err(|error| format!("Couldn't fetch the picture: {error}"))?;
    if !response.status().is_success() {
        return Err(match response.status().as_u16() {
            404 => {
                "GitHub would not give the picture: sign in with `gh auth login` on this computer."
                    .into()
            }
            code => format!("GitHub answered {code}."),
        });
    }
    let media_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.split(';').next().unwrap_or("").trim().to_string())
        .unwrap_or_default();
    if !media_type.starts_with("image/") {
        return Err("That link is not a picture.".into());
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_IMAGE)
    {
        return Err("That picture is too large to show here.".into());
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("The picture did not come whole: {error}"))?;
    if bytes.len() as u64 > MAX_IMAGE {
        return Err("That picture is too large to show here.".into());
    }
    Ok((media_type, bytes.to_vec()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_pictures_on_github_are_fetched_and_a_signed_link_is_made_to_last() {
        let on = |raw: &str| picture_host(&Url::parse(raw).unwrap());
        assert!(on(
            "https://github.com/user-attachments/assets/f08e13f2-d28b-4231-8598-70a3f3ee0c37"
        ));
        assert!(on("https://github.com/bookr/core/assets/12345/abc.png"));
        assert!(on(
            "https://private-user-images.githubusercontent.com/1/2-x.png?jwt=t"
        ));
        assert!(on("https://user-images.githubusercontent.com/1/2.png"));
        assert!(!on("https://github.com/bookr/core/pull/412"));
        assert!(!on("https://example.com/githubusercontent.com.png"));

        let signed = Url::parse("https://private-user-images.githubusercontent.com/30637551/724088784-f08e13f2-d28b-4231-8598-70a3f3ee0c37.png?jwt=eyJ").unwrap();
        assert_eq!(
            lasting(signed).as_str(),
            "https://github.com/user-attachments/assets/f08e13f2-d28b-4231-8598-70a3f3ee0c37"
        );
        let plain = Url::parse("https://user-images.githubusercontent.com/1/2.png").unwrap();
        assert_eq!(lasting(plain.clone()), plain);
    }

    #[test]
    fn a_ticket_is_read_from_a_branch_or_a_title() {
        assert_eq!(ticket("feature/BKR-118-bulk").as_deref(), Some("BKR-118"));
        assert_eq!(ticket("BKR-118").as_deref(), Some("BKR-118"));
        assert_eq!(
            ticket("fix(xbrl): rounding (closes XB-7)").as_deref(),
            Some("XB-7")
        );
        assert_eq!(ticket("fix/xbrl-export"), None);
        assert_eq!(ticket("UTF-8 handling"), Some("UTF-8".into()));
        assert_eq!(ticket("A-1"), None);
        assert_eq!(ticket("ABC-12x"), None);
    }

    #[test]
    fn checks_fail_on_one_failure_and_wait_on_one_still_running() {
        let run =
            |status: &str, conclusion: &str| json!({ "status": status, "conclusion": conclusion });
        let context = |state: &str| json!({ "state": state });
        assert_eq!(checks(&[]), CheckState::None);
        assert_eq!(
            checks(&[run("COMPLETED", "SUCCESS"), run("COMPLETED", "SKIPPED")]),
            CheckState::Passing
        );
        assert_eq!(
            checks(&[run("COMPLETED", "SUCCESS"), run("IN_PROGRESS", "")]),
            CheckState::Pending
        );
        assert_eq!(
            checks(&[run("IN_PROGRESS", ""), run("COMPLETED", "FAILURE")]),
            CheckState::Failing
        );
        assert_eq!(
            checks(&[context("SUCCESS"), context("PENDING")]),
            CheckState::Pending
        );
        assert_eq!(checks(&[context("ERROR")]), CheckState::Failing);
    }

    #[test]
    fn a_summary_says_whose_it_is_and_who_is_asked() {
        let item = json!({
            "number": 412,
            "title": "feat(calendar): bulk reschedule",
            "url": "https://github.com/kazomi/api/pull/412",
            "author": { "login": "marta" },
            "baseRefName": "develop",
            "headRefName": "feature/bulk-reschedule",
            "additions": 214, "deletions": 38, "changedFiles": 18,
            "isDraft": false,
            "updatedAt": "2026-11-30T10:00:00Z",
            "reviewDecision": "REVIEW_REQUIRED",
            "mergeable": "MERGEABLE",
            "reviewRequests": [{ "__typename": "User", "login": "juandl" }],
            "statusCheckRollup": [{ "status": "COMPLETED", "conclusion": "SUCCESS" }]
        });
        let asked = summary(&item, "juandl");
        assert_eq!(asked.number, 412);
        assert!(asked.review_requested);
        assert!(!asked.mine);
        assert_eq!(asked.review, ReviewDecision::ReviewRequired);
        assert_eq!(asked.checks, CheckState::Passing);
        assert_eq!(asked.merge, MergeState::Mergeable);
        assert_eq!(asked.updated_at, 1_796_032_800);
        assert_eq!(asked.ticket, None);

        let mine = summary(&item, "marta");
        assert!(mine.mine);
        assert!(!mine.review_requested);
    }
}
