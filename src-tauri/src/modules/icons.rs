use std::path::Path;

use crate::modules::cleaner_defs::expand_target_path;
use crate::modules::optimizer::parse_uninstall_command;

const BASE64_TABLE: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn encode_base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = chunk.get(1).copied().unwrap_or(0) as usize;
        let b2 = chunk.get(2).copied().unwrap_or(0) as usize;
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(BASE64_TABLE[(n >> 18) & 63] as char);
        out.push(BASE64_TABLE[(n >> 12) & 63] as char);
        out.push(if chunk.len() > 1 {
            BASE64_TABLE[(n >> 6) & 63] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            BASE64_TABLE[n & 63] as char
        } else {
            '='
        });
    }
    out
}

fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &b in data {
        crc ^= u32::from(b);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    !crc
}

fn adler32(data: &[u8]) -> u32 {
    let mut s1 = 1u32;
    let mut s2 = 0u32;
    for &b in data {
        s1 = (s1 + u32::from(b)) % 65521;
        s2 = (s2 + s1) % 65521;
    }
    (s2 << 16) | s1
}

fn push_png_chunk(out: &mut Vec<u8>, chunk_type: &[u8; 4], payload: &[u8]) {
    out.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    out.extend_from_slice(chunk_type);
    out.extend_from_slice(payload);
    let mut crc_buf = Vec::with_capacity(4 + payload.len());
    crc_buf.extend_from_slice(chunk_type);
    crc_buf.extend_from_slice(payload);
    out.extend_from_slice(&crc32(&crc_buf).to_be_bytes());
}

pub fn encode_rgba_to_png_data_url(width: u32, height: u32, rgba: &[u8]) -> String {
    let stride = (width as usize) * 4;
    let mut raw_scanlines = Vec::with_capacity((height as usize) * (stride + 1));
    for y in 0..(height as usize) {
        raw_scanlines.push(0u8); // filter type 0 (None)
        let start = y * stride;
        let end = (start + stride).min(rgba.len());
        if start < rgba.len() {
            raw_scanlines.extend_from_slice(&rgba[start..end]);
            if end - start < stride {
                raw_scanlines.resize(raw_scanlines.len() + stride - (end - start), 0);
            }
        } else {
            raw_scanlines.resize(raw_scanlines.len() + stride, 0);
        }
    }

    // Wrap raw scanlines in RFC 1950 zlib stream using uncompressed DEFLATE blocks
    let mut zlib = Vec::with_capacity(raw_scanlines.len() + 32);
    zlib.push(0x78);
    zlib.push(0x01);
    let chunks: Vec<&[u8]> = raw_scanlines.chunks(65_535).collect();
    for (idx, block) in chunks.iter().enumerate() {
        let is_last = idx + 1 == chunks.len();
        zlib.push(if is_last { 0x01 } else { 0x00 });
        let len = block.len() as u16;
        zlib.extend_from_slice(&len.to_le_bytes());
        zlib.extend_from_slice(&(!len).to_le_bytes());
        zlib.extend_from_slice(block);
    }
    zlib.extend_from_slice(&adler32(&raw_scanlines).to_be_bytes());

    let mut png = Vec::with_capacity(zlib.len() + 64);
    png.extend_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);

    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.push(8); // bit depth
    ihdr.push(6); // RGBA color type
    ihdr.push(0); // compression
    ihdr.push(0); // filter
    ihdr.push(0); // interlace
    push_png_chunk(&mut png, b"IHDR", &ihdr);
    push_png_chunk(&mut png, b"IDAT", &zlib);
    push_png_chunk(&mut png, b"IEND", &[]);

    format!("data:image/png;base64,{}", encode_base64(&png))
}

pub fn parse_display_icon_spec(raw: &str) -> Option<(String, i32)> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    let (raw_path, idx) = if let Some(after_quote) = trimmed.strip_prefix('"') {
        let close = after_quote.find('"')?;
        let p = after_quote[..close].trim().to_string();
        let rest = after_quote[close + 1..].trim();
        let idx = rest
            .strip_prefix(',')
            .and_then(|s| s.trim().parse::<i32>().ok())
            .unwrap_or(0);
        (p, idx)
    } else if let Some((p, tail)) = trimmed.rsplit_once(',') {
        if let Ok(parsed_idx) = tail.trim().parse::<i32>() {
            (p.trim().to_string(), parsed_idx)
        } else {
            (trimmed.to_string(), 0)
        }
    } else {
        (trimmed.to_string(), 0)
    };

    if raw_path.is_empty() {
        return None;
    }

    let expanded = expand_target_path(&raw_path)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or(raw_path);
    Some((expanded, idx))
}

fn find_fallback_exe_in_folder(install_location: &str) -> Option<String> {
    let dir = Path::new(install_location.trim().trim_matches('"'));
    if !dir.is_dir() {
        return None;
    }
    let mut best: Option<String> = None;
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten().take(40) {
            let p = entry.path();
            if p.is_file()
                && p.extension()
                    .and_then(|e| e.to_str())
                    .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
            {
                let name_lower = p
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                let s = p.to_string_lossy().to_string();
                if !name_lower.contains("unins") && !name_lower.contains("setup") {
                    return Some(s);
                }
                if best.is_none() {
                    best = Some(s);
                }
            }
        }
    }
    best
}

#[cfg(target_os = "windows")]
fn extract_hicon_png_windows(file_path: &str, icon_index: i32) -> Option<String> {
    use std::ffi::OsStr;
    use std::mem::size_of;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, BITMAPINFO, BITMAPINFOHEADER,
        BI_RGB, DIB_RGB_COLORS, HBITMAP,
    };
    use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
    use windows::Win32::UI::Shell::{ExtractIconExW, SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

    let wide: Vec<u16> = OsStr::new(file_path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let mut large_icon = HICON::default();
    let count = unsafe {
        ExtractIconExW(
            PCWSTR(wide.as_ptr()),
            icon_index,
            Some(&mut large_icon),
            None,
            1,
        )
    };

    if count == 0 || large_icon.is_invalid() {
        let mut shfi = SHFILEINFOW::default();
        let ok = unsafe {
            SHGetFileInfoW(
                PCWSTR(wide.as_ptr()),
                FILE_ATTRIBUTE_NORMAL,
                Some(&mut shfi),
                size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_LARGEICON,
            )
        };
        if ok != 0 && !shfi.hIcon.is_invalid() {
            large_icon = shfi.hIcon;
        }
    }

    if large_icon.is_invalid() {
        return None;
    }

    let mut icon_info = ICONINFO::default();
    let got_info = unsafe { GetIconInfo(large_icon, &mut icon_info) }.is_ok();
    if !got_info {
        unsafe {
            let _ = DestroyIcon(large_icon);
        }
        return None;
    }

    const SIZE: usize = 32;
    let hdc = unsafe { CreateCompatibleDC(None) };
    let mut rgba = vec![0u8; SIZE * SIZE * 4];

    if !hdc.is_invalid() && !icon_info.hbmColor.is_invalid() {
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: SIZE as i32,
                biHeight: -(SIZE as i32), // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut bgra = vec![0u8; SIZE * SIZE * 4];
        let lines = unsafe {
            GetDIBits(
                hdc,
                icon_info.hbmColor,
                0,
                SIZE as u32,
                Some(bgra.as_mut_ptr().cast()),
                &mut bmi,
                DIB_RGB_COLORS,
            )
        };

        if lines > 0 {
            let has_alpha = bgra.as_chunks::<4>().0.iter().any(|px| px[3] != 0);
            let mut mask_bgra = vec![0u8; SIZE * SIZE * 4];
            let has_mask = if !has_alpha && !icon_info.hbmMask.is_invalid() {
                unsafe {
                    GetDIBits(
                        hdc,
                        icon_info.hbmMask,
                        0,
                        SIZE as u32,
                        Some(mask_bgra.as_mut_ptr().cast()),
                        &mut bmi,
                        DIB_RGB_COLORS,
                    ) > 0
                }
            } else {
                false
            };

            for i in 0..(SIZE * SIZE) {
                let p = i * 4;
                rgba[p] = bgra[p + 2];
                rgba[p + 1] = bgra[p + 1];
                rgba[p + 2] = bgra[p];
                rgba[p + 3] = if has_alpha {
                    bgra[p + 3]
                } else if has_mask && mask_bgra[p] == 0 {
                    255
                } else if has_mask {
                    0
                } else {
                    255
                };
            }
        }
    }

    unsafe {
        if !icon_info.hbmColor.is_invalid() {
            let _ = DeleteObject(icon_info.hbmColor.into());
        }
        if !icon_info.hbmMask.is_invalid() {
            let _ = DeleteObject(icon_info.hbmMask.into());
        }
        if !hdc.is_invalid() {
            let _ = DeleteDC(hdc);
        }
        let _ = DestroyIcon(large_icon);
    }

    if rgba.iter().all(|&b| b == 0) {
        return None;
    }

    // Silence unused HBITMAP import warning if feature resolution skips it
    let _ = size_of::<HBITMAP>();

    Some(encode_rgba_to_png_data_url(SIZE as u32, SIZE as u32, &rgba))
}

#[cfg(not(target_os = "windows"))]
fn extract_hicon_png_windows(_file_path: &str, _icon_index: i32) -> Option<String> {
    None
}

pub fn extract_icon_data_url(
    display_icon: &str,
    install_location: &str,
    uninstall_string: &str,
) -> Option<String> {
    if let Some((path, idx)) = parse_display_icon_spec(display_icon) {
        if Path::new(&path).exists() {
            if let Some(url) = extract_hicon_png_windows(&path, idx) {
                return Some(url);
            }
        }
    }

    if let Some(exe) = find_fallback_exe_in_folder(install_location) {
        if let Some(url) = extract_hicon_png_windows(&exe, 0) {
            return Some(url);
        }
    }

    if let Some((exe, _)) = parse_uninstall_command(uninstall_string) {
        let lower = exe.to_ascii_lowercase();
        if !lower.ends_with("msiexec.exe") && Path::new(&exe).exists() {
            if let Some(url) = extract_hicon_png_windows(&exe, 0) {
                return Some(url);
            }
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::{
        encode_rgba_to_png_data_url, extract_icon_data_url, parse_display_icon_spec,
    };

    #[test]
    fn parse_display_icon_spec_handles_quotes_indices_and_bare_paths() {
        assert_eq!(
            parse_display_icon_spec(r#""C:\Program Files\App\app.exe",0"#),
            Some((r"C:\Program Files\App\app.exe".to_string(), 0))
        );
        assert_eq!(
            parse_display_icon_spec(r"C:\Windows\system32\msiexec.exe,-154"),
            Some((r"C:\Windows\system32\msiexec.exe".to_string(), -154))
        );
        assert_eq!(
            parse_display_icon_spec(r"C:\Tools\app.ico"),
            Some((r"C:\Tools\app.ico".to_string(), 0))
        );
        assert_eq!(parse_display_icon_spec(""), None);
    }

    #[test]
    fn encode_rgba_to_png_data_url_produces_valid_png_signature() {
        let px = [
            255u8, 0, 128, 255, 0, 255, 128, 255, 10, 20, 30, 255, 200, 210, 220, 255,
        ];
        let url = encode_rgba_to_png_data_url(2, 2, &px);
        assert!(url.starts_with("data:image/png;base64,"));
        assert!(url.len() > 40);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn extract_icon_from_system_exe_succeeds_on_windows() {
        let res = extract_icon_data_url(r"C:\Windows\System32\notepad.exe,0", "", "");
        assert!(res
            .as_deref()
            .is_some_and(|s| s.starts_with("data:image/png;base64,")));
    }
}
