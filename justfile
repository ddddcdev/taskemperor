# Entry point for every routine command. `just` lists them.

set shell := ["bash", "-euo", "pipefail", "-c"]

default:
    @just --list

# Everything CI runs. Run before pushing.
check: fmt-check lint test deny web-build

# Format Rust and web sources.
fmt:
    cargo fmt --all
    cd web && npm run format

fmt-check:
    cargo fmt --all --check
    cd web && npm run format:check

lint:
    cargo clippy --workspace --all-targets -- -D warnings
    cd web && npm run lint && npm run typecheck

test:
    cargo nextest run --workspace
    cargo test --workspace --doc
    cd web && npm test

# Dependency audit: advisories, licenses, duplicates, unused crates.
deny:
    cargo deny check
    cargo machete

# Install web dependencies (first time, or after package.json changes).
setup:
    cd web && npm ci

# Build the web UI into web/dist (the binary embeds it at compile time).
web-build:
    cd web && npm run build

# The release binary with the UI built in: target/release/temperor.
build: web-build
    cargo build --release --locked -p taskemperor-server

# Run the release binary against ~/.task (or $TASKEMPEROR_DATA) on 127.0.0.1:3100.
serve: build
    ./target/release/temperor

# API server for development, on 127.0.0.1:3100.
dev-server:
    cargo run -p taskemperor-server --bin temperor

# Vite dev server on :5173; proxies /api to dev-server.
dev-web:
    cd web && npm run dev

# Licenses of the Rust dependencies built into the binary (needs cargo-about).
licenses out="THIRD-PARTY-RUST.md":
    cargo about generate --locked -m crates/taskemperor-server/Cargo.toml about.hbs -o {{out}}
