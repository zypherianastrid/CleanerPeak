use std::path::Path;

use crate::models::app::SystemAccentInfo;

pub fn dwm_abgr_to_rgb(abgr: u32) -> (u8, u8, u8) {
    let r = (abgr & 0xFF) as u8;
    let g = ((abgr >> 8) & 0xFF) as u8;
    let b = ((abgr >> 16) & 0xFF) as u8;
    (r, g, b)
}

pub fn rgb_to_hex(r: u8, g: u8, b: u8) -> String {
    format!("#{r:02x}{g:02x}{b:02x}")
}

fn rgb_to_hsv(r: u8, g: u8, b: u8) -> (f32, f32, f32) {
    let rf = f32::from(r) / 255.0;
    let gf = f32::from(g) / 255.0;
    let bf = f32::from(b) / 255.0;
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let delta = max - min;

    let hue = if delta <= 1e-5 {
        0.0
    } else if (max - rf).abs() < 1e-5 {
        60.0 * (((gf - bf) / delta) % 6.0)
    } else if (max - gf).abs() < 1e-5 {
        60.0 * (((bf - rf) / delta) + 2.0)
    } else {
        60.0 * (((rf - gf) / delta) + 4.0)
    };
    let hue_norm = if hue < 0.0 { hue + 360.0 } else { hue };
    let sat = if max <= 1e-5 { 0.0 } else { delta / max };
    (hue_norm, sat, max)
}

pub fn select_dominant_accent_rgb(pixels: &[(u8, u8, u8)]) -> Option<(u8, u8, u8)> {
    const HUE_BINS: usize = 24;
    let mut scores = [0.0f64; HUE_BINS];
    let mut sum_r = [0u64; HUE_BINS];
    let mut sum_g = [0u64; HUE_BINS];
    let mut sum_b = [0u64; HUE_BINS];
    let mut counts = [0u64; HUE_BINS];

    for &(r, g, b) in pixels {
        let (h, s, v) = rgb_to_hsv(r, g, b);
        if v < 0.18 || s < 0.18 || (v > 0.94 && s < 0.14) {
            continue;
        }
        let bin = ((h / 360.0) * HUE_BINS as f32).floor() as usize % HUE_BINS;
        let lum_weight = 1.0 - (f64::from(v) - 0.62).abs();
        let weight = f64::from(s).powf(1.3) * (0.45 + lum_weight.max(0.0));
        scores[bin] += weight;
        sum_r[bin] += u64::from(r);
        sum_g[bin] += u64::from(g);
        sum_b[bin] += u64::from(b);
        counts[bin] += 1;
    }

    let (best_bin, &best_score) = scores
        .iter()
        .enumerate()
        .max_by(|a, b| a.1.total_cmp(b.1))?;

    if best_score <= 0.0 || counts[best_bin] == 0 {
        return None;
    }

    let c = counts[best_bin];
    Some((
        (sum_r[best_bin] / c) as u8,
        (sum_g[best_bin] / c) as u8,
        (sum_b[best_bin] / c) as u8,
    ))
}

#[cfg(target_os = "windows")]
fn read_windows_dwm_accent_rgb() -> Option<(u8, u8, u8)> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(dwm) = hkcu.open_subkey(r"Software\Microsoft\Windows\DWM") {
        if let Ok(abgr) = dwm.get_value::<u32, _>("AccentColor") {
            let rgb = dwm_abgr_to_rgb(abgr);
            if rgb != (0, 0, 0) {
                return Some(rgb);
            }
        }
        if let Ok(argb) = dwm.get_value::<u32, _>("ColorizationColor") {
            let r = ((argb >> 16) & 0xFF) as u8;
            let g = ((argb >> 8) & 0xFF) as u8;
            let b = (argb & 0xFF) as u8;
            if (r, g, b) != (0, 0, 0) {
                return Some((r, g, b));
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn read_windows_dwm_accent_rgb() -> Option<(u8, u8, u8)> {
    None
}

#[cfg(target_os = "windows")]
fn read_wallpaper_path() -> Option<String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let desktop = hkcu.open_subkey(r"Control Panel\Desktop").ok()?;
    let wp: String = desktop.get_value("WallPaper").ok()?;
    let trimmed = wp.trim().to_string();
    if trimmed.is_empty() || !Path::new(&trimmed).exists() {
        return None;
    }
    Some(trimmed)
}

#[cfg(not(target_os = "windows"))]
fn read_wallpaper_path() -> Option<String> {
    None
}

#[cfg(target_os = "windows")]
fn decode_wallpaper_sample_pixels(path: &Path) -> Option<Vec<(u8, u8, u8)>> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Imaging::{
        CLSID_WICImagingFactory, GUID_WICPixelFormat24bppRGB, IWICImagingFactory,
        WICBitmapDitherTypeNone, WICBitmapInterpolationModeFant, WICBitmapPaletteTypeCustom,
        WICDecodeMetadataCacheOnDemand,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_MULTITHREADED,
    };

    const GENERIC_READ_ACCESS: u32 = 0x8000_0000;
    const SAMPLE_DIM: u32 = 64;

    let hr_init = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let need_uninit = hr_init.is_ok();

    let result = (|| -> Option<Vec<(u8, u8, u8)>> {
        let factory: IWICImagingFactory =
            unsafe { CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER) }
                .ok()?;

        let wide: Vec<u16> = OsStr::new(path)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let decoder = unsafe {
            factory.CreateDecoderFromFilename(
                PCWSTR(wide.as_ptr()),
                None,
                windows::Win32::Foundation::GENERIC_ACCESS_RIGHTS(GENERIC_READ_ACCESS),
                WICDecodeMetadataCacheOnDemand,
            )
        }
        .ok()?;

        let frame = unsafe { decoder.GetFrame(0) }.ok()?;
        let scaler = unsafe { factory.CreateBitmapScaler() }.ok()?;
        unsafe {
            scaler
                .Initialize(
                    &frame,
                    SAMPLE_DIM,
                    SAMPLE_DIM,
                    WICBitmapInterpolationModeFant,
                )
                .ok()?;
        }

        let converter = unsafe { factory.CreateFormatConverter() }.ok()?;
        unsafe {
            converter
                .Initialize(
                    &scaler,
                    &GUID_WICPixelFormat24bppRGB,
                    WICBitmapDitherTypeNone,
                    None,
                    0.0,
                    WICBitmapPaletteTypeCustom,
                )
                .ok()?;
        }

        let stride = SAMPLE_DIM * 3;
        let mut buf = vec![0u8; (stride * SAMPLE_DIM) as usize];
        unsafe { converter.CopyPixels(std::ptr::null(), stride, &mut buf) }.ok()?;

        let pixels = buf
            .as_chunks::<3>()
            .0
            .iter()
            .map(|rgb| (rgb[0], rgb[1], rgb[2]))
            .collect();
        Some(pixels)
    })();

    if need_uninit {
        unsafe { CoUninitialize() };
    }

    result
}

#[cfg(not(target_os = "windows"))]
fn decode_wallpaper_sample_pixels(_path: &Path) -> Option<Vec<(u8, u8, u8)>> {
    None
}

pub fn get_system_accent_info_sync() -> SystemAccentInfo {
    let windows_rgb = read_windows_dwm_accent_rgb();
    let windows_accent_hex = windows_rgb.map(|(r, g, b)| rgb_to_hex(r, g, b));
    let wallpaper_path = read_wallpaper_path();

    if let Some(ref wp) = wallpaper_path {
        if let Some(pixels) = decode_wallpaper_sample_pixels(Path::new(wp)) {
            if let Some((r, g, b)) = select_dominant_accent_rgb(&pixels) {
                return SystemAccentInfo {
                    hex: rgb_to_hex(r, g, b),
                    source: "wallpaper".to_string(),
                    wallpaper_path,
                    windows_accent_hex,
                };
            }
        }
    }

    if let Some(ref dwm_hex) = windows_accent_hex {
        return SystemAccentInfo {
            hex: dwm_hex.clone(),
            source: "windows_dwm".to_string(),
            wallpaper_path,
            windows_accent_hex,
        };
    }

    SystemAccentInfo {
        hex: "#2dd4a7".to_string(),
        source: "default".to_string(),
        wallpaper_path,
        windows_accent_hex,
    }
}

#[cfg(test)]
mod tests {
    use super::{dwm_abgr_to_rgb, get_system_accent_info_sync, select_dominant_accent_rgb};

    #[test]
    fn dwm_abgr_converts_to_rgb() {
        assert_eq!(dwm_abgr_to_rgb(0xFF84_7864), (0x64, 0x78, 0x84));
        assert_eq!(dwm_abgr_to_rgb(0xFFA7_D42D), (0x2D, 0xD4, 0xA7));
    }

    #[test]
    fn select_dominant_accent_rgb_prefers_vibrant_wallpaper_hue_over_grays() {
        let mut pixels = vec![(12u8, 12u8, 14u8); 400];
        pixels.extend(vec![(240u8, 240u8, 242u8); 300]);
        pixels.extend(vec![(45u8, 138u8, 240u8); 60]);
        let picked = select_dominant_accent_rgb(&pixels).expect("should detect vibrant color");
        assert!(picked.2 > picked.0 + 100);
    }

    #[test]
    fn get_system_accent_info_returns_valid_hex_color() {
        let info = get_system_accent_info_sync();
        assert!(info.hex.starts_with('#') && info.hex.len() == 7);
        assert!(matches!(
            info.source.as_str(),
            "wallpaper" | "windows_dwm" | "default"
        ));
    }
}
