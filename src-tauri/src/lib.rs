use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                if let Err(error) = window.show().and_then(|()| window.set_focus()) {
                    eprintln!("Could not focus the existing PROJECT 404 window: {error}");
                }
            }
        }));
    }

    builder = builder.plugin(tauri_plugin_deep_link::init());

    #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
    {
        use tauri_plugin_deep_link::DeepLinkExt;

        builder = builder.setup(|app| {
            app.deep_link().register_all()?;
            Ok(())
        });
    }

    builder
        .run(tauri::generate_context!())
        .expect("failed to run PROJECT 404");
}
