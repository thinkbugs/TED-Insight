mod backend;
mod server;
mod updater;

use std::fs;
use std::io::{self, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use backend::{Paths, Runtime};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(target_os = "macos")]
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let reload = MenuItemBuilder::with_id("reload", "重新加载")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;
    let check_update = MenuItemBuilder::with_id("check-update", "检查应用更新…")
        .build(app)?;
    let edit_menu = SubmenuBuilder::new(app, "编辑")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let view_menu = SubmenuBuilder::new(app, "显示")
        .item(&reload)
        .separator()
        .fullscreen()
        .build()?;
    let window_menu = SubmenuBuilder::new(app, "窗口")
        .minimize()
        .maximize()
        .separator()
        .close_window()
        .build()?;

    #[cfg(target_os = "macos")]
    {
        let app_menu = SubmenuBuilder::new(app, "TED Insight")
            .about(None)
            .item(&check_update)
            .separator()
            .services()
            .separator()
            .hide()
            .hide_others()
            .show_all()
            .separator()
            .quit()
            .build()?;
        MenuBuilder::new(app)
            .item(&app_menu)
            .item(&edit_menu)
            .item(&view_menu)
            .item(&window_menu)
            .build()
    }
    #[cfg(not(target_os = "macos"))]
    {
        let quit = MenuItemBuilder::with_id("quit", "退出")
            .accelerator("CmdOrCtrl+Q")
            .build(app)?;
        let file_menu = SubmenuBuilder::new(app, "文件")
            .item(&check_update)
            .separator()
            .item(&quit)
            .build()?;
        MenuBuilder::new(app)
            .item(&file_menu)
            .item(&edit_menu)
            .item(&view_menu)
            .item(&window_menu)
            .build()
    }
}

/// 前端自定义无边框窗口控制：轮询 `state_dir/window-request.json` 并执行拖拽/最小化/最大化/关闭
fn spawn_window_request_poller(window: tauri::WebviewWindow, state_dir: std::path::PathBuf) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(70));
        let req = state_dir.join("window-request.json");
        let txt = match fs::read_to_string(&req) {
            Ok(t) => t,
            Err(_) => continue,
        };
        let _ = fs::remove_file(&req);
        let action = serde_json::from_str::<serde_json::Value>(&txt)
            .ok()
            .and_then(|v| v.get("action").and_then(|a| a.as_str()).map(|s| s.to_string()))
            .unwrap_or_default();
        match action.as_str() {
            "drag" => {
                let _ = window.start_dragging();
            }
            "minimize" => {
                let _ = window.minimize();
            }
            "toggle-maximize" => {
                if window.is_maximized().unwrap_or(false) {
                    let _ = window.unmaximize();
                } else {
                    let _ = window.maximize();
                }
            }
            "close" => {
                let _ = window.close();
            }
            _ => {}
        }
    });
}

fn read_window_state(state_dir: &std::path::Path) -> Option<(f64, f64, f64, f64)> {
    let txt = fs::read_to_string(state_dir.join("window-state.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&txt).ok()?;
    let w = v.get("w")?.as_f64()?;
    let h = v.get("h")?.as_f64()?;
    if w < 1060.0 || h < 680.0 {
        return None;
    }
    let x = v.get("x").and_then(|x| x.as_f64()).unwrap_or(-1.0);
    let y = v.get("y").and_then(|x| x.as_f64()).unwrap_or(-1.0);
    Some((w, h, x, y))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_menu_event(|app, event| match event.id().0.as_str() {
            "reload" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.eval("window.location.reload()");
                }
            }
            "check-update" => {
                if let Some(rt) = app.try_state::<Arc<Runtime>>() {
                    let app2 = app.clone();
                    let paths = Paths {
                        static_dir: rt.static_dir.clone(),
                        state_dir: rt.state_dir.clone(),
                        overlay_dir: rt.overlay_dir.clone(),
                        logs_dir: rt.state_dir.join("logs"),
                    };
                    thread::spawn(move || updater::do_check_and_report(&app2, &paths, updater::CheckMode::Interactive));
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let paths = backend::resolve_paths(&handle);
            backend::seed_users_db(&handle, &paths.state_dir);
            if !paths.static_dir.join("index.html").is_file() {
                return Err(io::Error::new(
                    io::ErrorKind::NotFound,
                    format!(
                        "找不到内置内容目录：{}。请先运行 python3 tools/export_static.py --out dist/desktop-web --desktop 后重新构建。",
                        paths.static_dir.display()
                    ),
                )
                .into());
            }

            // 仅静态内容服务（自动化/冒烟检查用，不拉起 Python 后端）
            if std::env::var("TED_SERVE_ONLY").is_ok() {
                let overlay = std::env::var("TED_OVERLAY_DIR").ok().map(std::path::PathBuf::from);
                let port = server::start(paths.static_dir.clone(), overlay, None)?;
                println!("TED_STATIC_URL=http://127.0.0.1:{port}/");
                let _ = io::stdout().flush();
                loop {
                    thread::sleep(Duration::from_secs(3600));
                }
            }

            // 1) 优先拉起完整本地后端（sidecar 或开发模式 Python）；失败则回退静态模式
            let preferred = backend::pick_port();
            let mut child = backend::start(&handle, &paths, preferred);
            let mut healthy = false;
            if let Some(ch) = child.as_mut() {
                healthy = backend::wait_healthy(preferred, ch, Duration::from_secs(25));
            }
            let (port, mode) = if healthy {
                eprintln!("[ted] 本地完整后端已就绪：http://127.0.0.1:{preferred}/");
                (preferred, "backend".to_string())
            } else {
                if let Some(mut ch) = child.take() {
                    let _ = ch.kill();
                    let _ = ch.wait();
                }
                eprintln!("[ted] 本地后端未就绪，回退为静态内容模式");
                let p = server::start(
                    paths.static_dir.clone(),
                    Some(paths.overlay_dir.clone()),
                    Some(preferred),
                )?;
                (p, "static".to_string())
            };

            let runtime = Arc::new(Runtime {
                port,
                mode: mode.clone(),
                static_dir: paths.static_dir.clone(),
                overlay_dir: paths.overlay_dir.clone(),
                state_dir: paths.state_dir.clone(),
                child: Mutex::new(child),
                shutting_down: AtomicBool::new(false),
            });
            app.manage(runtime.clone());

            // 2) 原生菜单：仅 macOS 保留应用菜单（Windows 使用无边框无菜单 + 前端自定义窗口按钮）
            #[cfg(target_os = "macos")]
            {
                let menu = build_menu(&handle)?;
                app.set_menu(menu)?;
            }

            // 3) 主窗口（记忆尺寸/位置 + 深色底色避免白闪）
            let frameless = cfg!(target_os = "windows") && mode == "backend";
            let page = if frameless {
                format!("http://127.0.0.1:{port}/?chrome=frameless")
            } else {
                format!("http://127.0.0.1:{port}/")
            };
            let url: tauri::Url = page.parse()?;
            let (w, h, x, y) = read_window_state(&paths.state_dir).unwrap_or((1440.0, 920.0, -1.0, -1.0));
            let mut wb = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("TED Insight")
                .inner_size(w, h)
                .min_inner_size(1060.0, 680.0)
                .background_color(tauri::window::Color(5, 5, 6, 255));
            if frameless {
                wb = wb.decorations(false);
            }
            if x >= 0.0 && y >= 0.0 {
                wb = wb.position(x, y);
            }
            let window = wb.build()?;
            spawn_window_request_poller(window.clone(), paths.state_dir.clone());
            let wsave = window.clone();
            let state_dir_c = paths.state_dir.clone();
            window.on_window_event(move |event| {
                if matches!(
                    event,
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed
                ) {
                    if wsave.is_maximized().unwrap_or(false) {
                        return;
                    }
                    if let (Ok(sz), Ok(pos)) = (wsave.inner_size(), wsave.outer_position()) {
                        let sf = wsave.scale_factor().unwrap_or(1.0);
                        let v = serde_json::json!({
                            "w": sz.width as f64 / sf,
                            "h": sz.height as f64 / sf,
                            "x": pos.x as f64 / sf,
                            "y": pos.y as f64 / sf,
                        });
                        backend::write_json_atomic(&state_dir_c.join("window-state.json"), &v);
                    }
                }
            });

            // 4) 后端看门狗：意外退出时在原端口启动静态服务并刷新页面（前端自动降级）
            if mode == "backend" {
                let rt = runtime.clone();
                let w2 = window.clone();
                thread::spawn(move || loop {
                    thread::sleep(Duration::from_millis(350));
                    if rt.shutting_down.load(Ordering::SeqCst) {
                        return;
                    }
                    let mut guard = match rt.child.lock() {
                        Ok(g) => g,
                        Err(_) => return,
                    };
                    let exited = match guard.as_mut() {
                        Some(ch) => matches!(ch.try_wait(), Ok(Some(_))),
                        None => true,
                    };
                    if exited {
                        *guard = None;
                        drop(guard);
                        eprintln!("[ted] 本地后端意外退出，切换为静态内容模式");
                        if server::start_on(rt.port, &rt.static_dir, Some(&rt.overlay_dir)).is_ok() {
                            let _ = w2.eval("window.location.reload()");
                        }
                        return;
                    }
                });
            }

            // 5) WKWebView 自动探针（仅 TED_SMOKE_LOG 设置时注入）
            if std::env::var("TED_SMOKE_LOG").is_ok() {
                let w = window.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(4));
                    let _ = w.eval(include_str!("smoke.js"));
                });
            }

            // 6) 应用更新：设置页请求桥 + 启动自动检查
            updater::spawn_request_poller(handle.clone(), paths.clone(), runtime.clone());
            if std::env::var("TED_SKIP_UPDATE_CHECK").is_err() {
                updater::spawn_startup_check(handle.clone(), paths.clone());
            }

            let _ = window.set_focus();
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building TED Insight")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(rt) = app_handle.try_state::<Arc<Runtime>>() {
                    rt.stop();
                }
            }
        });
}
