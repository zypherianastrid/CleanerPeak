use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayAction {
    Open,
    HealthCheck,
    JunkCleaner,
    OptimizeRam,
    ToggleWidget,
    Monitor,
    Quit,
}

impl TrayAction {
    pub const fn id(self) -> &'static str {
        match self {
            Self::Open => "tray_open",
            Self::HealthCheck => "tray_health_check",
            Self::JunkCleaner => "tray_junk_cleaner",
            Self::OptimizeRam => "tray_optimize_ram",
            Self::ToggleWidget => "tray_toggle_widget",
            Self::Monitor => "tray_monitor",
            Self::Quit => "tray_quit",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        match id {
            "tray_open" => Some(Self::Open),
            "tray_health_check" => Some(Self::HealthCheck),
            "tray_junk_cleaner" => Some(Self::JunkCleaner),
            "tray_optimize_ram" => Some(Self::OptimizeRam),
            "tray_toggle_widget" => Some(Self::ToggleWidget),
            "tray_monitor" => Some(Self::Monitor),
            "tray_quit" => Some(Self::Quit),
            _ => None,
        }
    }
}

fn reveal_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn init_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let open_item =
        MenuItem::with_id(app, TrayAction::Open.id(), "Open CleanerPeak", true, None::<&str>)?;
    let health_item = MenuItem::with_id(
        app,
        TrayAction::HealthCheck.id(),
        "Health Check",
        true,
        None::<&str>,
    )?;
    let junk_item = MenuItem::with_id(
        app,
        TrayAction::JunkCleaner.id(),
        "Junk Cleaner",
        true,
        None::<&str>,
    )?;
    let ram_item = MenuItem::with_id(
        app,
        TrayAction::OptimizeRam.id(),
        "Optimize RAM Now",
        true,
        None::<&str>,
    )?;
    let monitor_item = MenuItem::with_id(
        app,
        TrayAction::Monitor.id(),
        "Live Monitor",
        true,
        None::<&str>,
    )?;
    let widget_item = MenuItem::with_id(
        app,
        TrayAction::ToggleWidget.id(),
        "Toggle Mini Widget",
        true,
        None::<&str>,
    )?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, TrayAction::Quit.id(), "Quit", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &open_item,
            &health_item,
            &junk_item,
            &ram_item,
            &monitor_item,
            &widget_item,
            &sep,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id("cleanerpeak-tray")
        .menu(&menu)
        .tooltip("CleanerPeak")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let Some(action) = TrayAction::from_id(event.id().as_ref()) else {
                return;
            };
            match action {
                TrayAction::Open => reveal_main_window(app),
                TrayAction::HealthCheck => {
                    reveal_main_window(app);
                    let _ = app.emit("tray:navigate", "/");
                }
                TrayAction::JunkCleaner => {
                    reveal_main_window(app);
                    let _ = app.emit("tray:navigate", "/junk");
                }
                TrayAction::OptimizeRam => {
                    if let Ok(res) = crate::modules::optimizer::optimize_ram_sync() {
                        let _ = app.emit("tray:ram_optimized", res);
                    }
                }
                TrayAction::Monitor => {
                    reveal_main_window(app);
                    let _ = app.emit("tray:navigate", "/monitor");
                }
                TrayAction::ToggleWidget => {
                    let _ = crate::modules::platform::toggle_mini_widget_window(app);
                }
                TrayAction::Quit => {
                    tracing::info!("Exiting CleanerPeak from system tray");
                    app.exit(0);
                }
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                reveal_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    tracing::info!("System tray initialized");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::TrayAction;

    #[test]
    fn tray_action_roundtrip() {
        for action in [
            TrayAction::Open,
            TrayAction::HealthCheck,
            TrayAction::JunkCleaner,
            TrayAction::OptimizeRam,
            TrayAction::ToggleWidget,
            TrayAction::Monitor,
            TrayAction::Quit,
        ] {
            assert_eq!(TrayAction::from_id(action.id()), Some(action));
        }
        assert_eq!(TrayAction::from_id("unknown"), None);
    }
}
