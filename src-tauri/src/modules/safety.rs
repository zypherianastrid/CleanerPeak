use std::path::{Component, Path, PathBuf};

/// Hardcoded system-critical prefixes that can NEVER be cleaned or deleted,
/// regardless of frontend parameters or custom cleaner definitions.
#[cfg(target_os = "windows")]
const HARDCODED_PROTECTED_PREFIXES: &[&str] = &[
    "c:\\windows\\system32",
    "c:\\windows\\syswow64",
    "c:\\windows\\winsxs",
    "c:\\windows\\boot",
    "c:\\windows\\servicing",
    "c:\\windows\\fonts",
    "c:\\windows\\systemapps",
    "c:\\program files",
    "c:\\program files (x86)",
    "c:\\programdata\\microsoft\\windows\\start menu",
    "c:\\recovery",
    "c:\\$recycle.bin",
    "c:\\system volume information",
];

#[cfg(not(target_os = "windows"))]
const HARDCODED_PROTECTED_PREFIXES: &[&str] = &[
    "/bin",
    "/sbin",
    "/usr",
    "/etc",
    "/lib",
    "/lib64",
    "/boot",
    "/dev",
    "/proc",
    "/sys",
    "/system",
    "/library",
];

/// Sensitive personal/credential folder names blocked anywhere in user profiles.
const SENSITIVE_DIR_NAMES: &[&str] = &[".ssh", ".gnupg", ".aws", ".kube", "ntuser.dat"];

/// Lexical path normalization without requiring the path to exist on disk.
pub fn normalize_lexical(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    let stripped = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
    let p = Path::new(stripped);

    let mut out = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Prefix(prefix) => out.push(prefix.as_os_str()),
            Component::RootDir => out.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                if !matches!(
                    out.components().next_back(),
                    Some(Component::RootDir | Component::Prefix(_))
                ) {
                    out.pop();
                }
            }
            Component::Normal(part) => out.push(part),
        }
    }
    out
}

fn lexical_key(path: &Path) -> String {
    let clean = normalize_lexical(path);
    let text = clean.to_string_lossy().replace('/', "\\");
    #[cfg(target_os = "windows")]
    {
        text.trim_end_matches('\\').to_ascii_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        let unix = clean.to_string_lossy().replace('\\', "/");
        if unix == "/" {
            "/".to_string()
        } else {
            unix.trim_end_matches('/').to_string()
        }
    }
}

fn canonical_key(path: &Path) -> String {
    let resolved = if path.exists() {
        std::fs::canonicalize(path).unwrap_or_else(|_| normalize_lexical(path))
    } else {
        normalize_lexical(path)
    };
    lexical_key(&resolved)
}

fn is_path_equal_or_descendant(candidate: &str, root: &str) -> bool {
    if root.is_empty() {
        return false;
    }
    if candidate == root {
        return true;
    }
    #[cfg(target_os = "windows")]
    let sep = '\\';
    #[cfg(not(target_os = "windows"))]
    let sep = '/';

    candidate
        .strip_prefix(root)
        .is_some_and(|rest| rest.starts_with(sep))
}

fn is_drive_or_system_root(key: &str, system_root_key: Option<&str>) -> bool {
    #[cfg(target_os = "windows")]
    {
        // [OPTIMASI-#1] Dynamically block Windows system root & ProgramData regardless of drive letter
        if key.len() == 2 && key.ends_with(':') {
            return true;
        }
        if key.ends_with(":\\windows")
            || key.ends_with(":\\users")
            || key.ends_with(":\\programdata")
        {
            return true;
        }
        if let Some(root_key) = system_root_key {
            if key == root_key {
                return true;
            }
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = system_root_key;
        key == "/" || key == "/home" || key == "/users"
    }
}

fn collect_protected_prefixes() -> (Option<String>, Option<String>, Vec<String>) {
    let mut prefixes: Vec<String> = HARDCODED_PROTECTED_PREFIXES
        .iter()
        .map(|s| (*s).to_string())
        .collect();

    #[cfg(target_os = "windows")]
    let system_root_key = std::env::var("SystemRoot")
        .ok()
        .map(|sys_root| canonical_key(Path::new(&sys_root)));
    #[cfg(not(target_os = "windows"))]
    let system_root_key: Option<String> = None;

    #[cfg(target_os = "windows")]
    {
        if let Some(ref root_key) = system_root_key {
            for sub in [
                "system32",
                "syswow64",
                "winsxs",
                "boot",
                "servicing",
                "fonts",
                "systemapps",
            ] {
                prefixes.push(format!("{root_key}\\{sub}"));
            }
        }
        for env_key in ["ProgramFiles", "ProgramFiles(x86)"] {
            if let Ok(val) = std::env::var(env_key) {
                let pf_key = canonical_key(Path::new(&val));
                if !pf_key.is_empty() {
                    prefixes.push(pf_key);
                }
            }
        }
    }

    let home_key = dirs::home_dir().map(|home| {
        for folder in ["documents", "desktop", "pictures", "videos", "music"] {
            let personal = canonical_key(&home.join(folder));
            if !personal.is_empty() {
                prefixes.push(personal);
            }
        }
        canonical_key(&home)
    });

    (system_root_key, home_key, prefixes)
}

#[derive(Debug, Clone)]
pub struct SafetyGuard {
    system_root_key: Option<String>,
    home_key: Option<String>,
    protected_prefixes: Vec<String>,
    user_exclusions: Vec<String>,
}

impl Default for SafetyGuard {
    fn default() -> Self {
        Self::new(&[])
    }
}

impl SafetyGuard {
    pub fn new(exclusions: &[String]) -> Self {
        let (system_root_key, home_key, protected_prefixes) = collect_protected_prefixes();
        let mut user_exclusions = Vec::new();
        for raw in exclusions {
            let p = Path::new(raw);
            let lex = lexical_key(p);
            if !lex.is_empty() && !user_exclusions.contains(&lex) {
                user_exclusions.push(lex);
            }
            let can = canonical_key(p);
            if !can.is_empty() && !user_exclusions.contains(&can) {
                user_exclusions.push(can);
            }
        }
        Self {
            system_root_key,
            home_key,
            protected_prefixes,
            user_exclusions,
        }
    }

    /// Returns `true` if `path` is hardcoded protected, a sensitive directory,
    /// or inside any user-configured exclusion folder.
    pub fn is_protected(&self, path: &Path) -> bool {
        // [OPTIMASI-#1] Treat symlinks/junctions carefully to block symlink traversal tricks
        if let Ok(meta) = std::fs::symlink_metadata(path) {
            if meta.file_type().is_symlink() {
                if let Ok(target) = std::fs::read_link(path) {
                    if self.is_protected_resolved(&target) {
                        return true;
                    }
                }
            }
        }
        self.is_protected_resolved(path)
    }

    /// Fast hot-loop check for entries yielded by a `WalkDir` with `follow_links(false)`.
    /// Falls back to full canonical symlink resolution when `is_symlink` is true.
    pub fn is_protected_walk_entry(&self, path: &Path, is_symlink: bool) -> bool {
        if is_symlink {
            return self.is_protected(path);
        }
        let key = lexical_key(path);
        self.is_protected_key_and_normalized(&key, &normalize_lexical(path))
    }

    /// Checks only user-configured exclusions and bare drive/filesystem roots
    /// (used for manual user-confirmed delete/trash/shred actions).
    pub fn is_user_excluded(&self, path: &Path) -> bool {
        let key = canonical_key(path);
        if key.is_empty() || (key.len() == 2 && key.ends_with(':')) || key == "/" {
            return true;
        }
        self.user_exclusions
            .iter()
            .any(|exclusion| is_path_equal_or_descendant(&key, exclusion))
    }

    fn is_protected_resolved(&self, path: &Path) -> bool {
        let key = canonical_key(path);
        let normalized = normalize_lexical(path);
        self.is_protected_key_and_normalized(&key, &normalized)
    }

    fn is_protected_key_and_normalized(&self, key: &str, normalized: &Path) -> bool {
        if key.is_empty() || is_drive_or_system_root(key, self.system_root_key.as_deref()) {
            return true;
        }

        // Check hardcoded + dynamic OS-critical + personal folders (precomputed once)
        for prefix in &self.protected_prefixes {
            if is_path_equal_or_descendant(key, prefix) {
                return true;
            }
        }

        if let Some(ref home_key) = self.home_key {
            if key == home_key {
                return true;
            }
        }

        // Block sensitive credential directories/files anywhere
        for component in normalized.components() {
            if let Component::Normal(name) = component {
                let lower = name.to_string_lossy().to_ascii_lowercase();
                if SENSITIVE_DIR_NAMES.iter().any(|s| lower == *s) {
                    return true;
                }
            }
        }

        // Check user exclusions
        for exclusion in &self.user_exclusions {
            if is_path_equal_or_descendant(key, exclusion) {
                return true;
            }
        }

        false
    }
}

#[cfg(test)]
mod tests {
    use super::{normalize_lexical, SafetyGuard};
    use std::path::PathBuf;

    #[test]
    fn blocks_hardcoded_system_critical_paths() {
        let guard = SafetyGuard::default();

        #[cfg(target_os = "windows")]
        {
            assert!(guard.is_protected(&PathBuf::from(r"C:\")));
            assert!(guard.is_protected(&PathBuf::from(r"C:\Windows")));
            assert!(guard.is_protected(&PathBuf::from(r"C:\Windows\System32\kernel32.dll")));
            assert!(guard.is_protected(&PathBuf::from(r"C:\Windows\WinSxS\Manifests")));
            assert!(guard.is_protected(&PathBuf::from(r"C:\Program Files\Git\bin\git.exe")));
            assert!(guard.is_protected(&PathBuf::from(r"C:\Windows\Temp\..\System32\cmd.exe")));
            assert!(!guard.is_protected(&PathBuf::from(r"C:\Windows\Temp\tmp1234.tmp")));
        }

        #[cfg(not(target_os = "windows"))]
        {
            assert!(guard.is_protected(&PathBuf::from("/")));
            assert!(guard.is_protected(&PathBuf::from("/etc/passwd")));
            assert!(guard.is_protected(&PathBuf::from("/usr/bin/env")));
            assert!(!guard.is_protected(&PathBuf::from("/tmp/cleanerpeak_test.tmp")));
        }
    }

    #[test]
    fn blocks_sensitive_credential_paths_and_user_exclusions() {
        let temp_dir = std::env::temp_dir().join("cp_safety_test_vault");
        let guard = SafetyGuard::new(&[temp_dir.to_string_lossy().to_string()]);

        assert!(guard.is_protected(&temp_dir.join("notes.txt")));
        assert!(guard.is_protected(&PathBuf::from(r"C:\Users\demo\.ssh\id_ed25519")));
        assert!(guard.is_protected(&PathBuf::from(r"C:\Users\demo\.aws\credentials")));

        let allowed = std::env::temp_dir().join("cp_allowed_temp_file.tmp");
        assert!(!guard.is_protected(&allowed));
    }

    #[test]
    fn normalizes_parent_segments_lexically() {
        let p = normalize_lexical(&PathBuf::from(r"C:\Windows\Temp\sub\..\..\System32"));
        assert_eq!(p, PathBuf::from(r"C:\Windows\System32"));
    }

    #[test]
    fn walk_entry_matches_full_protection_rules() {
        let guard = SafetyGuard::new(&[r"C:\Temp\Excluded".to_string()]);
        assert!(guard.is_protected_walk_entry(&PathBuf::from(r"C:\Windows\System32\cmd.exe"), false));
        assert!(guard.is_protected_walk_entry(&PathBuf::from(r"C:\Users\demo\.ssh\config"), false));
        assert!(guard.is_protected_walk_entry(&PathBuf::from(r"C:\Temp\Excluded\data.log"), false));
        assert!(!guard.is_protected_walk_entry(
            &std::env::temp_dir().join("safe_temp_item.tmp"),
            false
        ));
    }
}
