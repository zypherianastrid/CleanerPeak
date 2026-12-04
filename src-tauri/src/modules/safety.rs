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

fn canonical_key(path: &Path) -> String {
    let resolved = if path.exists() {
        std::fs::canonicalize(path).unwrap_or_else(|_| normalize_lexical(path))
    } else {
        normalize_lexical(path)
    };
    let clean = normalize_lexical(&resolved);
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

fn is_drive_or_system_root(key: &str) -> bool {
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
        if let Ok(sys_root) = std::env::var("SystemRoot") {
            let root_key = canonical_key(Path::new(&sys_root));
            if key == root_key {
                return true;
            }
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        key == "/" || key == "/home" || key == "/users"
    }
}

#[cfg(target_os = "windows")]
fn is_dynamic_windows_protected(key: &str) -> bool {
    // [OPTIMASI-#1] Protect dynamic OS paths when Windows is not installed on C:
    if let Ok(sys_root) = std::env::var("SystemRoot") {
        let root_key = canonical_key(Path::new(&sys_root));
        for sub in ["system32", "syswow64", "winsxs", "boot", "servicing", "fonts", "systemapps"] {
            if is_path_equal_or_descendant(key, &format!("{root_key}\\{sub}")) {
                return true;
            }
        }
    }
    for env_key in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(val) = std::env::var(env_key) {
            let pf_key = canonical_key(Path::new(&val));
            if is_path_equal_or_descendant(key, &pf_key) {
                return true;
            }
        }
    }
    false
}

#[derive(Debug, Clone, Default)]
pub struct SafetyGuard {
    user_exclusions: Vec<String>,
}

impl SafetyGuard {
    pub fn new(exclusions: &[String]) -> Self {
        let user_exclusions = exclusions
            .iter()
            .map(|raw| canonical_key(Path::new(raw)))
            .filter(|k| !k.is_empty())
            .collect();
        Self { user_exclusions }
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

    fn is_protected_resolved(&self, path: &Path) -> bool {
        let key = canonical_key(path);
        if key.is_empty() || is_drive_or_system_root(&key) {
            return true;
        }

        // Check hardcoded OS-critical subtrees
        for prefix in HARDCODED_PROTECTED_PREFIXES {
            if is_path_equal_or_descendant(&key, prefix) {
                return true;
            }
        }

        #[cfg(target_os = "windows")]
        if is_dynamic_windows_protected(&key) {
            return true;
        }

        // Protect user profile root and standard personal directories
        if let Some(home) = dirs::home_dir() {
            let home_key = canonical_key(&home);
            if key == home_key {
                return true;
            }
            for folder in ["documents", "desktop", "pictures", "videos", "music"] {
                let personal = canonical_key(&home.join(folder));
                if is_path_equal_or_descendant(&key, &personal) {
                    return true;
                }
            }
        }

        // Block sensitive credential directories/files anywhere
        let normalized = normalize_lexical(path);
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
            if is_path_equal_or_descendant(&key, exclusion) {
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
}
