import json
from pathlib import Path

FIXTURES = Path(r"D:\CleanerPeak\qa\fixtures")


def reset_fixtures() -> Path:
    FIXTURES.mkdir(parents=True, exist_ok=True)

    # 1. Disk Analyzer sample root
    disk_root = FIXTURES / "disk_root"
    (disk_root / "folder_a").mkdir(parents=True, exist_ok=True)
    (disk_root / "folder_b").mkdir(parents=True, exist_ok=True)
    (disk_root / "empty_folder").mkdir(parents=True, exist_ok=True)
    (disk_root / "folder_a" / "alpha.bin").write_bytes(b"A" * 131072)
    (disk_root / "folder_b" / "beta.bin").write_bytes(b"B" * 262144)

    # 2. Duplicate Finder sample root
    dups = FIXTURES / "dups"
    (dups / "orig").mkdir(parents=True, exist_ok=True)
    (dups / "copies").mkdir(parents=True, exist_ok=True)
    payload = b"CLEANERPEAK_DUPLICATE_PAYLOAD_" * 4096
    (dups / "orig" / "dataset.bin").write_bytes(payload)
    (dups / "copies" / "dataset_copy1.bin").write_bytes(payload)
    (dups / "copies" / "dataset_copy2.bin").write_bytes(payload)

    # 3. Shredder & Junk safe targets
    (FIXTURES / "shred_target.txt").write_text("SECRET_E2E_SHRED_FIXTURE\n", encoding="utf-8")
    (FIXTURES / "junk_sample.tmp").write_bytes(b"TEMP_JUNK_E2E" * 1024)

    # 4. Settings Profile import fixture
    profile = {
        "schema_version": 1,
        "settings_json": json.dumps(
            {
                "theme": "dark",
                "language": "en",
                "reduceMotion": False,
                "sidebarCollapsed": False,
                "runAtStartup": True,
                "autoCleanSchedule": True,
                "notifications": True,
                "quarantineFiles": True,
                "backupRegistry": True,
                "protectedPaths": ["C:\\Windows\\System32", "C:\\Program Files", "D:\\Projects"],
                "cookieWhitelist": ["github.com", "google.com"],
            }
        ),
        "scheduler": {
            "enabled": True,
            "cadence": "weekly",
            "day_of_week": "Sunday",
            "hour": 9,
            "minute": 0,
            "notify_after_clean": True,
            "idle_only": False,
            "idle_minutes": 10,
            "last_run_unix": None,
            "next_run_summary": "Every Sunday, 09:00",
        },
    }
    (FIXTURES / "import_profile.json").write_text(json.dumps(profile, indent=2), encoding="utf-8")
    return FIXTURES


if __name__ == "__main__":
    path = reset_fixtures()
    print(f"Fixtures reset at {path}")
