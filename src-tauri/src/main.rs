#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "windows")]
    if std::env::args().nth(1).as_deref() == Some("--clear-notifications") {
        std::process::exit(if sxuni_lib::clear_windows_notifications() { 0 } else { 1 });
    }
    sxuni_lib::run();
}
