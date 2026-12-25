use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

use crate::backend::{Paths, Runtime};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum CheckMode {
    /// 设置页触发：只更新状态文件，不弹原生对话框
    Silent,
    /// 启动自动检查：仅发现新版本时弹对话框
    Auto,
    /// 菜单触发：任何结果都给出原生提示
    Interactive,
}

fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn status_path(paths: &Paths) -> std::path::PathBuf {
    paths.state_dir.join("app-status.json")
}

fn request_path(paths: &Paths) -> std::path::PathBuf {
    paths.state_dir.join("app-request.json")
}

fn write_status(paths: &Paths, update: serde_json::Value) {
    let val = serde_json::json!({
        "version": env!("CARGO_PKG_VERSION"),
        "update": update,
        "updatedAt": now_secs(),
    });
    crate::backend::write_json_atomic(&status_path(paths), &val);
}

fn build_updater(app: &AppHandle) -> Result<tauri_plugin_updater::Updater, String> {
    let mut builder = app.updater_builder();
    // 测试/灰度时可覆盖更新源（默认读取 tauri.conf.json 中的 GitHub Releases 地址）
    if let Ok(url) = std::env::var("TED_UPDATE_ENDPOINT") {
        if let Ok(u) = url.parse() {
            builder = builder.endpoints(vec![u]).map_err(|e| e.to_string())?;
        }
    }
    builder.build().map_err(|e| e.to_string())
}

fn check_now(app: &AppHandle) -> Result<Option<(String, String)>, String> {
    let updater = build_updater(app)?;
    let res = tauri::async_runtime::block_on(async { updater.check().await });
    match res {
        Ok(Some(u)) => Ok(Some((u.version.clone(), u.body.clone().unwrap_or_default()))),
        Ok(None) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn confirm_update_dialog(app: &AppHandle, version: &str, notes: &str) {
    let app2 = app.clone();
    let version = version.to_string();
    let notes = notes.to_string();
    let cur = env!("CARGO_PKG_VERSION");
    let note_text = if notes.trim().is_empty() {
        "包含体验改进与问题修复。".to_string()
    } else {
        notes.chars().take(300).collect::<String>()
    };
    let msg = format!("发现新版本 v{version}（当前 v{cur}）。\n\n{note_text}\n\n是否立即下载并安装？");
    app.dialog()
        .message(msg)
        .title("TED Insight 应用更新")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom("立即更新".into(), "稍后".into()))
        .show(move |yes| {
            if yes {
                let a = app2.clone();
                thread::spawn(move || {
                    let paths = current_paths(&a);
                    if let Some(p) = paths {
                        let _ = install_now(&a, &p);
                    }
                });
            }
        });
}

fn current_paths(app: &AppHandle) -> Option<Paths> {
    let rt = app.try_state::<Arc<Runtime>>()?;
    Some(Paths {
        static_dir: rt.static_dir.clone(),
        state_dir: rt.state_dir.clone(),
        overlay_dir: rt.overlay_dir.clone(),
        logs_dir: rt.state_dir.join("logs"),
    })
}

pub fn do_check_and_report(app: &AppHandle, paths: &Paths, mode: CheckMode) {
    write_status(paths, serde_json::json!({"state": "checking", "message": "正在检查更新…", "progress": 0}));
    match check_now(app) {
        Ok(Some((version, notes))) => {
            write_status(
                paths,
                serde_json::json!({"state": "available", "version": version, "notes": notes, "progress": 0}),
            );
            confirm_update_dialog(app, &version, &notes);
        }
        Ok(None) => {
            write_status(
                paths,
                serde_json::json!({"state": "uptodate", "message": "应用已是最新版本", "progress": 100}),
            );
            if mode == CheckMode::Interactive {
                app.dialog()
                    .message(format!("当前已是最新版本 v{}。", env!("CARGO_PKG_VERSION")))
                    .title("TED Insight 应用更新")
                    .kind(MessageDialogKind::Info)
                    .buttons(MessageDialogButtons::Ok)
                    .show(|_| {});
            }
        }
        Err(e) => {
            write_status(
                paths,
                serde_json::json!({"state": "error", "error": e, "message": "检查更新失败"}),
            );
            if mode == CheckMode::Interactive {
                app.dialog()
                    .message(format!("检查更新失败：{e}\n\n请检查网络连接后重试。"))
                    .title("TED Insight 应用更新")
                    .kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::Ok)
                    .show(|_| {});
            }
        }
    }
}

pub fn install_now(app: &AppHandle, paths: &Paths) -> Result<(), String> {
    write_status(paths, serde_json::json!({"state": "checking", "message": "正在准备更新…", "progress": 0}));
    let updater = build_updater(app)?;
    let maybe = tauri::async_runtime::block_on(async { updater.check().await }).map_err(|e| e.to_string())?;
    let update = match maybe {
        Some(u) => u,
        None => {
            write_status(paths, serde_json::json!({"state": "uptodate", "message": "应用已是最新版本", "progress": 100}));
            return Ok(());
        }
    };
    let version = update.version.clone();
    write_status(
        paths,
        serde_json::json!({"state": "downloading", "version": version, "progress": 0, "message": "正在下载新版本…"}),
    );
    let p_chunk = paths.clone();
    let v_chunk = version.clone();
    let p_fin = paths.clone();
    let v_fin = version.clone();
    let res = tauri::async_runtime::block_on(async {
        let mut downloaded: usize = 0;
        let mut last_write = Instant::now() - Duration::from_secs(5);
        update
            .download_and_install(
                move |chunk, total| {
                    downloaded += chunk;
                    let done = total.map(|t| t > 0 && downloaded as u64 >= t).unwrap_or(false);
                    if done || last_write.elapsed() >= Duration::from_millis(160) {
                        last_write = Instant::now();
                        let progress = total
                            .map(|t| if t > 0 { ((downloaded as u64 * 100 / t).min(99)) as u8 } else { 0 })
                            .unwrap_or(0);
                        write_status(
                            &p_chunk,
                            serde_json::json!({
                                "state": "downloading",
                                "version": v_chunk,
                                "progress": progress,
                                "message": format!("正在下载新版本（{}%）…", progress),
                            }),
                        );
                    }
                },
                move || {
                    write_status(
                        &p_fin,
                        serde_json::json!({
                            "state": "installing",
                            "version": v_fin,
                            "progress": 100,
                            "message": "正在安装更新…",
                        }),
                    );
                },
            )
            .await
    });
    match res {
        Ok(()) => {
            write_status(
                paths,
                serde_json::json!({
                    "state": "installing",
                    "version": version,
                    "progress": 100,
                    "message": "更新已安装，正在重启应用…",
                }),
            );
            // 重启前停止本地后端，避免新进程端口被旧 sidecar 占用
            if let Some(rt) = app.try_state::<Arc<Runtime>>() {
                rt.stop();
            }
            app.restart();
        }
        Err(e) => {
            let msg = e.to_string();
            write_status(
                paths,
                serde_json::json!({"state": "error", "version": version, "error": msg, "message": "下载或安装更新失败"}),
            );
            Err(msg)
        }
    }
}

/// 设置页通过 /api/desktop/app/{check,install} 写入请求文件，这里轮询执行
pub fn spawn_request_poller(app: AppHandle, paths: Paths, runtime: Arc<Runtime>) {
    let busy = Arc::new(AtomicBool::new(false));
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(600));
        let p = request_path(&paths);
        let txt = match std::fs::read_to_string(&p) {
            Ok(t) => t,
            Err(_) => continue,
        };
        let _ = std::fs::remove_file(&p);
        let action = serde_json::from_str::<serde_json::Value>(&txt)
            .ok()
            .and_then(|v| v.get("action").and_then(|a| a.as_str()).map(|s| s.to_string()))
            .unwrap_or_default();
        if action.is_empty() || busy.swap(true, Ordering::SeqCst) {
            continue;
        }
        let app2 = app.clone();
        let paths2 = paths.clone();
        let busy2 = busy.clone();
        let rt_keep = runtime.clone();
        thread::spawn(move || {
            let _ = &rt_keep;
            match action.as_str() {
                "check" => do_check_and_report(&app2, &paths2, CheckMode::Silent),
                "install" => {
                    let _ = install_now(&app2, &paths2);
                }
                _ => {}
            }
            busy2.store(false, Ordering::SeqCst);
        });
    });
}

pub fn spawn_startup_check(app: AppHandle, paths: Paths) {
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(5));
        do_check_and_report(&app, &paths, CheckMode::Auto);
    });
}
