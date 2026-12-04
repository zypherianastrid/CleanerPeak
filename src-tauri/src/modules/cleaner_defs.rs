use std::path::{Path, PathBuf};

use globset::{Glob, GlobSet, GlobSetBuilder};
use serde::Deserialize;

use crate::error::AppError;
use crate::models::cleaner::{CleanerDefinition, CleanerTargetRule};

const EMBEDDED_WINDOWS_JUNK_TOML: &str =
    include_str!("../../resources/cleaners/windows_junk.toml");
const EMBEDDED_APPS_CACHE_JSON: &str =
    include_str!("../../resources/cleaners/apps_cache.json");

#[derive(Debug, Deserialize)]
struct DefinitionBundle {
    definitions: Vec<CleanerDefinition>,
}

pub fn current_platform_name() -> &'static str {
    match std::env::consts::OS {
        "windows" => "windows",
        "macos" => "macos",
        _ => "linux",
    }
}

pub fn parse_toml_definitions(raw: &str) -> Result<Vec<CleanerDefinition>, AppError> {
    let bundle: DefinitionBundle =
        toml::from_str(raw).map_err(|e| AppError::Config(format!("TOML parse error: {e}")))?;
    Ok(bundle.definitions)
}

pub fn parse_json_definitions(raw: &str) -> Result<Vec<CleanerDefinition>, AppError> {
    let bundle: DefinitionBundle = serde_json::from_str(raw)
        .map_err(|e| AppError::Config(format!("JSON parse error: {e}")))?;
    Ok(bundle.definitions)
}

/// Expands Windows `%VAR%` and Unix `~` / `$HOME` variables safely.
pub fn expand_target_path(raw: &str) -> Option<PathBuf> {
    let mut expanded = raw.to_string();

    if expanded.starts_with("~/") || expanded.starts_with("~\\") || expanded == "~" {
        let home = dirs::home_dir()?;
        let rest = expanded.strip_prefix('~').unwrap_or("");
        let rest_clean = rest.trim_start_matches(['/', '\\']);
        return Some(if rest_clean.is_empty() {
            home
        } else {
            home.join(rest_clean)
        });
    }

    // Expand %ENV_VAR% tokens
    while let Some(start) = expanded.find('%') {
        let after = &expanded[start + 1..];
        let Some(end_rel) = after.find('%') else {
            break;
        };
        let var_name = &after[..end_rel];
        let replacement = std::env::var(var_name).ok().or_else(|| {
            match var_name.to_ascii_uppercase().as_str() {
                "TEMP" | "TMP" => Some(std::env::temp_dir().to_string_lossy().to_string()),
                "LOCALAPPDATA" => dirs::cache_dir().map(|p| p.to_string_lossy().to_string()),
                "APPDATA" => dirs::config_dir().map(|p| p.to_string_lossy().to_string()),
                "USERPROFILE" => dirs::home_dir().map(|p| p.to_string_lossy().to_string()),
                _ => None,
            }
        })?;
        expanded.replace_range(start..=start + 1 + end_rel, &replacement);
    }

    Some(PathBuf::from(expanded))
}

pub fn load_definitions_from_dir(dir: &Path) -> Vec<CleanerDefinition> {
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return out;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(content) = std::fs::read_to_string(&path) else {
            continue;
        };
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase());
        let parsed = match ext.as_deref() {
            Some("toml") => parse_toml_definitions(&content),
            Some("json") => parse_json_definitions(&content),
            _ => continue,
        };
        match parsed {
            Ok(defs) => out.extend(defs),
            Err(err) => tracing::warn!(path = %path.display(), error = %err, "Invalid cleaner definition"),
        }
    }
    out
}

pub fn load_all_definitions(custom_dir: Option<&Path>) -> Result<Vec<CleanerDefinition>, AppError> {
    let mut all = Vec::new();
    all.extend(parse_toml_definitions(EMBEDDED_WINDOWS_JUNK_TOML)?);
    all.extend(parse_json_definitions(EMBEDDED_APPS_CACHE_JSON)?);

    if let Some(dir) = custom_dir {
        all.extend(load_definitions_from_dir(dir));
    }

    let platform = current_platform_name();
    all.retain(|def| def.platforms.is_empty() || def.platforms.iter().any(|p| p == platform));

    Ok(all)
}

pub fn build_glob_set(rule: &CleanerTargetRule) -> Result<Option<GlobSet>, AppError> {
    if rule.globs.is_empty() {
        return Ok(None);
    }
    let mut builder = GlobSetBuilder::new();
    for pattern in &rule.globs {
        let glob = Glob::new(pattern)
            .map_err(|e| AppError::Config(format!("Invalid glob '{pattern}': {e}")))?;
        builder.add(glob);
    }
    builder
        .build()
        .map(Some)
        .map_err(|e| AppError::Config(format!("GlobSet build error: {e}")))
}

pub fn matches_rule_filters(
    file_path: &Path,
    rule: &CleanerTargetRule,
    glob_set: Option<&GlobSet>,
    modified_unix: u64,
    now_unix: u64,
) -> bool {
    if let Some(min_days) = rule.min_age_days {
        if min_days > 0 {
            let min_age_secs = u64::from(min_days) * 86_400;
            if now_unix.saturating_sub(modified_unix) < min_age_secs {
                return false;
            }
        }
    }

    if !rule.extensions.is_empty() {
        let ext = file_path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase());
        let Some(ext) = ext else {
            return false;
        };
        if !rule
            .extensions
            .iter()
            .any(|allowed| allowed.eq_ignore_ascii_case(&ext))
        {
            return false;
        }
    }

    if let Some(set) = glob_set {
        let file_name = file_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or_default();
        if !set.is_match(file_name) && !set.is_match(file_path) {
            return false;
        }
    }

    true
}

#[cfg(test)]
mod tests {
    use super::{
        build_glob_set, expand_target_path, load_all_definitions, load_definitions_from_dir,
        matches_rule_filters, parse_json_definitions, parse_toml_definitions,
    };
    use crate::models::cleaner::CleanerTargetRule;
    use std::path::PathBuf;

    #[test]
    fn embedded_definitions_parse_cleanly() {
        let defs = load_all_definitions(None).expect("embedded definitions should load");
        assert!(!defs.is_empty());
    }

    #[test]
    fn parses_custom_toml_and_json_definitions() {
        let toml_raw = r#"
[[definitions]]
id = "custom_logs"
name = "Custom Logs"
description = "Test logs"
scope = "system_junk"
risk = "safe"
platforms = []
enabled_by_default = true

[[definitions.targets]]
path = "%TEMP%"
extensions = ["log"]
recursive = true
"#;
        let toml_defs = parse_toml_definitions(toml_raw).expect("TOML should parse");
        assert_eq!(toml_defs.len(), 1);
        assert_eq!(toml_defs[0].id, "custom_logs");

        let json_raw = r#"{
          "definitions": [{
            "id": "custom_json",
            "name": "Custom JSON",
            "description": "Test",
            "scope": "app_cache",
            "risk": "safe",
            "platforms": [],
            "targets": [{ "path": "%TEMP%", "globs": ["*.tmp"], "recursive": false }]
          }]
        }"#;
        let json_defs = parse_json_definitions(json_raw).expect("JSON should parse");
        assert_eq!(json_defs.len(), 1);
        assert!(json_defs[0].enabled_by_default);
    }

    #[test]
    fn loads_extensible_definitions_from_custom_directory() {
        let dir = std::env::temp_dir().join(format!("cp_defs_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("extra.json"),
            r#"{"definitions":[{"id":"extra","name":"Extra","description":"d","scope":"app_cache","risk":"safe","platforms":[],"targets":[{"path":"%TEMP%","recursive":false}]}]}"#,
        )
        .unwrap();

        let loaded = load_definitions_from_dir(&dir);
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].id, "extra");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rule_filters_match_extensions_globs_and_age() {
        let rule = CleanerTargetRule {
            path: "%TEMP%".to_string(),
            extensions: vec!["tmp".to_string()],
            globs: vec!["cache_*".to_string()],
            min_age_days: Some(2),
            max_depth: None,
            recursive: true,
        };
        let glob_set = build_glob_set(&rule).unwrap();
        let now = 1_000_000;
        let old = now - 3 * 86_400;
        let fresh = now - 3_600;

        assert!(matches_rule_filters(
            &PathBuf::from("cache_123.tmp"),
            &rule,
            glob_set.as_ref(),
            old,
            now
        ));
        assert!(!matches_rule_filters(
            &PathBuf::from("cache_123.tmp"),
            &rule,
            glob_set.as_ref(),
            fresh,
            now
        ));
        assert!(!matches_rule_filters(
            &PathBuf::from("other_123.tmp"),
            &rule,
            glob_set.as_ref(),
            old,
            now
        ));
        assert!(!matches_rule_filters(
            &PathBuf::from("cache_123.log"),
            &rule,
            glob_set.as_ref(),
            old,
            now
        ));
    }

    #[test]
    fn expands_temp_variable() {
        let expanded = expand_target_path("%TEMP%\\cleanerpeak").expect("TEMP should expand");
        assert!(expanded.ends_with("cleanerpeak"));
    }
}
