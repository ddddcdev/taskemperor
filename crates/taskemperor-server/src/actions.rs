//! Changes from the board: start, stop, done, reopen and annotate, each run as the
//! `task` command, so hooks, `.taskrc` and sync behave as on the command line.
//!
//! The command is the one on `PATH` (or `--task`), run with `TASKDATA` set to
//! the data directory the board reads, so a local `task` writes where the
//! board looks. A wrapper that runs `task` elsewhere (over ssh, say) does not
//! pass the variable on and keeps its own data.
//!
//! Writes come only from the board's own page: see [`guard`].

use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use axum::Json;
use axum::extract::{Path, Request, State};
use axum::http::{HeaderMap, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;

/// The header every write carries. A page on another site cannot send it
/// without a CORS preflight, which this server never answers.
pub const WRITE_HEADER: &str = "x-taskemperor";

/// A `task` run that takes longer has hung (a prompt, a dead ssh link).
const TIMEOUT: Duration = Duration::from_secs(20);

/// An annotation longer than this is a mistake, not a note.
const MAX_NOTE: usize = 2000;

#[derive(Debug, Clone)]
pub struct Runner {
    /// The `task` command.
    pub program: PathBuf,
    /// The data directory, as `TASKDATA`.
    pub data: PathBuf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Action {
    Start,
    Stop,
    Done,
    /// A completed or deleted task back to pending: `modify status:pending`
    /// (Taskwarrior drops its `end`).
    Reopen,
    Annotate,
}

impl Action {
    fn parse(name: &str) -> Option<Self> {
        match name {
            "start" => Some(Self::Start),
            "stop" => Some(Self::Stop),
            "done" => Some(Self::Done),
            "reopen" => Some(Self::Reopen),
            "annotate" => Some(Self::Annotate),
            _ => None,
        }
    }

    /// The action's name in the API and in errors.
    fn name(self) -> &'static str {
        match self {
            Self::Start => "start",
            Self::Stop => "stop",
            Self::Done => "done",
            Self::Reopen => "reopen",
            Self::Annotate => "annotate",
        }
    }

    /// The `task` words after the uuid.
    fn words(self) -> &'static [&'static str] {
        match self {
            Self::Start => &["start"],
            Self::Stop => &["stop"],
            Self::Done => &["done"],
            Self::Reopen => &["modify", "status:pending"],
            Self::Annotate => &["annotate"],
        }
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Body {
    /// The annotation (`annotate` only).
    #[serde(default)]
    text: Option<String>,
}

/// `task <uuid> <action>` arguments, or why the request is refused.
fn arguments(uuid: &str, action: &str, body: &Body) -> Result<Vec<String>, String> {
    if !is_uuid(uuid) {
        return Err(format!("not a task uuid: {uuid:?}"));
    }
    let Some(action) = Action::parse(action) else {
        return Err(format!(
            "unknown action {action:?} (one of: start, stop, done, reopen, annotate)"
        ));
    };
    let mut args = vec![
        "rc.confirmation=off".to_owned(),
        "rc.bulk=0".to_owned(),
        // Errors only: no `TASKDATA override` lines before what went wrong.
        "rc.verbose=nothing".to_owned(),
        uuid.to_owned(),
    ];
    args.extend(action.words().iter().map(|w| (*w).to_owned()));
    match (action, &body.text) {
        (Action::Annotate, Some(text)) => {
            // One line: Taskwarrior keeps an annotation on one.
            let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
            if text.is_empty() {
                return Err("an empty annotation".to_owned());
            }
            if text.chars().count() > MAX_NOTE {
                return Err(format!("an annotation over {MAX_NOTE} characters"));
            }
            // After `--`, `project:x` or `+tag` in the text stay words.
            args.push("--".to_owned());
            args.push(text);
        }
        (Action::Annotate, None) => return Err("annotate needs a text".to_owned()),
        (_, Some(_)) => return Err(format!("{} takes no text", action.name())),
        (_, None) => {}
    }
    Ok(args)
}

/// The hyphenated lowercase form `task export` prints.
fn is_uuid(s: &str) -> bool {
    s.len() == 36
        && s.char_indices().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_digit() || ('a'..='f').contains(&c),
        })
}

impl Runner {
    async fn run(&self, args: &[String]) -> Result<String, String> {
        let mut command = tokio::process::Command::new(&self.program);
        command
            .args(args)
            .env("TASKDATA", &self.data)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        let output = match tokio::time::timeout(TIMEOUT, command.output()).await {
            Ok(Ok(output)) => output,
            Ok(Err(e)) => return Err(format!("{}: {e}", self.program.display())),
            Err(_) => return Err(format!("task did not finish in {}s", TIMEOUT.as_secs())),
        };
        let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).trim().to_owned();
        let (out, err) = (text(&output.stdout), text(&output.stderr));
        if output.status.success() {
            Ok(out)
        } else {
            let said = [err, out]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>();
            Err(if said.is_empty() {
                format!("task failed ({})", output.status)
            } else {
                said.join("\n")
            })
        }
    }
}

/// `POST /api/tasks/{uuid}/{action}`: run it; the board follows by the
/// replica watch like any other write.
pub async fn act(
    State(runner): State<Option<Runner>>,
    Path((uuid, action)): Path<(String, String)>,
    body: Option<Json<Body>>,
) -> Response {
    let Some(runner) = runner else {
        return (StatusCode::FORBIDDEN, "read-only: started with --read-only").into_response();
    };
    let body = body.map(|Json(b)| b).unwrap_or_default();
    let args = match arguments(&uuid, &action, &body) {
        Ok(args) => args,
        Err(why) => return (StatusCode::BAD_REQUEST, why).into_response(),
    };
    tracing::info!(%uuid, %action, "task");
    match runner.run(&args).await {
        Ok(out) => out.into_response(),
        Err(why) => {
            tracing::warn!(%uuid, %action, error = %why, "task");
            (StatusCode::UNPROCESSABLE_ENTITY, why).into_response()
        }
    }
}

/// The names this server answers to: loopback ones (`localhost`,
/// `127.0.0.1`, `[::1]`), the address it listens on, and `--allow-host`
/// names (a proxy in front, such as a tailnet name).
#[derive(Debug, Clone)]
pub struct Hosts {
    bind: std::net::IpAddr,
    extra: Vec<String>,
}

impl Hosts {
    #[must_use]
    pub fn new(bind: std::net::SocketAddr, extra: &[String]) -> Self {
        Self {
            bind: bind.ip(),
            extra: extra.iter().map(|h| h.to_ascii_lowercase()).collect(),
        }
    }

    /// `host` as in a `Host` header or an origin: a name, with or without a port.
    fn allows(&self, host: &str) -> bool {
        let name = match host.rsplit_once(':') {
            Some((name, port)) if !name.is_empty() && port.chars().all(|c| c.is_ascii_digit()) => {
                name
            }
            _ => host,
        };
        let name = name.trim_start_matches('[').trim_end_matches(']');
        if name.eq_ignore_ascii_case("localhost")
            || self.extra.iter().any(|h| h.eq_ignore_ascii_case(name))
        {
            return true;
        }
        match name.parse::<std::net::IpAddr>() {
            Ok(ip) => ip.is_loopback() || (!self.bind.is_unspecified() && ip == self.bind),
            Err(_) => false,
        }
    }

    /// A write carries [`WRITE_HEADER`] and, when the browser sends one, an
    /// `Origin` naming one of these hosts.
    fn allows_write(&self, headers: &HeaderMap) -> Result<(), &'static str> {
        if !headers.contains_key(WRITE_HEADER) {
            return Err("a write needs the x-taskemperor header");
        }
        if let Some(origin) = headers.get(header::ORIGIN) {
            let origin = origin.to_str().unwrap_or_default();
            let ours = origin
                .strip_prefix("http://")
                .or_else(|| origin.strip_prefix("https://"))
                .is_some_and(|rest| self.allows(rest));
            if !ours {
                return Err("a write from another origin");
            }
        }
        Ok(())
    }
}

/// Every API request names one of [`Hosts`], which stops DNS rebinding; a
/// write must also pass [`Hosts::allows_write`], which stops other sites.
pub async fn guard(hosts: Hosts, request: Request, next: Next) -> Response {
    let headers = request.headers();
    let Some(host) = headers.get(header::HOST).and_then(|h| h.to_str().ok()) else {
        return (StatusCode::BAD_REQUEST, "no Host").into_response();
    };
    if !hosts.allows(host) {
        tracing::warn!(%host, "refused: unknown Host (see --allow-host)");
        return (StatusCode::FORBIDDEN, "unknown Host (see --allow-host)").into_response();
    }
    let reads = matches!(*request.method(), Method::GET | Method::HEAD);
    if !reads && let Err(why) = hosts.allows_write(headers) {
        return (StatusCode::FORBIDDEN, why).into_response();
    }
    next.run(request).await
}

#[cfg(test)]
mod tests {
    use super::*;

    const UUID: &str = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

    #[test]
    fn builds_task_arguments() {
        let empty = Body::default();
        assert_eq!(
            arguments(UUID, "done", &empty).unwrap(),
            [
                "rc.confirmation=off",
                "rc.bulk=0",
                "rc.verbose=nothing",
                UUID,
                "done"
            ]
        );
        let note = Body {
            text: Some("  call\n back  +later project:x ".to_owned()),
        };
        let args = arguments(UUID, "annotate", &note).unwrap();
        assert_eq!(args[4..], ["annotate", "--", "call back +later project:x"]);
    }

    #[test]
    fn reopens_by_status_pending() {
        let args = arguments(UUID, "reopen", &Body::default()).unwrap();
        assert_eq!(args[3..], [UUID, "modify", "status:pending"]);
    }

    #[test]
    fn refuses_bad_requests() {
        let empty = Body::default();
        assert!(arguments("12", "done", &empty).is_err());
        assert!(arguments(&UUID.to_uppercase(), "done", &empty).is_err());
        assert!(arguments(UUID, "delete", &empty).is_err());
        assert!(arguments(UUID, "annotate", &empty).is_err());
        let blank = Body {
            text: Some(" \n ".to_owned()),
        };
        assert!(arguments(UUID, "annotate", &blank).is_err());
        let text = Body {
            text: Some("x".to_owned()),
        };
        assert!(arguments(UUID, "done", &text).is_err());
    }

    #[test]
    fn allows_loopback_hosts_the_bind_address_and_named_ones() {
        let hosts = Hosts::new("127.0.0.1:3100".parse().unwrap(), &[]);
        for host in [
            "localhost:3100",
            "127.0.0.1:3100",
            "[::1]:3100",
            "LOCALHOST",
        ] {
            assert!(hosts.allows(host), "{host}");
        }
        for host in [
            "evil.example:3100",
            "192.168.1.5:3100",
            "localhost.evil.example",
        ] {
            assert!(!hosts.allows(host), "{host}");
        }
        let lan = Hosts::new("192.168.1.5:3100".parse().unwrap(), &[]);
        assert!(lan.allows("192.168.1.5:3100"));
        let any = Hosts::new("0.0.0.0:3100".parse().unwrap(), &[]);
        assert!(!any.allows("0.0.0.0:3100"));
        let named = Hosts::new(
            "127.0.0.1:3100".parse().unwrap(),
            &["Box.tail.ts.net".to_owned()],
        );
        assert!(named.allows("box.tail.ts.net:8443"));
        assert!(!named.allows("other.tail.ts.net:8443"));
    }

    #[test]
    fn a_write_needs_the_header_and_our_origin() {
        let hosts = Hosts::new(
            "127.0.0.1:3100".parse().unwrap(),
            &["box.tail.ts.net".to_owned()],
        );
        let mut headers = HeaderMap::new();
        assert!(hosts.allows_write(&headers).is_err());
        headers.insert(WRITE_HEADER, "1".parse().unwrap());
        assert!(hosts.allows_write(&headers).is_ok());
        for ok in ["http://localhost:3100", "https://box.tail.ts.net:8443"] {
            headers.insert(header::ORIGIN, ok.parse().unwrap());
            assert!(hosts.allows_write(&headers).is_ok(), "{ok}");
        }
        for bad in ["https://evil.example", "null"] {
            headers.insert(header::ORIGIN, bad.parse().unwrap());
            assert!(hosts.allows_write(&headers).is_err(), "{bad}");
        }
    }

    #[tokio::test]
    async fn runs_the_command_with_taskdata() {
        let dir = tempfile::tempdir().unwrap();
        // A stand-in `task` that prints its data directory and arguments.
        let fake = dir.path().join("task");
        std::fs::write(&fake, "#!/bin/sh\necho \"$TASKDATA $*\"\n").unwrap();
        make_executable(&fake);
        let runner = Runner {
            program: fake,
            data: dir.path().join("data"),
        };
        let out = runner
            .run(&["x".to_owned(), "done".to_owned()])
            .await
            .unwrap();
        assert_eq!(out, format!("{} x done", dir.path().join("data").display()));

        let failing = dir.path().join("fail");
        std::fs::write(
            &failing,
            "#!/bin/sh\necho 'No tasks specified.' >&2\nexit 1\n",
        )
        .unwrap();
        make_executable(&failing);
        let runner = Runner {
            program: failing,
            data: dir.path().into(),
        };
        assert_eq!(runner.run(&[]).await.unwrap_err(), "No tasks specified.");
    }

    fn make_executable(path: &std::path::Path) {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
}
