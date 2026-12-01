//! temperor (Taskemperor): a kanban board for a local Taskwarrior replica, in the browser.

mod actions;
mod config;

use std::convert::Infallible;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;

use anyhow::Context;
use axum::Router;
use axum::extract::{FromRef, State};
use axum::http::{StatusCode, Uri, header};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Json, Response};
use axum::routing::{get, post};
use clap::Parser;
use futures_util::Stream;
use rust_embed::Embed;
use taskemperor_core::Store;
use tokio_stream::StreamExt;
use tokio_stream::wrappers::WatchStream;
use tower_http::services::{ServeDir, ServeFile};
use tower_http::trace::TraceLayer;

/// How often the replica files are checked for writes.
const POLL_INTERVAL: Duration = Duration::from_secs(1);

#[derive(Debug, Parser)]
#[command(version, about)]
struct Args {
    /// Taskwarrior data directory (the one holding taskchampion.sqlite3).
    #[arg(long, env = "TASKEMPEROR_DATA")]
    data: Option<PathBuf>,

    /// Config file [default: ~/.config/taskemperor/config.toml].
    #[arg(long, env = "TASKEMPEROR_CONFIG")]
    config: Option<PathBuf>,

    /// Address to listen on. There is no authentication: keep it on loopback.
    #[arg(long, env = "TASKEMPEROR_BIND", default_value = "127.0.0.1:3100")]
    bind: SocketAddr,

    /// The `task` command the board's changes (start, stop, done, annotate)
    /// run, with `TASKDATA` set to `--data`.
    #[arg(long, env = "TASKEMPEROR_TASK", default_value = "task")]
    task: PathBuf,

    /// A further name the server answers to, besides loopback ones and the
    /// `--bind` address: a proxy's (a tailnet name, say). Repeat it, or
    /// separate names by commas.
    #[arg(long, env = "TASKEMPEROR_ALLOW_HOST", value_delimiter = ',')]
    allow_host: Vec<String>,

    /// Refuse changes from the board: it only shows.
    #[arg(long, env = "TASKEMPEROR_READ_ONLY")]
    read_only: bool,

    /// Serve the web UI from this directory instead of the one built into
    /// the binary (development).
    #[arg(long, env = "TASKEMPEROR_WEB")]
    web: Option<PathBuf>,
}

/// The web UI (`web/dist`), built into the binary. Build it first
/// (`just web-build`); without it the binary serves the API only.
#[derive(Embed)]
#[folder = "../../web/dist"]
#[allow_missing = true]
struct Assets;

#[derive(Debug, Clone)]
struct AppState {
    store: Store,
    config: config::Config,
    changes: tokio::sync::watch::Receiver<u64>,
    /// None when read-only.
    runner: Option<actions::Runner>,
}

impl FromRef<AppState> for Option<actions::Runner> {
    fn from_ref(state: &AppState) -> Self {
        state.runner.clone()
    }
}

/// What the UI receives from `GET /api/config`.
#[derive(Debug, serde::Serialize)]
struct ClientConfig {
    #[serde(flatten)]
    config: config::Config,
    /// The board may change tasks (not `--read-only`).
    writable: bool,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "temperor=info,tower_http=warn".into()),
        )
        .init();

    let args = Args::parse();
    let data = match args.data {
        Some(dir) => dir,
        None => default_data_dir().context("cannot find the home directory; pass --data")?,
    };
    let store = Store::new(data);
    tracing::info!(data = %store.dir().display(), "replica");
    if !store.has_replica() {
        tracing::warn!(
            "no taskchampion.sqlite3 there yet; the board stays empty until `task` writes one"
        );
    }

    let config = match args.config.or_else(config::default_path) {
        Some(path) => {
            let config = config::Config::load(&path)?;
            tracing::info!(path = %path.display(), projects = config.projects.len(), "config");
            config
        }
        None => config::Config::default(),
    };

    let runner = (!args.read_only).then(|| actions::Runner {
        program: args.task.clone(),
        data: store.dir().to_path_buf(),
    });
    if let Some(r) = &runner {
        tracing::info!(task = %r.program.display(), "changes run");
    } else {
        tracing::info!("read-only");
    }
    let changes = spawn_watcher(store.clone());
    let state = AppState {
        store,
        config,
        changes,
        runner,
    };
    let hosts = actions::Hosts::new(args.bind, &args.allow_host);

    let api = Router::new()
        .route("/api/tasks", get(tasks))
        .route("/api/config", get(get_config))
        .route("/api/events", get(events))
        .route("/api/tasks/{uuid}/{action}", post(actions::act))
        .route_layer(axum::middleware::from_fn(move |request, next| {
            actions::guard(hosts.clone(), request, next)
        }));
    let app = match &args.web {
        Some(dir) => {
            let index = dir.join("index.html");
            api.fallback_service(ServeDir::new(dir).fallback(ServeFile::new(index)))
        }
        None => api.fallback(embedded),
    }
    .layer(TraceLayer::new_for_http())
    .with_state(state);

    let listener = tokio::net::TcpListener::bind(args.bind)
        .await
        .with_context(|| format!("bind {}", args.bind))?;
    tracing::info!("open http://{}/", args.bind);
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

fn default_data_dir() -> Option<PathBuf> {
    std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".task"))
}

/// Poll the replica and bump a counter on every write.
fn spawn_watcher(store: Store) -> tokio::sync::watch::Receiver<u64> {
    let (tx, rx) = tokio::sync::watch::channel(0_u64);
    tokio::spawn(async move {
        let mut last = store.fingerprint().ok();
        let mut ticker = tokio::time::interval(POLL_INTERVAL);
        loop {
            ticker.tick().await;
            match store.fingerprint() {
                Ok(now) if Some(&now) != last.as_ref() => {
                    last = Some(now);
                    tx.send_modify(|n| *n += 1);
                    tracing::debug!("replica changed");
                }
                Ok(_) => {}
                Err(e) => tracing::warn!(error = %e, "fingerprint"),
            }
        }
    });
    rx
}

async fn tasks(State(state): State<AppState>) -> Response {
    match state.store.export().await {
        Ok(tasks) => Json(tasks).into_response(),
        Err(e) => {
            tracing::error!(error = %e, "export");
            (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response()
        }
    }
}

async fn get_config(State(state): State<AppState>) -> Json<ClientConfig> {
    Json(ClientConfig {
        writable: state.runner.is_some(),
        config: state.config,
    })
}

/// A file of the built-in UI; any other path is the app's (index.html).
async fn embedded(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let (path, file) = match Assets::get(path) {
        Some(file) if !path.is_empty() => (path, file),
        _ => match Assets::get("index.html") {
            Some(file) => ("index.html", file),
            None => {
                return (
                    StatusCode::NOT_FOUND,
                    "this build has no web UI: run `just web-build`, then build again",
                )
                    .into_response();
            }
        },
    };
    let mime = mime_guess::from_path(path).first_or_octet_stream();
    // Vite fingerprints everything under assets/; the rest may change.
    let cache = if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    (
        [
            (header::CONTENT_TYPE, mime.as_ref().to_owned()),
            (header::CACHE_CONTROL, cache.to_owned()),
        ],
        file.data,
    )
        .into_response()
}

/// Server-sent events: one `changed` event per replica write.
///
/// A comment goes out first, so a proxy that holds the response head until
/// the first body bytes (Vite's dev server does) opens the stream at once
/// instead of at the first keep-alive, 15 s later.
async fn events(
    State(state): State<AppState>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let opened = tokio_stream::once(Ok(Event::default().comment("open")));
    let changes = WatchStream::from_changes(state.changes)
        .map(|n| Ok(Event::default().event("changed").data(n.to_string())));
    let stream = opened.chain(changes);
    Sse::new(stream).keep_alive(KeepAlive::default())
}
