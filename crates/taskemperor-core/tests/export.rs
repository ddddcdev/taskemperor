//! Build a throwaway replica with taskchampion and check the export shape.

use taskchampion::storage::AccessMode;
use taskchampion::{Operations, Replica, SqliteStorage, TaskData, Uuid};
use taskemperor_core::Store;

const UUID_A: &str = "11111111-1111-4111-8111-111111111111";
const UUID_B: &str = "22222222-2222-4222-8222-222222222222";
const UUID_GONE: &str = "33333333-3333-4333-8333-333333333333";

async fn write_fixture(dir: &std::path::Path) {
    let storage = SqliteStorage::new(dir, AccessMode::ReadWrite, true)
        .await
        .unwrap();
    let mut replica = Replica::new(storage);
    let mut ops = Operations::new();

    let mut a = TaskData::create(Uuid::parse_str(UUID_A).unwrap(), &mut ops);
    for (k, v) in [
        ("status", "pending"),
        ("description", "write the kanban view"),
        ("entry", "1761537190"),
        ("modified", "1761537200"),
        ("start", "1761537300"),
        ("project", "home.garden"),
        ("priority", "H"),
        ("tag_idea", ""),
        ("tag_later", ""),
        ("annotation_1761537250", "first note"),
        ("note", "notes/kanban.md"),
        ("goal", UUID_B),
    ] {
        a.update(k, Some(v.to_owned()), &mut ops);
    }

    let mut b = TaskData::create(Uuid::parse_str(UUID_B).unwrap(), &mut ops);
    for (k, v) in [
        ("status", "completed"),
        ("description", "a tidy garden"),
        ("entry", "1761400000"),
        ("end", "1761500000"),
        ("tag_goal", ""),
    ] {
        b.update(k, Some(v.to_owned()), &mut ops);
    }

    let mut gone = TaskData::create(Uuid::parse_str(UUID_GONE).unwrap(), &mut ops);
    for (k, v) in [
        ("status", "deleted"),
        ("description", "dropped"),
        ("end", "1761510000"),
    ] {
        gone.update(k, Some(v.to_owned()), &mut ops);
    }

    replica.commit_operations(ops).await.unwrap();
    replica.rebuild_working_set(true).await.unwrap();
}

#[tokio::test]
async fn export_matches_task_export_shape() {
    let dir = tempfile::tempdir().unwrap();
    write_fixture(dir.path()).await;

    let tasks = Store::new(dir.path()).export().await.unwrap();

    insta::assert_json_snapshot!(tasks);
}

#[tokio::test]
async fn fingerprint_changes_after_a_write() {
    let dir = tempfile::tempdir().unwrap();
    write_fixture(dir.path()).await;
    let store = Store::new(dir.path());
    let before = store.fingerprint().unwrap();

    std::thread::sleep(std::time::Duration::from_millis(20));
    let storage = SqliteStorage::new(dir.path(), AccessMode::ReadWrite, false)
        .await
        .unwrap();
    let mut replica = Replica::new(storage);
    let mut ops = Operations::new();
    let mut task = replica
        .get_task_data(Uuid::parse_str(UUID_A).unwrap())
        .await
        .unwrap()
        .unwrap();
    task.update("priority", Some("L".into()), &mut ops);
    replica.commit_operations(ops).await.unwrap();

    assert_ne!(before, store.fingerprint().unwrap());
}

#[tokio::test]
async fn export_without_a_replica_is_empty() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::new(dir.path());

    let tasks = store.export().await.unwrap();

    assert_eq!(tasks, Vec::new());
    // Reading must not create the replica as a side effect.
    assert!(!store.has_replica());
}

#[tokio::test]
async fn export_of_a_corrupt_replica_is_an_error() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("taskchampion.sqlite3"), b"not a database").unwrap();

    assert!(Store::new(dir.path()).export().await.is_err());
}
