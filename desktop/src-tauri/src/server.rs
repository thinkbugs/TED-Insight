use std::fs::{self, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;

use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

pub const DEFAULT_PORT: u16 = 17865;

/// 启动仅绑定 127.0.0.1 的静态内容服务，返回实际端口。
/// 优先使用 preferred_port（保证 localStorage origin 稳定），被占用时顺延；
/// overlay_dir 为可写增量覆盖层（存在同名文件时优先于内置内容包）。
pub fn start(
    static_dir: PathBuf,
    overlay_dir: Option<PathBuf>,
    preferred_port: Option<u16>,
) -> io::Result<u16> {
    let root = static_dir.canonicalize().map_err(|e| {
        io::Error::new(
            io::ErrorKind::NotFound,
            format!("static dir {}: {e}", static_dir.display()),
        )
    })?;
    let overlay = overlay_dir.and_then(|p| p.canonicalize().ok());
    let base_port = preferred_port.unwrap_or(DEFAULT_PORT);
    let (server, port) = bind(base_port)?;
    serve(server, Arc::new(root), overlay.map(Arc::new));
    Ok(port)
}

/// 在指定端口启动静态服务（后端进程意外退出后的同端口降级）。
pub fn start_on(port: u16, static_dir: &Path, overlay_dir: Option<&Path>) -> io::Result<()> {
    let root = static_dir.canonicalize()?;
    let overlay = overlay_dir.and_then(|p| p.canonicalize().ok());
    let server = Server::http(("127.0.0.1", port))
        .map_err(|e| io::Error::new(io::ErrorKind::AddrInUse, e.to_string()))?;
    serve(server, Arc::new(root), overlay.map(Arc::new));
    Ok(())
}

fn serve(server: Server, root: Arc<PathBuf>, overlay: Option<Arc<PathBuf>>) {
    let _ = thread::Builder::new()
        .name("ted-static-server".into())
        .spawn(move || {
            for request in server.incoming_requests() {
                let root = root.clone();
                let overlay = overlay.clone();
                thread::spawn(move || handle(request, &root, overlay.as_deref().map(|p| p.as_path())));
            }
        });
}

fn bind(base_port: u16) -> io::Result<(Server, u16)> {
    let mut last = String::new();
    for offset in 0..32u16 {
        let port = base_port.saturating_add(offset);
        match Server::http(("127.0.0.1", port)) {
            Ok(server) => return Ok((server, port)),
            Err(e) => last = e.to_string(),
        }
    }
    Err(io::Error::new(
        io::ErrorKind::AddrInUse,
        format!("无法绑定本地端口 {base_port}+: {last}"),
    ))
}

fn handle(request: Request, root: &Path, overlay: Option<&Path>) {
    if !matches!(request.method(), Method::Get | Method::Head) {
        let _ = request.respond(Response::empty(StatusCode(405)));
        return;
    }
    let raw = request.url().to_string();
    // 自动化验证钩子：仅当设置 TED_SMOKE_LOG 时启用，把 /__smoke?key=value 追加写入日志
    if let Ok(log_path) = std::env::var("TED_SMOKE_LOG") {
        if raw.split('?').next().unwrap_or("") == "/__smoke" {
            let msg = percent_decode(raw.splitn(2, '?').nth(1).unwrap_or(""));
            if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&log_path) {
                let _ = writeln!(f, "{msg}");
            }
            let _ = request.respond(Response::empty(StatusCode(204)));
            return;
        }
    }
    let path_part = raw.split('?').next().unwrap_or("/");
    let decoded = percent_decode(path_part);
    if decoded.contains('\\') || decoded.contains('\0') {
        let _ = request.respond(Response::empty(StatusCode(400)));
        return;
    }
    let rel = decoded.trim_start_matches('/');
    let rel = if rel.is_empty() { "index.html" } else { rel };
    if !rel.split('/').all(|seg| !seg.is_empty() && seg != ".." && seg != ".") {
        let _ = request.respond(Response::empty(StatusCode(403)));
        return;
    }
    let full = match resolve_file(root, overlay, rel) {
        Some(p) => p,
        None => {
            let _ = request.respond(Response::empty(StatusCode(404)));
            return;
        }
    };
    let data = match fs::read(&full) {
        Ok(d) => d,
        Err(_) => {
            let _ = request.respond(Response::empty(StatusCode(500)));
            return;
        }
    };
    let mime = mime_for(&full);
    let total = data.len();
    let is_head = matches!(request.method(), Method::Head);

    let range_header = request
        .headers()
        .iter()
        .find(|h| h.field.equiv("Range"))
        .map(|h| h.value.as_str().to_string());
    if let Some((start, end)) = range_header.as_deref().and_then(|r| parse_range(r, total)) {
        let slice = if is_head { Vec::new() } else { data[start..=end].to_vec() };
        let mut resp = Response::from_data(slice).with_status_code(StatusCode(206));
        add_header(&mut resp, "Content-Type", mime);
        add_header(&mut resp, "Accept-Ranges", "bytes");
        add_header(&mut resp, "Content-Range", &format!("bytes {start}-{end}/{total}"));
        add_header(&mut resp, "Cache-Control", "no-cache");
        let _ = request.respond(resp);
        return;
    }

    if is_head {
        let mut resp = Response::empty(StatusCode(200));
        add_header(&mut resp, "Content-Type", mime);
        add_header(&mut resp, "Accept-Ranges", "bytes");
        add_header(&mut resp, "Content-Length", &total.to_string());
        add_header(&mut resp, "Cache-Control", "no-cache");
        let _ = request.respond(resp);
        return;
    }

    let mut resp = Response::from_data(data).with_status_code(StatusCode(200));
    add_header(&mut resp, "Content-Type", mime);
    add_header(&mut resp, "Accept-Ranges", "bytes");
    add_header(&mut resp, "Cache-Control", "no-cache");
    let _ = request.respond(resp);
}

fn resolve_file(root: &Path, overlay: Option<&Path>, rel: &str) -> Option<PathBuf> {
    if let Some(ov) = overlay {
        if let Ok(p) = ov.join(rel).canonicalize() {
            if p.starts_with(ov) && p.is_file() {
                return Some(p);
            }
        }
    }
    match root.join(rel).canonicalize() {
        Ok(p) if p.starts_with(root) && p.is_file() => Some(p),
        _ => None,
    }
}

fn add_header<R: Read>(resp: &mut Response<R>, name: &str, value: &str) {
    if let Ok(h) = Header::from_bytes(name.as_bytes(), value.as_bytes()) {
        resp.add_header(h);
    }
}

fn parse_range(value: &str, total: usize) -> Option<(usize, usize)> {
    let spec = value.trim().strip_prefix("bytes=")?;
    let (a, b) = spec.split_once('-')?;
    if total == 0 {
        return None;
    }
    let start: usize = if a.trim().is_empty() {
        0
    } else {
        a.trim().parse().ok()?
    };
    let mut end: usize = if b.trim().is_empty() {
        total - 1
    } else {
        b.trim().parse().ok()?
    };
    if start >= total {
        return None;
    }
    if end >= total {
        end = total - 1;
    }
    if end < start {
        return None;
    }
    Some((start, end))
}

fn mime_for(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") | Some("htm") => "text/html; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("ico") => "image/x-icon",
        Some("vtt") => "text/vtt; charset=utf-8",
        Some("txt") | Some("md") => "text/plain; charset=utf-8",
        Some("wasm") => "application/wasm",
        Some("mp4") => "video/mp4",
        Some("m4a") => "audio/mp4",
        Some("mp3") => "audio/mpeg",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        _ => "application/octet-stream",
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push(h * 16 + l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_percent_paths() {
        assert_eq!(percent_decode("/data/talks/ed%2D1.json"), "/data/talks/ed-1.json");
        assert_eq!(percent_decode("/site/js/app.js?v=1"), "/site/js/app.js?v=1");
    }

    #[test]
    fn parses_ranges() {
        assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 99)));
        assert_eq!(parse_range("bytes=900-", 1000), Some((900, 999)));
        assert_eq!(parse_range("bytes=0-9999", 1000), Some((0, 999)));
        assert_eq!(parse_range("bytes=1000-", 1000), None);
        assert_eq!(parse_range("bytes=5-2", 1000), None);
    }

    #[test]
    fn mime_types() {
        assert!(mime_for(Path::new("app.js")).contains("javascript"));
        assert_eq!(mime_for(Path::new("index.json")), "application/json; charset=utf-8");
        assert_eq!(mime_for(Path::new("x.unknown")), "application/octet-stream");
    }

    #[test]
    fn overlay_takes_priority() {
        let base = std::env::temp_dir().join(format!("ted-base-{}", std::process::id()));
        let ov = std::env::temp_dir().join(format!("ted-ov-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let _ = fs::remove_dir_all(&ov);
        fs::create_dir_all(&base).unwrap();
        fs::create_dir_all(&ov).unwrap();
        fs::write(base.join("a.txt"), "base").unwrap();
        fs::write(ov.join("a.txt"), "overlay").unwrap();
        let b = base.canonicalize().unwrap();
        let o = ov.canonicalize().unwrap();
        let got = resolve_file(&b, Some(&o), "a.txt").unwrap();
        assert_eq!(fs::read_to_string(got).unwrap(), "overlay");
        assert!(resolve_file(&b, Some(&o), "../x").is_none());
        let _ = fs::remove_dir_all(&base);
        let _ = fs::remove_dir_all(&ov);
    }
}
