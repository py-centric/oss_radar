#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn configure_webkit_wayland_defaults() {
    #[allow(unused_unsafe)]
    unsafe {
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
        if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "0");
        }
    }
}

fn main() {
    for arg in std::env::args().skip(1) {
        if arg == "--help" || arg == "-h" {
            println!(
                "oss-radar {} - OSS Radar desktop application (Tauri v2)",
                env!("CARGO_PKG_VERSION")
            );
            return;
        }
        if arg == "--version" || arg == "-V" {
            println!("oss-radar {}", env!("CARGO_PKG_VERSION"));
            return;
        }
    }

    configure_webkit_wayland_defaults();
    oss_radar_desktop_lib::run();
}
