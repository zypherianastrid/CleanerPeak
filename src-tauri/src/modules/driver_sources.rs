use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::models::optimizer::{
    DriverSourceDescriptor, DriverSourcesOverview, DriverVendorEntry,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverProvenanceRecord {
    pub hardware_id: String,
    pub device_name: String,
    pub source_name: String,
    pub source_priority: u8,
    pub original_url: String,
    pub sha256: String,
    pub signature_status: String,
    pub version: String,
    pub release_date: String,
    pub supported_os: String,
    pub validation_status: String,
    pub recorded_at: String,
}

struct VendorSpec {
    name: &'static str,
    device_types: &'static str,
    url: &'static str,
    pci_ids: &'static [&'static str],
    usb_ids: &'static [&'static str],
    keywords: &'static [&'static str],
}

const CHIP_VENDORS: &[VendorSpec] = &[
    VendorSpec {
        name: "NVIDIA",
        device_types: "GPU, chipset terkait",
        url: "https://www.nvidia.com/Download/index.aspx",
        pci_ids: &["10DE"],
        usb_ids: &["0955"],
        keywords: &["nvidia", "geforce", "quadro", "rtx", "gtx"],
    },
    VendorSpec {
        name: "AMD",
        device_types: "GPU, chipset, RAID",
        url: "https://www.amd.com/en/support",
        pci_ids: &["1002", "1022"],
        usb_ids: &["0438"],
        keywords: &["amd", "radeon", "ryzen", "advanced micro devices"],
    },
    VendorSpec {
        name: "Intel",
        device_types: "GPU, chipset, Wi-Fi, Bluetooth",
        url: "https://www.intel.com/content/www/us/en/download-center/home.html",
        pci_ids: &["8086", "8087"],
        usb_ids: &["8086", "8087"],
        keywords: &["intel"],
    },
    VendorSpec {
        name: "Realtek",
        device_types: "Audio, Ethernet, Wi-Fi, card reader",
        url: "https://www.realtek.com/Download/Index?cate_id=194",
        pci_ids: &["10EC"],
        usb_ids: &["0BDA"],
        keywords: &["realtek"],
    },
    VendorSpec {
        name: "Qualcomm",
        device_types: "Wi-Fi, Bluetooth, modem",
        url: "https://www.qualcomm.com/support",
        pci_ids: &["17CB", "5143"],
        usb_ids: &["05C6"],
        keywords: &["qualcomm"],
    },
    VendorSpec {
        name: "MediaTek",
        device_types: "Wi-Fi, Bluetooth, chipset",
        url: "https://www.mediatek.com/products",
        pci_ids: &["14C3"],
        usb_ids: &["0E8D"],
        keywords: &["mediatek", "mt79"],
    },
    VendorSpec {
        name: "Broadcom",
        device_types: "Wi-Fi, Bluetooth, Ethernet",
        url: "https://www.broadcom.com/support/download-search",
        pci_ids: &["14E4", "14E5"],
        usb_ids: &["0A5C"],
        keywords: &["broadcom"],
    },
    VendorSpec {
        name: "Marvell",
        device_types: "Network, storage controller",
        url: "https://www.marvell.com/support/downloads.html",
        pci_ids: &["11AB", "1B4B"],
        usb_ids: &["1286"],
        keywords: &["marvell"],
    },
    VendorSpec {
        name: "Atheros",
        device_types: "Wi-Fi, Ethernet",
        url: "https://www.qualcomm.com/support",
        pci_ids: &["168C", "1969"],
        usb_ids: &["0CF3"],
        keywords: &["atheros"],
    },
    VendorSpec {
        name: "ASMedia",
        device_types: "USB, SATA, PCIe",
        url: "https://www.asmedia.com.tw/",
        pci_ids: &["1B21"],
        usb_ids: &["174C"],
        keywords: &["asmedia"],
    },
    VendorSpec {
        name: "Synaptics",
        device_types: "Touchpad, fingerprint",
        url: "https://www.synaptics.com/resources",
        pci_ids: &[],
        usb_ids: &["06CB"],
        keywords: &["synaptics"],
    },
    VendorSpec {
        name: "Goodix",
        device_types: "Touchscreen, fingerprint",
        url: "https://www.goodix.com/en/support/download",
        pci_ids: &[],
        usb_ids: &["27C6"],
        keywords: &["goodix"],
    },
    VendorSpec {
        name: "Epson",
        device_types: "Printer, scanner",
        url: "https://epson.com/Support/sl/s",
        pci_ids: &[],
        usb_ids: &["04B8"],
        keywords: &["epson"],
    },
    VendorSpec {
        name: "Canon",
        device_types: "Printer, scanner",
        url: "https://www.usa.canon.com/support",
        pci_ids: &[],
        usb_ids: &["04A9"],
        keywords: &["canon"],
    },
    VendorSpec {
        name: "Brother",
        device_types: "Printer, scanner",
        url: "https://support.brother.com/",
        pci_ids: &[],
        usb_ids: &["04F9"],
        keywords: &["brother"],
    },
    VendorSpec {
        name: "Wacom",
        device_types: "Pen tablet, digitizer",
        url: "https://www.wacom.com/en-us/support/product-support/drivers",
        pci_ids: &[],
        usb_ids: &["056A"],
        keywords: &["wacom"],
    },
    VendorSpec {
        name: "Logitech",
        device_types: "Mouse, keyboard, webcam",
        url: "https://support.logi.com/",
        pci_ids: &[],
        usb_ids: &["046D"],
        keywords: &["logitech"],
    },
    VendorSpec {
        name: "JMicron",
        device_types: "USB, SATA, storage",
        url: "https://www.jmicron.com/",
        pci_ids: &["197B"],
        usb_ids: &["152D"],
        keywords: &["jmicron"],
    },
    VendorSpec {
        name: "ASIX",
        device_types: "Ethernet, USB network adapter",
        url: "https://www.asix.com.tw/en/support/download",
        pci_ids: &[],
        usb_ids: &["0B95"],
        keywords: &["asix"],
    },
];

struct OemSpec {
    name: &'static str,
    device_types: &'static str,
    url: &'static str,
    keywords: &'static [&'static str],
}

const OEM_VENDORS: &[OemSpec] = &[
    OemSpec {
        name: "ASUS",
        device_types: "Laptop, Desktop, Motherboard",
        url: "https://www.asus.com/support/download-center/",
        keywords: &["asus", "asustek", "rog"],
    },
    OemSpec {
        name: "MSI",
        device_types: "Laptop, Desktop, Motherboard",
        url: "https://www.msi.com/support/download",
        keywords: &["msi", "micro-star"],
    },
    OemSpec {
        name: "Gigabyte",
        device_types: "Laptop, Desktop, Motherboard",
        url: "https://www.gigabyte.com/Support",
        keywords: &["gigabyte", "aorus"],
    },
    OemSpec {
        name: "ASRock",
        device_types: "Motherboard, Mini PC",
        url: "https://www.asrock.com/support/index.asp",
        keywords: &["asrock"],
    },
    OemSpec {
        name: "Dell",
        device_types: "Laptop, Desktop, Workstation",
        url: "https://www.dell.com/support/home/en-us?app=drivers",
        keywords: &["dell", "alienware"],
    },
    OemSpec {
        name: "HP",
        device_types: "Laptop, Desktop, Printer",
        url: "https://support.hp.com/drivers",
        keywords: &["hp", "hewlett-packard", "hewlett packard"],
    },
    OemSpec {
        name: "Lenovo",
        device_types: "ThinkPad, IdeaPad, Desktop",
        url: "https://pcsupport.lenovo.com/",
        keywords: &["lenovo"],
    },
    OemSpec {
        name: "Acer",
        device_types: "Laptop, Desktop, Monitor",
        url: "https://www.acer.com/us-en/support/drivers-and-manuals",
        keywords: &["acer"],
    },
    OemSpec {
        name: "Samsung",
        device_types: "Galaxy Book, SSD, Monitor",
        url: "https://www.samsung.com/us/support/downloads/",
        keywords: &["samsung"],
    },
    OemSpec {
        name: "Toshiba",
        device_types: "Dynabook, Laptop, Storage",
        url: "https://support.dynabook.com/",
        keywords: &["toshiba", "dynabook"],
    },
    OemSpec {
        name: "Fujitsu",
        device_types: "Lifebook, Scanner, Server",
        url: "https://support.ts.fujitsu.com/",
        keywords: &["fujitsu"],
    },
    OemSpec {
        name: "Huawei",
        device_types: "MateBook, MateStation",
        url: "https://consumer.huawei.com/en/support/laptops/",
        keywords: &["huawei"],
    },
    OemSpec {
        name: "Microsoft Surface",
        device_types: "Surface Laptop, Pro, Studio",
        url: "https://support.microsoft.com/en-us/surface/download-drivers-and-firmware-for-surface-09bb2e09-2a4b-cb69-0951-078a7739e120",
        keywords: &["surface", "microsoft corporation"],
    },
];

pub fn resolve_vendor_portal(hardware_id: &str, provider: &str, device_name: &str) -> Option<(String, String)> {
    let hw_upper = hardware_id.to_ascii_uppercase();
    let prov_lower = provider.to_ascii_lowercase();
    let dev_lower = device_name.to_ascii_lowercase();

    for v in CHIP_VENDORS {
        if v.pci_ids
            .iter()
            .any(|id| hw_upper.contains(&format!("VEN_{id}")))
            || v.usb_ids
                .iter()
                .any(|id| hw_upper.contains(&format!("VID_{id}")))
            || v.keywords
                .iter()
                .any(|kw| prov_lower.contains(kw) || dev_lower.contains(kw))
        {
            return Some((v.name.to_string(), v.url.to_string()));
        }
    }

    for o in OEM_VENDORS {
        if o.keywords
            .iter()
            .any(|kw| prov_lower.contains(kw) || dev_lower.contains(kw))
        {
            return Some((o.name.to_string(), o.url.to_string()));
        }
    }

    None
}

#[cfg(target_os = "windows")]
pub fn detect_system_oem() -> (String, String) {
    use winreg::enums::*;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    if let Ok(bios) = hklm.open_subkey(r"HARDWARE\DESCRIPTION\System\BIOS") {
        let mfg: String = bios.get_value("SystemManufacturer").unwrap_or_default();
        let prod: String = bios.get_value("SystemProductName").unwrap_or_default();
        return (mfg.trim().to_string(), prod.trim().to_string());
    }
    (String::new(), String::new())
}

#[cfg(not(target_os = "windows"))]
pub fn detect_system_oem() -> (String, String) {
    (String::new(), String::new())
}

pub fn build_driver_sources_overview() -> DriverSourcesOverview {
    let (detected_oem, detected_model) = detect_system_oem();
    let priorities = vec![
        DriverSourceDescriptor {
            priority: 1,
            name: "Microsoft Update Catalog".to_string(),
            category: "Direct HTTPS CAB".to_string(),
            usage: "Driver Windows resmi yang didistribusikan Microsoft (independen dari layanan Windows Update)".to_string(),
            url: "https://www.catalog.update.microsoft.com/".to_string(),
        },
        DriverSourceDescriptor {
            priority: 2,
            name: "Official OEM Websites".to_string(),
            category: "OEM Portal".to_string(),
            usage: "Driver khusus model perangkat & motherboard (ASUS, MSI, Dell, HP, Lenovo, dll)".to_string(),
            url: "https://www.catalog.update.microsoft.com/".to_string(),
        },
        DriverSourceDescriptor {
            priority: 3,
            name: "Official Hardware Vendors".to_string(),
            category: "Chip Vendor Portal".to_string(),
            usage: "Driver langsung dari produsen chip (NVIDIA, AMD, Intel, Realtek, Qualcomm, dll)".to_string(),
            url: "https://pci-ids.ucw.cz/".to_string(),
        },
        DriverSourceDescriptor {
            priority: 4,
            name: "SDIO & WHQL-Certified Packages".to_string(),
            category: "Index & DriverPacks".to_string(),
            usage: "Paket driver tersertifikasi WHQL / indeks online ringan Snappy Driver Installer Origin".to_string(),
            url: "https://www.glenn.delahoy.com/snappy-driver-installer-origin/".to_string(),
        },
        DriverSourceDescriptor {
            priority: 5,
            name: "Open-Source & ID Repositories".to_string(),
            category: "Hardware ID & OSS".to_string(),
            usage: "PCI ID Repository (pci-ids.ucw.cz), USB ID Repository (linux-usb.org), GitHub & SourceForge".to_string(),
            url: "https://pci-ids.ucw.cz/".to_string(),
        },
        DriverSourceDescriptor {
            priority: 6,
            name: "Microsoft Hardware Dev Center".to_string(),
            category: "Certification & Validation".to_string(),
            usage: "Ekosistem pengujian, sertifikasi WHQL, dan tanda tangan digital driver Windows".to_string(),
            url: "https://partner.microsoft.com/en-us/dashboard/hardware".to_string(),
        },
    ];

    let chip_vendors = CHIP_VENDORS
        .iter()
        .map(|v| DriverVendorEntry {
            name: v.name.to_string(),
            kind: "chip_vendor".to_string(),
            device_types: v.device_types.to_string(),
            url: v.url.to_string(),
        })
        .collect();

    let oem_vendors = OEM_VENDORS
        .iter()
        .map(|o| DriverVendorEntry {
            name: o.name.to_string(),
            kind: "oem".to_string(),
            device_types: o.device_types.to_string(),
            url: o.url.to_string(),
        })
        .collect();

    DriverSourcesOverview {
        detected_oem,
        detected_model,
        priorities,
        chip_vendors,
        oem_vendors,
    }
}

pub fn provenance_store_path() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"))
        .join("CleanerPeak")
        .join("sdio")
        .join("provenance.json")
}

pub fn load_provenance_map() -> HashMap<String, DriverProvenanceRecord> {
    let path = provenance_store_path();
    let Ok(content) = std::fs::read_to_string(path) else {
        return HashMap::new();
    };
    serde_json::from_str(&content).unwrap_or_default()
}

pub fn save_provenance_record(key: &str, record: DriverProvenanceRecord) {
    let path = provenance_store_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let mut map = load_provenance_map();
    map.insert(key.to_string(), record);
    if let Ok(json) = serde_json::to_string_pretty(&map) {
        let _ = std::fs::write(path, json);
    }
}

#[cfg(target_os = "windows")]
pub fn inspect_file_sha256_and_signature(file_path: &Path) -> (String, String) {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let ps = format!(
        "$p='{p}'; \
        $h=(Get-FileHash -Algorithm SHA256 -Path $p).Hash; \
        $s=(Get-AuthenticodeSignature -FilePath $p).Status.ToString(); \
        @{{ sha256=$h; sig=$s }} | ConvertTo-Json -Compress",
        p = file_path.to_string_lossy().replace('\'', "''")
    );
    if let Ok(out) = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&out.stdout) {
            let sha = val
                .get("sha256")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let sig = val
                .get("sig")
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown")
                .to_string();
            return (sha, sig);
        }
    }
    (String::new(), "Unknown".to_string())
}

#[cfg(test)]
mod tests {
    use super::{build_driver_sources_overview, resolve_vendor_portal};

    #[test]
    fn resolves_chip_vendors_from_pci_and_usb_ids() {
        let (nv, _) = resolve_vendor_portal("PCI\\VEN_10DE&DEV_2786", "", "").unwrap();
        assert_eq!(nv, "NVIDIA");
        let (rt, _) = resolve_vendor_portal("PCI\\VEN_10EC&DEV_8168", "", "").unwrap();
        assert_eq!(rt, "Realtek");
        let (lg, _) = resolve_vendor_portal("USB\\VID_046D&PID_C52B", "", "").unwrap();
        assert_eq!(lg, "Logitech");
        let (gx, _) = resolve_vendor_portal("USB\\VID_27C6&PID_55A4", "", "").unwrap();
        assert_eq!(gx, "Goodix");
    }

    #[test]
    fn builds_complete_multi_source_overview() {
        let overview = build_driver_sources_overview();
        assert_eq!(overview.priorities.len(), 6);
        assert_eq!(overview.chip_vendors.len(), 19);
        assert_eq!(overview.oem_vendors.len(), 13);
    }
}
