import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pipeline import catalog as C  # noqa: E402
from pipeline import cli as CLI  # noqa: E402
from pipeline import qa as Q  # noqa: E402
from pipeline import ted_source as ts  # noqa: E402
from pipeline.align import layout, split_zh  # noqa: E402
from pipeline.segment import build_sentences, estimate_word_timings  # noqa: E402
from pipeline.ted_source import MasterPlaylist, resolve_talk_ref  # noqa: E402
from pipeline.translate import align_reference, build_context  # noqa: E402
from pipeline.vtt import Cue, clean_text, cues_to_vtt, has_cjk, parse_vtt  # noqa: E402


def test_parse_vtt_dedup():
    text = """WEBVTT

1
00:00:01.000 --> 00:00:03.500
Hello <i>world</i>

2
00:00:01.000 --> 00:00:03.500
Hello world
"""
    cues = parse_vtt(text)
    assert len(cues) == 1
    assert cues[0].text == "Hello world"
    assert cues[0].start_ms == 1000 and cues[0].end_ms == 3500


def test_parse_vtt_sorts_and_cleans():
    text = "WEBVTT\n\n2\n00:00:05.000 --> 00:00:06.000\nB &amp; b\n\n1\n00:00:01.000 --> 00:00:02.000\nA\n"
    cues = parse_vtt(text)
    assert [c.text for c in cues] == ["A", "B & b"]


def test_cues_to_vtt_roundtrip():
    cues = [Cue(1000, 2500, "你好")]
    out = cues_to_vtt(cues)
    assert "00:00:01.000 --> 00:00:02.500" in out
    assert parse_vtt(out)[0].text == "你好"


def test_has_cjk_and_clean():
    assert has_cjk("中文") and not has_cjk("hello")
    assert clean_text("a   b\n c") == "a b c"


def test_group_cues_breaks_on_pause():
    cues = [Cue(0, 1000, "Hello there."), Cue(1100, 2000, "General Kenobi."),
            Cue(5000, 6000, "A new thought begins now.")]
    sents = build_sentences(cues)
    assert len(sents) >= 2
    assert sents[0].text.startswith("Hello")


def test_word_timings_span():
    ws = estimate_word_timings("one two three", 0, 3000)
    assert [w.text for w in ws] == ["one", "two", "three"]
    assert ws[0].start_ms == 0 and ws[-1].end_ms == pytest.approx(3000, abs=5)


def test_split_zh_by_punct():
    assert split_zh("你好，世界。", 32) == ["你好，", "世界。"]
    assert all(len(c) <= 8 for c in split_zh("一二三四五六七八九十", 8))


def test_layout_units_within_bounds():
    sents = build_sentences([Cue(0, 4000, "Hello and welcome to the show. Today we talk about curiosity.")])
    units = layout(sents[0], "你好，欢迎来到本期节目。今天我们要聊的是好奇心。")
    assert units
    assert units[0].start_ms >= sents[0].start_ms
    assert units[-1].end_ms <= sents[0].end_ms + 4000
    for a, b in zip(units, units[1:]):
        assert a.start_ms <= b.start_ms


def test_layout_empty():
    sents = build_sentences([Cue(0, 1000, "Hi.")])
    assert layout(sents[0], "") == []


def test_align_reference_matches_overlap():
    sents = build_sentences([Cue(0, 2000, "Hello world."), Cue(4000, 6000, "Second sentence here.")])
    zh = [Cue(0, 2100, "你好，世界。"), Cue(4000, 6000, "第二句话在这里。")]
    hit = align_reference(sents, zh)
    assert hit == 2
    assert sents[0].zh == "你好，世界。"
    assert sents[0].zh_source == "reference"


def test_align_reference_skips_non_cjk():
    sents = build_sentences([Cue(0, 2000, "Hello world.")])
    assert align_reference(sents, [Cue(0, 2000, "Hello world.")]) == 0


def test_build_context_marks_target():
    sents = build_sentences([Cue(0, 1000, "A."), Cue(2000, 3000, "B."), Cue(4000, 5000, "C.")])
    ctx = build_context(sents, 1, window=1)
    assert ">>> [1] B." in ctx


def test_qa_flags_missing_zh():
    talk = {"sentences": [
        {"id": 0, "startMs": 0, "endMs": 1000, "en": "Hi there.", "zh": "你好。", "units": []},
        {"id": 1, "startMs": 1000, "endMs": 2000, "en": "Bye.", "zh": "", "units": []},
    ]}
    qa = Q.check_talk(talk)
    assert qa["empty"] == 1
    assert qa["coverage"] == 0.5
    assert any(i["code"] == "empty" for i in qa["issues"])


def test_qa_no_cjk_and_overlap():
    talk = {"sentences": [{
        "id": 0, "startMs": 0, "endMs": 2000, "en": "Hi.", "zh": "hello",
        "units": [{"startMs": 0, "endMs": 1000, "zh": "a"}, {"startMs": 500, "endMs": 1500, "zh": "b"}],
    }]}
    qa = Q.check_talk(talk)
    assert qa["noCjk"] == 1


def test_master_playlist_parsing():
    text = """#EXTM3U
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=YES,URI="/project_masters/1999/subtitles/en.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio0",NAME="English",LANGUAGE="en",DEFAULT=YES,URI="index-f5-a1.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=100,RESOLUTION=320x180,AUDIO="audio0",SUBTITLES="subs"
index-f1-v1.m3u8
"""
    m = MasterPlaylist(text, "https://hls.ted.com/project_masters/1999")
    subs = m.subtitles()
    assert subs[0]["lang"] == "en"
    assert subs[0]["uri"] == "https://hls.ted.com/project_masters/1999/subtitles/en.m3u8"
    assert m.audio_tracks()[0]["uri"].endswith("index-f5-a1.m3u8")
    assert m.variants()[0]["resolution"] == "320x180"


def test_resolve_talk_ref():
    assert resolve_talk_ref("https://www.ted.com/talks/ken_robinson_do_schools_kill_creativity") == "ken_robinson_do_schools_kill_creativity"
    assert resolve_talk_ref("68") == "68"


def test_catalog_parse_talk_listing_with_quotes():
    text = '          link "Why should you read \\"Waiting for Godot\\"?" url="https://www.ted.com/talks/why_should_you_read_waiting_for_godot"\n'
    items = C.parse_talk_listing(text)
    assert items[0]["slug"] == "why_should_you_read_waiting_for_godot"
    assert items[0]["title"].startswith("Why should you read")


def test_catalog_duration_to_ms():
    assert C.duration_to_ms("4:54") == 294000
    assert C.duration_to_ms("1:02:03") == 3723000
    assert C.duration_to_ms("") == 0


def test_catalog_merge_and_finalize():
    store = {}
    assert C.merge_talks(store, [{"slug": "a", "title": "A", "speaker": "S", "duration": "1:00"}]) == 1
    assert C.merge_talks(store, [{"slug": "a", "title": "A2"}]) == 0
    talks = C.finalize_talks(store, {"a": ["love"]})
    assert talks[0]["durationMs"] == 60000
    assert talks[0]["topics"] == ["love"]
    assert talks[0]["url"].endswith("/talks/a")


def test_catalog_data_integrity():
    cat = ROOT / "data" / "catalog"
    if not (cat / "catalog.json").exists():
        pytest.skip("catalog 尚未生成")
    data = json.loads((cat / "catalog.json").read_text(encoding="utf-8"))
    assert data["talkCount"] == len(data["talks"]) > 5000
    assert data["topicCount"] == len(data["topics"]) > 300
    tree = json.loads((cat / "category-tree.json").read_text(encoding="utf-8"))
    assert tree["count"] == 20
    assert all(c["subs"] for c in tree["categories"])
    slugs = {t["slug"] for t in data["talks"]}
    tt = json.loads((cat / "topic-talks.json").read_text(encoding="utf-8"))
    known = {t["slug"] for t in data["topics"]}
    assert set(tt) <= known, "topic-talks 里出现了 topics.json 之外的 slug"
    for topic, lst in tt.items():
        assert all(s in slugs for s in lst), f"{topic} 里有未知 talk slug"


def test_pick_video_variant_respects_cap():
    text = """#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=278754,RESOLUTION=854x480
v480.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=453723,RESOLUTION=1280x720
v720a.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=733374,RESOLUTION=1280x720
v720b.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1451388,RESOLUTION=1920x1080
v1080.m3u8
"""
    m = MasterPlaylist(text, "https://hls.ted.com/project_masters/1")
    assert ts.pick_video_variant(m, 720)["uri"].endswith("v720b.m3u8")
    assert ts.pick_video_variant(m, 1080)["uri"].endswith("v1080.m3u8")
    assert ts.pick_video_variant(m, 480)["uri"].endswith("v480.m3u8")
    assert ts.pick_video_variant(m, 240)["uri"].endswith("v480.m3u8")


def test_fetch_video_downloads_both_tracks_and_muxes(monkeypatch, tmp_path):
    master_text = """#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio0",NAME="low",URI="a-low.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio0",NAME="high",URI="a-high.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=100,RESOLUTION=1280x720
v720.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=200,RESOLUTION=1920x1080
v1080.m3u8
"""
    m = MasterPlaylist(master_text, "https://hls.ted.com/project_masters/9")
    playlists = {
        "v720.m3u8": "seg-v1.ts\nseg-v2.ts\n",
        "a-high.m3u8": "seg-a1.ts\nseg-a2.ts\n",
    }
    fetched = []

    def fake_get(url, timeout=30, retries=3):
        fetched.append(url)
        for key, body in playlists.items():
            if url.endswith(key):
                return body.encode()
        return b"TS"

    captured = {}

    def fake_run(cmd, check=True, capture_output=True):
        captured["cmd"] = cmd
        v_con = cmd[cmd.index("-i") + 1]
        a_con = cmd[cmd.index("-i", cmd.index("-i") + 1) + 1]
        captured["v"] = Path(v_con).read_text()
        captured["a"] = Path(a_con).read_text()
        Path(cmd[-1]).write_bytes(b"0" * 200_000)

    monkeypatch.setattr(ts, "http_get", fake_get)
    monkeypatch.setattr(ts.subprocess, "run", fake_run)
    out = tmp_path / "media" / "9.mp4"
    ret = ts.fetch_video("9", out, master=m, max_height=720, ffmpeg="/bin/true", workers=2)
    assert ret == out and out.exists()
    assert any(u.endswith("v720.m3u8") for u in fetched)
    assert any(u.endswith("a-high.m3u8") for u in fetched)
    assert captured["v"].count("v00000.ts") == 1 and captured["v"].count("v00001.ts") == 1
    assert captured["a"].count("a00000.ts") == 1 and captured["a"].count("a00001.ts") == 1
    cmd = captured["cmd"]
    assert "-map" in cmd and "0:v:0" in cmd and "1:a:0" in cmd
    assert "-c" in cmd and "copy" in cmd and "+faststart" in cmd


def test_build_talk_upgrades_existing_audio_to_video(monkeypatch, tmp_path):
    from pipeline import build as B

    talk_id = "123"
    talks_dir = tmp_path / "talks"
    talks_dir.mkdir(parents=True)
    old = {
        "id": talk_id, "title": "T", "slug": "t",
        "sentences": [{"id": 0, "startMs": 0, "endMs": 1000, "en": "Hi.",
                       "zh": "你好。", "units": []}],
        "qa": {"coverage": 1.0},
        "media": f"data/media/{talk_id}.m4a", "mediaType": "audio",
    }
    (talks_dir / f"{talk_id}.json").write_text(json.dumps(old, ensure_ascii=False), encoding="utf-8")

    class FakeMaster:
        def subtitles(self):
            return []

    monkeypatch.setattr(B.ts, "load_master", lambda tid: FakeMaster())

    def fake_video(tid, out, master=None, max_height=720, progress=None):
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(b"0" * 200_000)
        return out

    monkeypatch.setattr(B.ts, "fetch_video", fake_video)
    msgs = []
    talk = B.build_talk(talk_id, {"title": "T"}, tmp_path, download_audio=False,
                        download_video=True, video_height=720, progress=msgs.append)
    assert talk["media"] == f"data/media/{talk_id}.mp4"
    assert talk["mediaType"] == "video"
    assert "只补视频" in "".join(msgs)
    saved = json.loads((talks_dir / f"{talk_id}.json").read_text(encoding="utf-8"))
    assert saved["media"].endswith(".mp4")
    assert saved["streamUrl"] == f"https://hls.ted.com/talks/{talk_id}.m3u8"


def test_select_batch_slugs_filters_and_paginates():
    data = ROOT / "data"
    sel = CLI.select_batch_slugs(data, topic="ai", limit=3)
    assert sel["label"] == "主题 ai"
    assert sel["matched"] > 100 and sel["total"] > 100
    assert len(sel["slugs"]) == 3
    page2 = CLI.select_batch_slugs(data, topic="ai", offset=3, limit=3)
    assert len(page2["slugs"]) == 3 and page2["slugs"] != sel["slugs"]

    tree = json.loads((data / "catalog" / "category-tree.json").read_text(encoding="utf-8"))
    c0 = tree["categories"][0]
    by_cat = CLI.select_batch_slugs(data, category=c0["nameZh"], limit=2)
    assert len(by_cat["slugs"]) == 2 and by_cat["total"] > 0

    all_sel = CLI.select_batch_slugs(data, limit=5)
    assert len(all_sel["slugs"]) == 5
    assert all_sel["matched"] == 7772
    assert all_sel["total"] + len(all_sel["noId"]) == 7772
    assert all_sel["total"] >= 5339

    with pytest.raises(ValueError):
        CLI.select_batch_slugs(data, topic="__no_such_topic__")


def test_build_talk_no_subtitles_still_ingests_stream(monkeypatch, tmp_path):
    from pipeline import build as B

    class FakeMaster:
        def subtitles(self):
            return []

    monkeypatch.setattr(B.ts, "load_master", lambda ref, retries=5: FakeMaster())
    msgs = []
    talk = B.build_talk("999001", {"title": "No Subs", "slug": "no_subs"},
                        tmp_path, download_audio=False, download_video=False,
                        stream_url="https://hls.ted.com/talks/999001.m3u8",
                        progress=msgs.append)
    assert talk["sentences"] == []
    assert talk["streamUrl"].endswith("999001.m3u8")
    assert talk["zhMeta"]["note"] == "TED 无字幕轨"
    saved = json.loads((tmp_path / "talks" / "999001.json").read_text(encoding="utf-8"))
    assert saved["sentences"] == []
    # 有 qa 标记的成品重跑应自动 skip
    msgs2 = []
    again = B.build_talk("999001", {"title": "No Subs"}, tmp_path,
                         download_audio=False, progress=msgs2.append)
    assert again["id"] == "999001"
    assert "[skip]" in "".join(msgs2)


def test_fetch_page_meta_stream_query_and_youtube(monkeypatch):
    html_stream = ('<script>{"stream":"https://hls.ted.com/project_masters/12345/manifest.m3u8'
                   '?intro_master_id=9"}</script>')
    monkeypatch.setattr(ts, "http_get", lambda url, timeout=30, retries=3: html_stream.encode())
    rec = ts.fetch_page_meta("some_ted_ed_slug")
    assert rec["id"] == "ed12345"
    assert rec["streamUrl"].endswith("manifest.m3u8?intro_master_id=9")
    assert rec["source"] == "page"

    html_yt = ('<script>{"external":{"__typename":"VideoPlayerExternal",'
               '"service":"YouTube","code":"abcDEF12345"}}</script>')
    monkeypatch.setattr(ts, "http_get", lambda url, timeout=30, retries=3: html_yt.encode())
    rec = ts.fetch_page_meta("some_youtube_slug")
    assert rec["id"] == "ytabcDEF12345"
    assert rec["youtubeId"] == "abcDEF12345"
    assert rec["streamUrl"] == ""
    assert rec["source"] == "youtube"


def test_build_talk_youtube_only_ingests_without_master(monkeypatch, tmp_path):
    from pipeline import build as B

    msgs = []
    talk = B.build_talk("ytabcDEF12345", {"title": "YT Talk", "slug": "yt_talk"},
                        tmp_path, download_audio=False, youtube_id="abcDEF12345",
                        progress=msgs.append)
    assert talk["youtubeId"] == "abcDEF12345"
    assert talk["sentences"] == []
    assert talk["mediaType"] == "youtube"
    assert talk["streamUrl"] == ""
    assert "YouTube 外链" in "".join(msgs)
    saved = json.loads((tmp_path / "talks" / "ytabcDEF12345.json").read_text(encoding="utf-8"))
    assert saved["youtubeId"] == "abcDEF12345"


def test_insight_local_pipeline():
    from pipeline import insight as INS
    talk = INS.load_talk("194922")
    meta = INS.talk_meta(talk)
    ins = INS.build_local_insight(talk, meta)
    assert ins["engine"] == "local"
    for k in ("oneLiner", "abstract", "takeaways", "questions", "keywords"):
        assert ins["core"][k], k
    assert len(ins["cognitive"]["layers"]) == 5
    assert len(ins["thoughtChain"]) >= 4
    assert ins["speechModel"]["structure"] and ins["speechModel"]["rhetoric"]
    assert ins["deepAnalysis"]["strengths"]
    vm = ins["valueModel"]
    assert vm["title"] and vm["summary"] and vm["origin"]["coreValue"] and vm["origin"]["statement"]
    assert 3 <= len(vm["layers"]) <= 5
    assert len(vm["links"]) == len(vm["layers"]) - 1
    assert len(vm["problems"]) == len(vm["layers"])
    assert vm["tensions"] and len(vm["applications"]) >= 3
    for layer in vm["layers"]:
        assert layer["name"] and layer["problem"] and layer["value"] and layer["essence"]
        assert layer["stakeholders"] and len(layer["nodes"]) >= 2
        for node in layer["nodes"]:
            assert node["name"] and node["desc"]
            if "timeMs" in node:
                assert 0 <= node["timeMs"] <= talk["durationMs"] + 5000
    sp = INS.build_local_speech(
        {"topic": "测试主题", "audience": "学生", "durationMin": 5, "tone": "理性", "language": "zh"},
        talk, ins)
    assert sp["engine"] == "local" and len(sp["body"]) >= 2
    assert sp["markdown"].startswith("#")
    assert sp["charCount"] > 100


def test_value_model_ai_merge_and_backfill(tmp_path, monkeypatch):
    from pipeline import insight as INS
    talk = INS.load_talk("194922")
    meta = INS.talk_meta(talk)
    ins = INS.build_local_insight(talk, meta)
    # 本地结果确定性（静态导出与增量更新要求可复现）
    assert INS.build_local_value_model(talk, meta, ins["core"]) == ins["valueModel"]
    ai_vm = {
        "title": "AI 价值链路",
        "origin": {"coreValue": "好奇心", "question": "如何守护好奇心？"},
        "summary": "AI 摘要",
        "layers": [
            {"key": "self", "name": "自我链路", "essence": "起点", "problem": "个体问题", "value": "个体价值",
             "nodes": [{"name": "好奇心", "kind": "动力", "desc": "愿意探索", "timeMs": 12000, "quote": "why?"}]},
            {"name": "关系链路", "problem": "关系问题", "value": "关系价值",
             "nodes": [{"name": "信任"}, {"name": "共情"}]},
            {"key": "organization", "name": "组织链路", "problem": "组织问题", "value": "组织价值",
             "nodes": [{"name": "制度设计", "desc": "规则"}]},
            {"key": "society", "name": "社会链路", "problem": "社会问题", "value": "社会价值",
             "nodes": [{"name": "公共信任", "desc": "合作"}]},
        ],
        "links": [{"from": "自我链路", "to": "关系链路", "relation": "连接", "desc": "价值传导"}],
        "tensions": [{"title": "个体与制度", "detail": "边界"}],
        "applications": ["先观察自己", "再理解他人"],
    }
    merged = INS._merge_insight(ins, {"valueModel": ai_vm}, "test-model")
    mvm = merged["valueModel"]
    assert mvm["title"] == "AI 价值链路" and mvm["origin"]["coreValue"] == "好奇心"
    assert [l["name"] for l in mvm["layers"]] == ["自我链路", "关系链路", "组织链路", "社会链路"]
    assert mvm["layers"][0]["nodes"][0]["timeMs"] == 12000
    assert mvm["layers"][1]["short"] == "关系" and mvm["layers"][2]["stakeholders"]
    # AI 只给 2 层时回退本地完整结构
    weak = INS._merge_insight(ins, {"valueModel": {"layers": ai_vm["layers"][:2]}}, "m")
    assert len(weak["valueModel"]["layers"]) == len(ins["valueModel"]["layers"])
    # 旧缓存补全
    old = {"talkId": "194922", "engine": "local", "core": ins["core"]}
    assert "valueModel" not in old
    INS.ensure_value_model(old, talk, meta)
    assert len(old["valueModel"]["layers"]) >= 3
    monkeypatch.setattr(INS, "INSIGHTS_DIR", tmp_path)
    (tmp_path / "194922.json").write_text(json.dumps({"talkId": "194922", "engine": "local", "core": ins["core"]}, ensure_ascii=False), encoding="utf-8")
    got = INS.get_or_build_local_insight("194922", save=True)
    assert len(got["valueModel"]["layers"]) >= 3
    cached = json.loads((tmp_path / "194922.json").read_text(encoding="utf-8"))
    assert cached.get("valueModel", {}).get("layers")
    # allow_ai=False：已登录用户不读取访客共享 AI 缓存，且不覆盖共享文件
    guest_ai = {"talkId": "194922", "engine": "ai", "cacheScope": "guest", "core": ins["core"], "valueModel": ins["valueModel"]}
    (tmp_path / "194922.json").write_text(json.dumps(guest_ai, ensure_ascii=False), encoding="utf-8")
    local_only = INS.get_or_build_local_insight("194922", save=False, allow_ai=False)
    assert local_only["engine"] == "local"
    assert json.loads((tmp_path / "194922.json").read_text(encoding="utf-8"))["engine"] == "ai"
    assert INS.get_or_build_local_insight("194922", save=False, allow_ai=True)["engine"] == "ai"
    INS.delete_cached_insight("194922")
    assert not (tmp_path / "194922.json").exists()


def test_english_lab_pipeline_and_guest_cache(monkeypatch, tmp_path):
    from pipeline import english as EN
    from pipeline import insight as INS
    talk = INS.load_talk("194922")
    meta = INS.talk_meta(talk)
    insight = INS.build_local_insight(talk, meta)
    pack_json = json.dumps({
        "overview": "AI 英语精读总览",
        "level": "B2",
        "learningGoals": ["掌握核心词", "能复述逻辑"],
        "vocab": [
            {"word": "future", "ipa": "/ˈfjuːtʃə/", "pos": "noun", "meaningZh": "未来",
             "inContext": "语境义", "collocations": ["the future of"], "wordFamily": "futures", "example": "The future depends on us."},
            "not-a-word",
        ],
        "chunks": [{"phrase": "the future of art", "meaningZh": "艺术的未来", "usage": "主题短语", "example": "The future of art is open."}, "plain chunk"],
        "patterns": [{"pattern": "It is not about …, it is about …", "meaningZh": "关键不在…而在…", "function": "对比", "example": "It is not about tools, it is about people."}],
        "logicBridge": [{"stage": "自我链路", "englishMove": "Name a personal tension", "explanation": "先讲自己的冲突", "usefulPhrases": ["I used to think…"]}],
        "speakingTips": ["停顿后再给观点"],
        "writingFrames": [{"name": "重定义", "frame": "It is not about …, it is about …", "usage": "开头"}],
        "quiz": [{"question": "The ______ depends on us.", "options": ["future", "futures", "futural", "futurely"], "answer": 5, "explanation": "需要名词"}],
        "studyPlan": ["精读第一段", "掌握 8 个词"],
    }, ensure_ascii=False)
    monkeypatch.setattr(EN.INS, "call_chat", lambda *a, **k: pack_json)
    pack = EN.generate_ai_english_pack(talk, meta, insight, {"apiKey": "k", "model": "mock-en", "baseUrl": "http://x/v1"})
    assert pack["engine"] == "ai" and pack["model"] == "mock-en" and pack["overview"]
    assert len(pack["vocab"]) == 1 and pack["vocab"][0]["word"] == "future"
    assert len(pack["chunks"]) == 2 and pack["chunks"][1]["phrase"] == "plain chunk"
    assert len(pack["logicBridge"]) == 1 and pack["quiz"][0]["answer"] == 3  # 下标钳制到合法范围
    assert pack["writingFrames"][0]["frame"].startswith("It is not about")

    create_json = json.dumps({
        "title": "The Future of Learning",
        "subtitle": "A short talk",
        "markdown": "# The Future of Learning\n\n## Opening\n\nImagine a classroom without walls.",
        "sections": [{"heading": "Opening", "body": "Imagine a classroom without walls."}],
        "keyPhrases": ["without walls"],
        "vocabUsed": [{"word": "future", "meaningZh": "未来"}],
        "wordCount": 0,
        "followUp": "写成 60 秒版本",
    }, ensure_ascii=False)
    monkeypatch.setattr(EN.INS, "call_chat", lambda *a, **k: create_json)
    doc = EN.generate_english_creation({"mode": "speech", "topic": "The Future of Learning", "referenceId": "194922"}, {"apiKey": "k", "model": "mock-en"}, talk, meta, insight)
    assert doc["engine"] == "ai" and doc["title"] == "The Future of Learning" and doc["wordCount"] > 0
    assert doc["markdown"].startswith("# The Future") and doc["keyPhrases"] == ["without walls"]
    # 无 AI 内容应报错
    with pytest.raises(ValueError):
        EN.normalize_english_creation({}, {"mode": "essay"})
    # 访客缓存读写
    EN.save_guest_pack(tmp_path, "194922", {"engine": "ai", "cacheScope": "guest", "vocab": []})
    got = EN.load_guest_pack(tmp_path, "194922")
    assert got and got["cacheScope"] == "guest"
    assert EN.load_guest_pack(tmp_path, "missing") is None


def test_site_data_and_caches_integrity():
    home = json.loads((ROOT / "data" / "site" / "home.json").read_text(encoding="utf-8"))
    assert len(home["hero"]) >= 5 and len(home["collections"]) >= 5
    assert home["stats"]["talks"] == 7772
    assert all(c.get("titleZh") for c in home["hero"])
    trends = json.loads((ROOT / "data" / "site" / "trends.json").read_text(encoding="utf-8"))
    assert len(trends["rising"]) >= 8 and len(trends["yearly"]) >= 15
    assert all(i["title"] and i["text"] for i in trends["insights"])
    i18n = json.loads((ROOT / "data" / "catalog" / "_i18n.json").read_text(encoding="utf-8"))
    assert len(i18n) > 6000
    assert sum(1 for v in i18n.values() if v.get("titleZh")) > 6000
    thumbs = json.loads((ROOT / "data" / "catalog" / "_thumbs.json").read_text(encoding="utf-8"))
    assert len(thumbs) == 7772 and all(v.get("thumb") for v in thumbs.values())


def test_auth_system_full_cycle(monkeypatch, tmp_path):
    from pipeline import auth as AUTH

    monkeypatch.setattr(AUTH, "DB_PATH", tmp_path / "users.db")
    u = AUTH.create_user("Test@Example.com", "password123", "测试用户")
    assert u["email"] == "test@example.com" and u["name"] == "测试用户"
    assert AUTH.verify_login("test@example.com", "wrong-pass") is None
    assert AUTH.verify_login("test@example.com", "password123")["id"] == u["id"]

    tok = AUTH.create_session(u["id"])
    assert AUTH.user_by_token(tok)["email"] == "test@example.com"
    assert AUTH.user_by_token("bad-token") is None

    upd = AUTH.update_profile(u["id"], {
        "name": "新名字", "goal": "每日精读", "level": "advanced",
        "interests": ["ai", "psychology"], "dailyTarget": 60,
        "avatarEmoji": "🚀", "avatarColor": "#5ac8fa",
    })
    assert upd["name"] == "新名字" and upd["level"] == "advanced"
    assert upd["dailyTarget"] == 60 and upd["avatarEmoji"] == "🚀"

    AUTH.set_user_data(u["id"], "favTalks", [{"id": "194922"}])
    AUTH.set_user_data(u["id"], "drafts", [{"id": "d1", "title": "测试"}])
    data = AUTH.get_user_data(u["id"])
    assert data["favTalks"][0]["id"] == "194922" and data["drafts"][0]["id"] == "d1"
    # 按用户隔离的 AI 解析缓存
    u2 = AUTH.create_user("Other@Example.com", "password456", "另一用户")
    assert AUTH.get_user_insight(u["id"], "66") is None
    AUTH.save_user_insight(u["id"], "66", {"engine": "ai", "cacheScope": "user", "core": {"oneLiner": "A1"}})
    AUTH.save_user_insight(u["id"], "66", {"engine": "ai", "cacheScope": "user", "core": {"oneLiner": "A2"}})
    assert AUTH.get_user_insight(u["id"], "66")["core"]["oneLiner"] == "A2"
    assert AUTH.get_user_insight(u2["id"], "66") is None
    AUTH.save_user_insight(u2["id"], "66", {"engine": "ai", "core": {"oneLiner": "B1"}})
    assert AUTH.get_user_insight(u["id"], "66")["core"]["oneLiner"] == "A2"
    assert AUTH.get_user_insight(u2["id"], "66")["core"]["oneLiner"] == "B1"
    AUTH.delete_user_insight(u2["id"], "66")
    assert AUTH.get_user_insight(u2["id"], "66") is None
    assert AUTH.get_user_insight(u["id"], "66")["core"]["oneLiner"] == "A2"

    with pytest.raises(ValueError):
        AUTH.change_password(u["id"], "wrong", "newpass456")
    AUTH.change_password(u["id"], "password123", "newpass456")
    assert AUTH.verify_login("test@example.com", "password123") is None
    assert AUTH.verify_login("test@example.com", "newpass456")

    AUTH.destroy_session(tok)
    assert AUTH.user_by_token(tok) is None

    with pytest.raises(ValueError):
        AUTH.create_user("bad-email", "12345678")
    with pytest.raises(ValueError):
        AUTH.create_user("x@y.com", "short")
    with pytest.raises(ValueError):
        AUTH.create_user("test@example.com", "password123")


def test_mt_translate_texts_and_fill_sentences(monkeypatch):
    from pipeline import mt
    from pipeline.segment import Sentence

    assert mt._as_text(["你好世界", "zh"]) == "你好世界"
    assert mt._as_text("hello") == "hello"

    calls = []

    def fake_batch(batch):
        calls.append(list(batch))
        return [f"译:{t}" for t in batch]

    monkeypatch.setattr(mt, "_translate_one_batch", fake_batch)
    out = mt.translate_texts(["Hello", "", "World"], workers=1)
    assert out == ["译:Hello", "", "译:World"]

    sents = [Sentence(0, 0, 1000, "Hello"), Sentence(1, 1000, 2000, "World", zh="旧译"),
             Sentence(2, 2000, 3000, "Again")]
    n, fails = mt.fill_sentence_objects(sents)
    assert n == 2 and fails == []
    assert sents[0].zh == "译:Hello" and sents[0].zh_source == "mt"
    assert sents[1].zh == "旧译" and sents[1].zh_source == ""
    assert sents[2].zh == "译:Again" and sents[2].zh_source == "mt"


def test_translated_data_full_coverage():
    idx = json.loads((ROOT / "data" / "index.json").read_text(encoding="utf-8"))["talks"]
    with_subs = [t for t in idx if t.get("sentenceCount", 0) > 0]
    assert len(with_subs) == 6707
    assert all(t.get("hasChinese") for t in with_subs), "仍有有字幕但无中文的 talk"
    assert sum(1 for t in with_subs if t.get("coverage", 0) >= 0.999) >= 6680
    i18n = json.loads((ROOT / "data" / "catalog" / "_i18n.json").read_text(encoding="utf-8"))
    mt = json.loads((ROOT / "data" / "catalog" / "_title_mt.json").read_text(encoding="utf-8"))
    missing_titles = [t["slug"] for t in idx
                      if not (i18n.get(t["slug"], {}).get("titleZh") or mt.get(t["slug"], {}).get("titleZh"))]
    assert missing_titles == [], f"缺中文标题 {len(missing_titles)}"
    # MT 补齐的样例场次
    d = json.loads((ROOT / "data" / "talks" / "ed4637.json").read_text(encoding="utf-8"))
    assert d["zhMeta"].get("mt") and d["zhMeta"].get("tag") == "mt"
    assert any(s.get("zhSource") == "mt" and s.get("zh") for s in d["sentences"])
