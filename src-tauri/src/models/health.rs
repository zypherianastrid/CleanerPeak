use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum RecommendationKind {
    Junk,
    Privacy,
    Startup,
    Memory,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct HealthRecommendation {
    pub id: String,
    pub kind: RecommendationKind,
    pub title: String,
    pub description: String,
    pub target_route: String,
    pub impact_points: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct HealthCheckSummary {
    pub score: u32,
    pub potential_score: u32,
    pub status: String,
    pub issue_count: u32,
    #[specta(type = f64)]
    pub junk_bytes: u64,
    #[specta(type = f64)]
    pub junk_files: u64,
    pub privacy_traces: u32,
    pub startup_apps: u32,
    pub ram_usage_percent: u32,
    #[specta(type = f64)]
    pub ram_used_bytes: u64,
    #[specta(type = f64)]
    pub ram_total_bytes: u64,
    #[specta(type = f64)]
    pub scanned_at_unix: u64,
    pub recommendations: Vec<HealthRecommendation>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RecycleBinStats {
    #[specta(type = f64)]
    pub item_count: u64,
    #[specta(type = f64)]
    pub total_bytes: u64,
}
