use std::env;
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

pub struct Runtime {
    pub port: u16,
    pub mode: String,
    pub static_dir: PathBuf,
    pub overlay_dir: PathBuf,
    pub state_dir: PathBuf,
    pub child: Mutex<Option<Child>>,
    pub shutting_down: AtomicBool,
}

#[derive(Clone)]
pub struct Paths {
    pub static_dir: PathBuf,
    pub state_dir: PathBuf,
    pub overlay_dir: PathBuf,
    pub logs_dir: PathBuf,
}

impl Runtime {
    pub fn stop(&self) {
        self.shutting_down.store(true, Ordering::SeqCst);
        if let Ok(mut guard) = self.child.lock() {
            if let Some(mut ch) = guard.take() {
                let _ = ch.kill();
                let _ = ch.wait();
            }
        }
    }
}

/// Windows 上 Tauri 的 resource_dir() 返回 `\\?\C:\...` 扩展路径；
/// 传给 Python 静态服务时会与 `/` 混用导致目录判断失败（GET / 404），这里统一还原为普通路径。
fn strip_verbatim(p: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        let s = p.to_string_lossy();
        if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{}", rest));
        }
        if let Some(rest) = s.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    p
}

pub fn resolve_static_dir(app: &AppHandle) -> PathBuf {
    if let Ok(p) = std::env::var("TED_WEB_STATIC") {
        let p = strip_verbatim(PathBuf::from(p));
        if p.join("index.html").is_file() {
            return p;
        }
    }
    if let Ok(res) = app.path().resource_dir() {
        let res = strip_verbatim(res);
        for cand in [
            res.join("web-static"),
            res.join("web-static").join("desktop-web"),
        ] {
            if cand.join("index.html").is_file() {
                return cand;
            }
        }
    }
    let mut cands: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            cands.push(dir.join("web-static"));
            cands.push(dir.join("../../../dist/desktop-web"));
            cands.push(dir.join("../../../../dist/desktop-web"));
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        cands.push(cwd.join("dist/desktop-web"));
        cands.push(cwd.join("../dist/desktop-web"));
    }
    cands.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../dist/desktop-web"));
    for c in cands {
        let c = strip_verbatim(c);
        if c.join("index.html").is_file() {
            return c;
        }
    }
    strip_verbatim(
        app.path()
            .resource_dir()
            .map(|p| p.join("web-static"))
            .unwrap_or_else(|_| PathBuf::from("web-static")),
    )
}

pub fn resolve_paths(app: &AppHandle) -> Paths {
    let static_dir = strip_verbatim(resolve_static_dir(app));
    let state_dir = strip_verbatim(
        app.path()
            .app_data_dir()
            .unwrap_or_else(|_| std::env::temp_dir().join("com.tedinsight.desktop")),
    );
    let overlay_dir = state_dir.join("overlay");
    let logs_dir = state_dir.join("logs");
    let _ = fs::create_dir_all(&overlay_dir);
    let _ = fs::create_dir_all(&logs_dir);
    Paths { static_dir, state_dir, overlay_dir, logs_dir }
}

/// 首次启动把 5 个测试账号的种子数据库复制到可写应用数据目录（不覆盖已有数据）
pub fn seed_users_db(app: &AppHandle, state_dir: &Path) {
    let target = state_dir.join("users.db");
    if target.exists() {
        return;
    }
    let mut cands: Vec<PathBuf> = Vec::new();
    if let Ok(res) = app.path().resource_dir() {
        cands.push(strip_verbatim(res).join("backend").join("seed-users.db"));
    }
    cands.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/seed-users.db"));
    for c in cands {
        if c.is_file() {
            let _ = fs::copy(strip_verbatim(c), &target);
            break;
        }
    }
}

pub fn pick_port() -> u16 {
    for p in 17865..17920u16 {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", p)) {
            drop(l);
            return p;
        }
    }
    17865
}

fn find_exe(app: &AppHandle) -> Option<PathBuf> {
    let exe_name = if cfg!(windows) { "ted-server.exe" } else { "ted-server" };
    let mut cands: Vec<PathBuf> = Vec::new();
    if let Ok(p) = std::env::var("TED_BACKEND") {
        cands.push(PathBuf::from(p));
    }
    if let Ok(res) = app.path().resource_dir() {
        cands.push(strip_verbatim(res).join("backend").join(exe_name));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(d) = exe.parent() {
            cands.push(strip_verbatim(d.to_path_buf()).join("backend").join(exe_name));
            cands.push(strip_verbatim(d.to_path_buf()).join(exe_name));
        }
    }
    cands.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../backend-dist").join(exe_name));
    cands.into_iter().find(|p| p.is_file())
}

fn has_cmd(name: &str) -> bool {
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            if dir.join(name).is_file() || dir.join(format!("{name}.exe")).is_file() {
                return true;
            }
        }
    }
    false
}

fn build_command(app: &AppHandle, paths: &Paths, port: u16) -> Option<Command> {
    let mut cmd: Command;
    if let Some(bin) = find_exe(app) {
        cmd = Command::new(bin);
    } else {
        // 开发模式兜底：无 sidecar 时用系统 Python 直接运行项目 server.py
        let server_py = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../server.py");
        if !server_py.is_file() {
            return None;
        }
        let py = env::var("TED_DEV_PYTHON").ok().or_else(|| {
            ["python3", "python"]
                .iter()
                .find(|n| has_cmd(n))
                .map(|s| s.to_string())
        })?;
        cmd = Command::new(py);
        cmd.arg(server_py);
    }
    cmd.arg("--port")
        .arg(port.to_string())
        .arg("--root")
        .arg(&paths.static_dir)
        .arg("--data")
        .arg(paths.static_dir.join("data"))
        .arg("--state")
        .arg(&paths.state_dir)
        .arg("--overlay")
        .arg(&paths.overlay_dir)
        .env("TED_DESKTOP", "1")
        .env("TED_APP_VERSION", env!("CARGO_PKG_VERSION"))
        .env("TED_DATA_DIR", paths.static_dir.join("data"))
        .env("TED_STATE_DIR", &paths.state_dir)
        .env("TED_OVERLAY_DIR", &paths.overlay_dir)
        .env("TED_WEB_ROOT", &paths.static_dir)
        .env("TED_PARENT_PID", std::process::id().to_string())
        .env("PYTHONUNBUFFERED", "1")
        .stdin(Stdio::null());
    if let Ok(u) = std::env::var("TED_UPDATE_MANIFEST_URL") {
        cmd.env("TED_UPDATE_MANIFEST_URL", u);
    }
    let log_path = paths.logs_dir.join("backend.log");
    if let Ok(logf) = OpenOptions::new().create(true).append(true).open(&log_path) {
        if let Ok(errf) = logf.try_clone() {
            cmd.stdout(Stdio::from(logf)).stderr(Stdio::from(errf));
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    Some(cmd)
}

pub fn start(app: &AppHandle, paths: &Paths, port: u16) -> Option<Child> {
    let mut cmd = build_command(app, paths, port)?;
    match cmd.spawn() {
        Ok(ch) => Some(ch),
        Err(e) => {
            eprintln!("[ted] 启动本地后端失败：{e}");
            None
        }
    }
}

fn http_status_ok(port: u16, path: &str) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(300)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));
    let req = format!("GET {path} HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 96];
    match stream.read(&mut buf) {
        Ok(n) if n > 0 => {
            let s = String::from_utf8_lossy(&buf[..n]);
            s.starts_with("HTTP/1.1 200") || s.starts_with("HTTP/1.0 200")
        }
        _ => false,
    }
}

/// 等待后端 /api/health 就绪；若子进程提前退出则立即返回 false
pub fn wait_healthy(port: u16, child: &mut Child, timeout: Duration) -> bool {
    let start = Instant::now();
    loop {
        if http_status_ok(port, "/api/health") {
            return true;
        }
        if let Ok(Some(_)) = child.try_wait() {
            return false;
        }
        if start.elapsed() >= timeout {
            return false;
        }
        thread::sleep(Duration::from_millis(180));
    }
}

pub fn write_json_atomic(path: &Path, value: &serde_json::Value) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let tmp = path.with_extension("json.tmp");
    if let Ok(s) = serde_json::to_string(value) {
        if fs::write(&tmp, s).is_ok() {
            let _ = fs::rename(tmp, path);
        }
    }
}
