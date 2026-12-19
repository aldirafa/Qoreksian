use serde::Serialize;
use sysinfo::System;

use crate::catalog::Tier;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareInfo {
    pub os: String,
    pub os_version: String,
    pub arch: &'static str,
    pub cpu: String,
    pub cpu_cores: usize,
    pub total_memory: u64,
    pub available_memory: u64,
    pub recommended_tier: Tier,
}

pub fn detect() -> HardwareInfo {
    let sys = System::new().ok().map(|mut sys| {
        sys.refresh_memory();
        sys.refresh_cpu_list(sysinfo::CpuRefreshKind::nothing());
        sys
    });
    let total = sys.as_ref().map(System::total_memory).unwrap_or(0);
    let cpus = sys.as_ref().map(System::cpus).unwrap_or(&[]);
    HardwareInfo {
        os: System::name().unwrap_or_else(|_| std::env::consts::OS.into()),
        os_version: System::long_os_version().unwrap_or_default(),
        arch: std::env::consts::ARCH,
        cpu: cpus
            .first()
            .map(|c| c.brand().trim().to_string())
            .unwrap_or_default(),
        cpu_cores: cpus.len(),
        total_memory: total,
        available_memory: sys.as_ref().map(System::available_memory).unwrap_or(0),
        recommended_tier: recommend_tier(total),
    }
}

/// "16 GB" machines report a little less than 16 GiB, so the threshold sits below it.
pub const STANDARD_MIN_MEMORY: u64 = 14 * 1024 * 1024 * 1024;

pub fn recommend_tier(total_memory: u64) -> Tier {
    if total_memory >= STANDARD_MIN_MEMORY {
        Tier::Standar
    } else {
        Tier::Ringan
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GIB: u64 = 1024 * 1024 * 1024;

    #[test]
    fn eight_gb_gets_ringan() {
        assert_eq!(recommend_tier(8 * GIB), Tier::Ringan);
        assert_eq!(recommend_tier(12 * GIB), Tier::Ringan);
    }

    #[test]
    fn sixteen_gb_gets_standar() {
        // Typical value reported by a 16 GB laptop with reserved memory.
        assert_eq!(recommend_tier(15 * GIB + 600 * 1024 * 1024), Tier::Standar);
        assert_eq!(recommend_tier(32 * GIB), Tier::Standar);
    }
}
