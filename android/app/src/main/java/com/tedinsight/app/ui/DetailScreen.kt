package com.tedinsight.app.ui

import android.annotation.SuppressLint
import android.webkit.WebView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.ChainItem
import com.tedinsight.app.data.Layer
import com.tedinsight.app.data.LocalState
import com.tedinsight.app.data.Sentence
import com.tedinsight.app.data.TalkDetail
import com.tedinsight.app.data.TalkUi
import com.tedinsight.app.data.titleFor
import com.tedinsight.app.data.altTitleFor
import com.tedinsight.app.data.formatClock
import com.tedinsight.app.data.formatDuration
import com.tedinsight.app.data.topicZh
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val TABS = listOf(
    "chain" to "思维链路",
    "analysis" to "深度分析",
    "cognitive" to "认知架构",
    "model" to "演讲模型",
    "transcript" to "逐句精读",
    "related" to "关联延伸",
)

@Composable
fun DetailScreen(
    vm: TedViewModel,
    data: AppData,
    local: LocalState,
    talkId: String,
    isTv: Boolean,
    isTablet: Boolean,
    onOpenTalk: (String) -> Unit,
    onOpenTopic: (String) -> Unit,
    onBack: () -> Unit,
    fullscreen: Boolean = false,
    onFullscreenChange: (Boolean) -> Unit = {},
) {
    val meta: TalkUi? = data.byId[talkId] ?: data.bySlug[talkId]
    val lang = local.settings.titleLang
    var detail by remember(talkId) { mutableStateOf<TalkDetail?>(null) }
    var error by remember(talkId) { mutableStateOf<String?>(null) }
    var retryKey by remember(talkId) { mutableStateOf(0) }

    LaunchedEffect(talkId, retryKey) {
        error = null
        runCatching { vm.loadDetail(talkId) }
            .onSuccess { detail = it }
            .onFailure { error = it.message ?: "加载失败" }
    }

    if (detail == null) {
        Box(Modifier.fillMaxSize().background(TedColors.Bg), contentAlignment = Alignment.Center) {
            if (error != null) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("加载演讲失败", color = TedColors.Text, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    Text(error ?: "", color = TedColors.Muted, fontSize = 12.5.sp)
                    Spacer(Modifier.height(14.dp))
                    PrimaryButton("重试", onClick = {
                        detail = null
                        error = null
                        retryKey += 1
                    })
                }
            } else {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = TedColors.Accent, strokeWidth = 3.dp, modifier = Modifier.size(28.dp))
                    Spacer(Modifier.height(10.dp))
                    Text("正在加载演讲与认知解析…", color = TedColors.Muted, fontSize = 12.sp)
                }
            }
        }
        if (error != null) return
        return
    }

    val d = detail!!
    val viewTalk = meta ?: TalkUi(
        id = d.id, slug = d.slug, title = d.title, titleZh = d.titleZh, speaker = d.speaker,
        durationMs = d.durationMs, topics = d.topics, description = d.description,
        descriptionZh = d.descriptionZh, sentenceCount = d.sentences.size, coverage = 0.0,
        hasChinese = d.sentences.any { it.zh.isNotBlank() }, streamUrl = d.streamUrl,
        youtubeId = d.youtubeId, publishedAt = "", thumbUrl = "", topicLabels = emptyList(),
    )
    val isYoutube = d.youtubeId.isNotBlank()

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val clipboard = LocalClipboardManager.current
    val hPad = when {
        isTv -> 40.dp
        isTablet -> 24.dp
        else -> 16.dp
    }

    // ---------- Player state ----------
    var player by remember(d.id) { mutableStateOf<ExoPlayer?>(null) }
    var isPlaying by remember(d.id) { mutableStateOf(false) }
    var currentMs by remember(d.id) { mutableLongStateOf(0L) }
    var durationMs by remember(d.id) { mutableLongStateOf(d.durationMs.takeIf { it > 0 } ?: (viewTalk.durationMs)) }
    var ready by remember(d.id) { mutableStateOf(false) }
    var speed by remember(d.id) { mutableFloatStateOf(local.settings.speed.takeIf { it > 0f } ?: 1f) }
    var subMode by remember(d.id) { mutableStateOf(local.settings.subtitleMode) }
    val savedSeconds = remember(d.id) { local.history.firstOrNull { it.id == d.id }?.seconds ?: 0L }
    var resumed by remember(d.id) { mutableStateOf(false) }

    if (!isYoutube && d.streamUrl.isNotBlank()) {
        val exo = remember(d.id) { ExoPlayer.Builder(context).build() }
        DisposableEffect(d.id) {
            val listener = object : Player.Listener {
                override fun onIsPlayingChanged(playing: Boolean) {
                    isPlaying = playing
                }

                override fun onPlaybackStateChanged(state: Int) {
                    if (state == Player.STATE_READY) {
                        ready = true
                        if (exo.duration > 0) durationMs = exo.duration
                        if (!resumed && savedSeconds > 5 && savedSeconds * 1000 < durationMs - 10_000) {
                            exo.seekTo(savedSeconds * 1000)
                        }
                        resumed = true
                    }
                    if (state == Player.STATE_ENDED) {
                        isPlaying = false
                        vm.touchHistory(viewTalk, durationMs / 1000)
                    }
                }
            }
            exo.addListener(listener)
            exo.setMediaItem(MediaItem.fromUri(d.streamUrl))
            exo.setPlaybackSpeed(speed)
            exo.prepare()
            player = exo
            onDispose {
                val sec = (exo.currentPosition / 1000).coerceAtLeast(0)
                if (sec > 1) vm.touchHistory(viewTalk, sec)
                exo.removeListener(listener)
                exo.release()
                player = null
            }
        }
        LaunchedEffect(exo, isPlaying) {
            while (isPlaying) {
                currentMs = exo.currentPosition.coerceAtLeast(0)
                if (exo.currentPosition > 3000) {
                    val sec = exo.currentPosition / 1000
                    if (sec % 5L == 0L) vm.touchHistory(viewTalk, sec)
                }
                delay(250)
            }
            currentMs = exo.currentPosition.coerceAtLeast(0)
        }
        LaunchedEffect(speed) { exo.setPlaybackSpeed(speed) }
    }

    // 进入详情时记录（YouTube 无进度，仅保留历史）
    LaunchedEffect(d.id) {
        if (isYoutube) vm.touchHistory(viewTalk, local.history.firstOrNull { it.id == d.id }?.seconds ?: 0)
    }

    val seekTo: (Long) -> Unit = { ms ->
        val target = ms.coerceIn(0L, (durationMs - 1000).coerceAtLeast(0))
        player?.let { p ->
            p.seekTo(target)
            currentMs = target
        }
    }
    val togglePlay: () -> Unit = {
        player?.let { p ->
            if (p.isPlaying) p.pause() else p.play()
        }
    }

    val activeSentenceIdx = remember(currentMs, d.sentences) { findSentenceIndex(d.sentences, currentMs) }
    val initialFocus = remember(d.id) { FocusRequester() }
    LaunchedEffect(d.id, isYoutube, isTv) {
        if (isTv && !isYoutube) {
            delay(550)
            runCatching { initialFocus.requestFocus() }
        }
    }
    var selectedTab by remember(d.id) { mutableStateOf("chain") }
    val isFav = local.favorites.any { it.id == d.id }
    val related = remember(d.id, meta) {
        if (meta != null) vm.repo.related(meta, data.talks, 12) else emptyList()
    }
    val currentSentence = d.sentences.getOrNull(activeSentenceIdx)

    if (fullscreen && !isYoutube && player != null) {
        FullscreenPlayer(
            title = if (lang == "en") d.title.ifBlank { d.titleZh } else d.titleZh.ifBlank { d.title },
            player = player!!,
            isPlaying = isPlaying,
            ready = ready,
            currentMs = currentMs,
            durationMs = durationMs,
            speed = speed,
            subMode = subMode,
            sentence = currentSentence,
            onTogglePlay = togglePlay,
            onSeek = seekTo,
            onSpeed = { v -> speed = v; vm.setSpeed(v) },
            onSubMode = { m -> subMode = m; vm.setSubtitleMode(m) },
            onExit = { onFullscreenChange(false) },
        )
        return
    }

    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize().background(TedColors.Bg),
        contentPadding = PaddingValues(bottom = if (isTablet) 84.dp else 40.dp),
    ) {
        // 0. 头部
        item(key = "header") {
            Column(Modifier.padding(horizontal = hPad, vertical = 4.dp)) {
                // topics
                if (d.topics.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(d.topics.take(8)) { tp ->
                            Chip(topicZh(tp, data.taxonomy), selected = false, onClick = { onOpenTopic(tp) }, tv = isTv)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Text(
                    if (lang == "en") d.title.ifBlank { d.titleZh } else d.titleZh.ifBlank { d.title },
                    color = TedColors.Text,
                    fontSize = if (isTv) 32.sp else if (isTablet) 28.sp else 22.sp,
                    fontWeight = FontWeight.ExtraBold,
                    lineHeight = if (isTv) 38.sp else 28.sp,
                    letterSpacing = (-0.4).sp,
                )
                val alt = if (lang == "en") d.titleZh else d.title
                if (alt.isNotBlank() && alt != (if (lang == "en") d.title else d.titleZh)) {
                    Spacer(Modifier.height(4.dp))
                    Text(alt, color = TedColors.Muted, fontSize = if (isTv) 15.sp else 13.sp)
                }
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        listOf(
                            d.speaker,
                            formatDuration(d.durationMs),
                            if (viewTalk.hasChinese) "中英双语 ${Math.round(viewTalk.coverage * 100)}%" else "英文原声",
                        ).filter { it.isNotBlank() }.joinToString("  ·  "),
                        color = TedColors.Muted, fontSize = if (isTv) 13.sp else 11.5.sp,
                        modifier = Modifier.weight(1f),
                    )
                    PrimaryButton(
                        text = if (isFav) "★ 已收藏" else "☆ 收藏",
                        onClick = { vm.toggleFavTalk(d.id) },
                        tv = isTv, filled = isFav,
                    )
                    PrimaryButton(
                        text = if (isTv) "经典精读模式" else "经典精读",
                        onClick = {
                            selectedTab = "transcript"
                            scope.launch { listState.animateScrollToItem(3) }
                        },
                        tv = isTv, filled = false,
                    )
                }
            }
        }

        // 1. 播放器 + 侧栏
        item(key = "player") {
            if (isTablet || isTv) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    PlayerArea(
                        modifier = Modifier.weight(1.55f),
                        detail = d,
                        isYoutube = isYoutube,
                        isTv = isTv,
                        isTablet = isTablet,
                        player = player,
                        isPlaying = isPlaying,
                        ready = ready,
                        currentMs = currentMs,
                        durationMs = durationMs,
                        speed = speed,
                        subMode = subMode,
                        sentences = d.sentences,
                        activeIdx = activeSentenceIdx,
                        onTogglePlay = togglePlay,
                        onSeek = seekTo,
                        onSpeed = { v -> speed = v; vm.setSpeed(v) },
                        onSubMode = { m -> subMode = m; vm.setSubtitleMode(m) },
                        onFullscreen = { onFullscreenChange(true) },
                        playButtonModifier = if (isTv) Modifier.focusRequester(initialFocus) else Modifier,
                    )
                    SideFactsCard(detail = d, viewTalk = viewTalk, modifier = Modifier.weight(0.65f), isTv = isTv)
                }
            } else {
                PlayerArea(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 8.dp),
                    detail = d, isYoutube = isYoutube, isTv = isTv, isTablet = isTablet, player = player,
                    isPlaying = isPlaying, ready = ready, currentMs = currentMs, durationMs = durationMs,
                    speed = speed, subMode = subMode, sentences = d.sentences, activeIdx = activeSentenceIdx,
                    onTogglePlay = togglePlay, onSeek = seekTo,
                    onSpeed = { v -> speed = v; vm.setSpeed(v) },
                    onSubMode = { m -> subMode = m; vm.setSubtitleMode(m) },
                    onFullscreen = { onFullscreenChange(true) },
                    playButtonModifier = if (isTv) Modifier.focusRequester(initialFocus) else Modifier,
                )
            }
        }

        // 2. 核心观点
        item(key = "core") {
            CoreSection(
                detail = d, viewTalk = viewTalk, lang = lang, isTv = isTv, isTablet = isTablet,
                modifier = Modifier.padding(horizontal = hPad, vertical = 8.dp),
                onOpenTopic = onOpenTopic,
            )
        }

        // 3. Tabs
        item(key = "tabs") {
            LazyRow(
                contentPadding = PaddingValues(horizontal = hPad, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(TABS) { (key, label) ->
                    Chip(label, selected = selectedTab == key, onClick = { selectedTab = key }, tv = isTv)
                }
            }
        }

        // 4. Tab 内容
        when (selectedTab) {
            "chain" -> {
                val chain = d.insight.thoughtChain
                if (chain.isEmpty()) {
                    item { EmptyHint("暂无思维链路数据", hPad) }
                } else {
                    itemsIndexed(chain, key = { i, _ -> "chain_$i" }) { i, c ->
                        ChainCard(i, c, isTv, hPad) { c.startMs?.let { seekTo(it) } }
                    }
                }
            }
            "analysis" -> {
                item {
                    AnalysisTab(
                        detail = d, isTv = isTv, isTablet = isTablet,
                        modifier = Modifier.padding(horizontal = hPad, vertical = 4.dp),
                        onSeek = { ms -> seekTo(ms) },
                        onAddVocab = { w -> vm.addVocab(w.word, w.meaning.ifBlank { w.contextZh }, "${w.context} ${w.contextZh}".trim(), d.id) },
                        onCopyTemplate = { txt -> clipboard.setText(AnnotatedString(txt)) },
                    )
                }
            }
            "cognitive" -> {
                val layers = d.insight.cognitive.layers
                if (layers.isEmpty()) {
                    item { EmptyHint("暂无认知架构数据", hPad) }
                } else {
                    itemsIndexed(layers, key = { i, _ -> "layer_$i" }) { i, layer ->
                        LayerCard(i, layer, isTv, hPad)
                    }
                }
            }
            "model" -> {
                item {
                    ModelTab(
                        detail = d, isTv = isTv, isTablet = isTablet,
                        modifier = Modifier.padding(horizontal = hPad, vertical = 4.dp),
                        onCopyTemplate = { txt -> clipboard.setText(AnnotatedString(txt)) },
                    )
                }
            }
            "transcript" -> {
                if (d.sentences.isEmpty()) {
                    item { EmptyHint("这场没有 TED 逐句字幕，可观看视频或查看其他解析内容", hPad) }
                } else {
                    item {
                        Row(
                            Modifier.padding(horizontal = hPad, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("${d.sentences.size} 句", color = TedColors.Muted, fontSize = 11.5.sp)
                            Spacer(Modifier.weight(1f))
                            Text("点击句子跳转 · 点击右侧收藏", color = TedColors.Dim, fontSize = 11.sp)
                        }
                    }
                    itemsIndexed(d.sentences, key = { i, s -> "sent_${i}_${s.startMs}" }) { i, s ->
                        TranscriptRow(
                            index = i, sentence = s, active = i == activeSentenceIdx,
                            isFav = local.favSentences.any { it.talkId == d.id && it.startMs == s.startMs },
                            isTv = isTv, hPad = hPad,
                            onClick = { seekTo(s.startMs) },
                            onFav = { vm.toggleFavSentence(d.id, s, if (lang == "en") d.title else d.titleZh.ifBlank { d.title }) },
                        )
                    }
                }
            }
            "related" -> {
                if (related.isEmpty()) {
                    item { EmptyHint("暂无关联推荐", hPad) }
                } else {
                    item {
                        RelatedGrid(related, lang, isTv, isTablet, hPad, onOpenTalk)
                    }
                }
            }
        }
    }
}

/* ============================ 播放器 ============================ */

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun PlayerArea(
    modifier: Modifier,
    detail: TalkDetail,
    isYoutube: Boolean,
    isTv: Boolean,
    isTablet: Boolean,
    player: ExoPlayer?,
    isPlaying: Boolean,
    ready: Boolean,
    currentMs: Long,
    durationMs: Long,
    speed: Float,
    subMode: String,
    sentences: List<Sentence>,
    activeIdx: Int,
    onTogglePlay: () -> Unit,
    onSeek: (Long) -> Unit,
    onSpeed: (Float) -> Unit,
    onSubMode: (String) -> Unit,
    onFullscreen: () -> Unit,
    playButtonModifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(if (isTv) 24.dp else 18.dp)
    Column(modifier) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(shape)
                .background(Color.Black)
                .border(1.dp, TedColors.Line, shape)
        ) {
            if (isYoutube) {
                val vid = detail.youtubeId
                AndroidView(
                    factory = { ctx ->
                        WebView(ctx).apply {
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.mediaPlaybackRequiresUserGesture = false
                            setBackgroundColor(android.graphics.Color.BLACK)
                            val html = """
                                <html><head><meta name="viewport" content="width=device-width,initial-scale=1">
                                <style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}
                                iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style></head>
                                <body><iframe src="https://www.youtube.com/embed/$vid?rel=0&modestbranding=1"
                                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></body></html>
                            """.trimIndent()
                            loadDataWithBaseURL("https://www.youtube.com", html, "text/html", "utf-8", null)
                        }
                    },
                    modifier = Modifier.fillMaxSize(),
                )
                Box(
                    Modifier.align(Alignment.BottomStart).padding(10.dp).clip(RoundedCornerShape(99.dp))
                        .background(Color(0xCC0A0A0C)).padding(horizontal = 10.dp, vertical = 5.dp)
                ) {
                    Text("YouTube 外链 · 使用画面内控件播放", color = TedColors.Muted, fontSize = 10.5.sp)
                }
            } else if (player != null) {
                AndroidView(
                    factory = { ctx ->
                        PlayerView(ctx).apply {
                            useController = false
                            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                            setShutterBackgroundColor(android.graphics.Color.BLACK)
                            keepScreenOn = true
                            this.player = player
                        }
                    },
                    update = { view -> view.player = player },
                    modifier = Modifier.fillMaxSize(),
                )
                // 全屏按钮
                val fsShape = RoundedCornerShape(99.dp)
                Row(
                    Modifier
                        .align(Alignment.TopEnd)
                        .padding(8.dp)
                        .clip(fsShape)
                        .focusRing(fsShape, isTv)
                        .background(Color(0xB3000000))
                        .border(1.dp, Color.White.copy(alpha = 0.25f), fsShape)
                        .clickable { onFullscreen() }
                        .padding(horizontal = if (isTv) 12.dp else 10.dp, vertical = if (isTv) 7.dp else 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("⛶ 全屏", color = Color.White, fontSize = if (isTv) 13.sp else 11.sp, fontWeight = FontWeight.SemiBold)
                }
                // TV 大屏保留画面内半透明字幕（避免独立字幕条落在首屏之外）
                if (isTv && sentences.isNotEmpty() && subMode != "off" && activeIdx in sentences.indices) {
                    val s = sentences[activeIdx]
                    val zhText = s.zh.ifBlank { s.en }
                    Box(
                        Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.82f))))
                            .padding(horizontal = 24.dp, vertical = 18.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            if (subMode == "both" || subMode == "zh") {
                                if (zhText.isNotBlank()) {
                                    Text(
                                        zhText,
                                        color = Color.White,
                                        fontSize = 24.sp,
                                        lineHeight = 31.sp,
                                        fontWeight = FontWeight.Bold,
                                        textAlign = TextAlign.Center,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (subMode == "both" || subMode == "en") {
                                val enText = if (subMode == "en") s.en.ifBlank { s.zh } else s.en
                                if (enText.isNotBlank()) {
                                    Spacer(Modifier.height(4.dp))
                                    Text(
                                        enText,
                                        color = Color.White.copy(alpha = 0.86f),
                                        fontSize = 16.sp,
                                        lineHeight = 21.sp,
                                        textAlign = TextAlign.Center,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                }
                // 加载中 / 中央播放按钮
                if (!ready) {
                    CircularProgressIndicator(color = Color.White, strokeWidth = 3.dp, modifier = Modifier.align(Alignment.Center).size(34.dp))
                } else if (!isPlaying) {
                    Box(
                        Modifier
                            .align(Alignment.Center)
                            .size(if (isTv) 76.dp else 58.dp)
                            .clip(CircleShape)
                            .focusRing(CircleShape, isTv)
                            .background(Color.White.copy(alpha = 0.92f))
                            .clickable(onClick = onTogglePlay),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("▶", color = Color.Black, fontSize = if (isTv) 30.sp else 22.sp, fontWeight = FontWeight.Black)
                    }
                }
            } else {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = Color.White, strokeWidth = 3.dp, modifier = Modifier.size(30.dp))
                }
            }
        }

        // 字幕专属区域：放在画面下方，不遮挡视频（TV 使用画面内半透明字幕）
        if (!isYoutube && !isTv && sentences.isNotEmpty() && subMode != "off" && activeIdx in sentences.indices) {
            Spacer(Modifier.height(8.dp))
            SubtitleStrip(
                sentence = sentences[activeIdx],
                subMode = subMode,
                fullscreen = false,
                isTv = false,
                isTablet = isTablet,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        // 控制条
        if (!isYoutube) {
            Spacer(Modifier.height(8.dp))
            Slider(
                value = currentMs.toFloat().coerceIn(0f, durationMs.coerceAtLeast(1).toFloat()),
                onValueChange = { v -> onSeek(v.toLong()) },
                valueRange = 0f..durationMs.coerceAtLeast(1).toFloat(),
                colors = SliderDefaults.colors(
                    thumbColor = Color.White,
                    activeTrackColor = Color.White,
                    inactiveTrackColor = Color.White.copy(alpha = 0.22f),
                ),
                modifier = Modifier.fillMaxWidth().height(26.dp),
            )
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                PrimaryButton(
                    text = if (isPlaying) "❚❚ 暂停" else "▶ 播放",
                    onClick = onTogglePlay, tv = isTv, filled = true,
                    modifier = playButtonModifier,
                )
                Text(
                    "${formatClock(currentMs)} / ${formatClock(durationMs)}",
                    color = TedColors.Muted, fontSize = if (isTv) 13.sp else 11.5.sp,
                )
                Spacer(Modifier.weight(1f))
                // 倍速
                if (!isTv) {
                    listOf(0.8f, 1f, 1.25f, 1.5f).forEach { v ->
                        val on = kotlin.math.abs(speed - v) < 0.01f
                        Text(
                            if (v == 1f) "1×" else "${v}×",
                            color = if (on) Color.Black else TedColors.Muted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(99.dp))
                                .background(if (on) Color.White else Color.White.copy(alpha = 0.06f))
                                .focusRing(RoundedCornerShape(99.dp))
                                .clickable { onSpeed(v) }
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                } else {
                    PrimaryButton("倍速 ${speed}×", onClick = {
                        val list = listOf(0.8f, 1f, 1.25f, 1.5f)
                        val next = list[(list.indexOfFirst { kotlin.math.abs(it - speed) < 0.01f } + 1).coerceAtLeast(0) % list.size]
                        onSpeed(next)
                    }, tv = true, filled = false)
                }
            }
            if (!isTv) {
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("字幕", color = TedColors.Dim, fontSize = 11.sp)
                    listOf("both" to "双语", "zh" to "仅中", "en" to "仅英", "off" to "关").forEach { (m, label) ->
                        Chip(label, selected = subMode == m, onClick = { onSubMode(m) }, tv = false)
                    }
                }
            } else {
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("both" to "字幕：双语", "zh" to "仅中", "en" to "仅英", "off" to "字幕关").forEach { (m, label) ->
                        Chip(label, selected = subMode == m, onClick = { onSubMode(m) }, tv = true)
                    }
                }
            }
        }
    }
}

/* ============================ 字幕区 & 全屏播放 ============================ */

@Composable
private fun SubtitleStrip(
    sentence: Sentence,
    subMode: String,
    fullscreen: Boolean,
    isTv: Boolean,
    isTablet: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val zh = sentence.zh.trim()
    val en = sentence.en.trim()
    val primary: String
    val secondary: String?
    when (subMode) {
        "en" -> { primary = en.ifBlank { zh }; secondary = null }
        "zh" -> { primary = zh.ifBlank { en }; secondary = null }
        else -> {
            primary = zh.ifBlank { en }
            secondary = en.takeIf { it.isNotBlank() && it != primary }
        }
    }
    if (primary.isBlank()) return

    val useEnPrimary = subMode == "en"
    val padTablet = isTablet && !fullscreen && !isTv
    val zhSize = if (isTv) 22.sp else if (padTablet) 16.sp else 15.sp
    val zhLine = if (isTv) 28.sp else if (padTablet) 22.sp else 20.sp
    val enSize = if (isTv) 14.sp else if (padTablet) 12.5.sp else 11.5.sp
    val enLine = if (isTv) 18.sp else if (padTablet) 16.sp else 14.5.sp
    val stripHeight = if (isTv) 112.dp else if (fullscreen) 72.dp else if (padTablet) 90.dp else 108.dp
    val primaryMaxLines = if (useEnPrimary || isTv || fullscreen || padTablet) 2 else 3
    val enMaxLines = if (fullscreen) 1 else 2
    val shape = if (fullscreen) RoundedCornerShape(0.dp) else RoundedCornerShape(14.dp)

    Column(
        modifier
            .height(stripHeight)
            .clip(shape)
            .background(if (fullscreen) Color(0xFF08080A) else Color(0xFF0E0F13))
            .then(if (fullscreen) Modifier else Modifier.border(1.dp, TedColors.Line, shape))
            .padding(horizontal = if (isTv) 28.dp else 16.dp, vertical = if (fullscreen || padTablet) 5.dp else 8.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            primary,
            color = Color.White,
            fontSize = if (useEnPrimary) enSize else zhSize,
            lineHeight = if (useEnPrimary) enLine else zhLine,
            fontWeight = if (useEnPrimary) FontWeight.Medium else FontWeight.Bold,
            textAlign = TextAlign.Center,
            maxLines = primaryMaxLines,
            overflow = TextOverflow.Ellipsis,
        )
        if (secondary != null) {
            Spacer(Modifier.height(if (fullscreen) 1.dp else 3.dp))
            Text(
                secondary,
                color = Color.White.copy(alpha = 0.72f),
                fontSize = enSize,
                lineHeight = enLine,
                textAlign = TextAlign.Center,
                maxLines = enMaxLines,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun FullscreenPlayer(
    title: String,
    player: ExoPlayer,
    isPlaying: Boolean,
    ready: Boolean,
    currentMs: Long,
    durationMs: Long,
    speed: Float,
    subMode: String,
    sentence: Sentence?,
    onTogglePlay: () -> Unit,
    onSeek: (Long) -> Unit,
    onSpeed: (Float) -> Unit,
    onSubMode: (String) -> Unit,
    onExit: () -> Unit,
) {
    var controlsVisible by remember { mutableStateOf(true) }
    LaunchedEffect(isPlaying, controlsVisible) {
        if (isPlaying && controlsVisible) {
            delay(3800)
            controlsVisible = false
        }
    }
    LaunchedEffect(isPlaying) {
        if (!isPlaying) controlsVisible = true
    }

    Column(Modifier.fillMaxSize().background(Color.Black)) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        useController = false
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                        setShutterBackgroundColor(android.graphics.Color.BLACK)
                        keepScreenOn = true
                        this.player = player
                    }
                },
                update = { view -> view.player = player },
                modifier = Modifier.fillMaxSize(),
            )
            // 点击画面显隐控制层
            Box(
                Modifier.fillMaxSize().clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                ) { controlsVisible = !controlsVisible }
            )
            if (!ready) {
                CircularProgressIndicator(color = Color.White, strokeWidth = 3.dp, modifier = Modifier.align(Alignment.Center).size(38.dp))
            } else if (!isPlaying) {
                Box(
                    Modifier
                        .align(Alignment.Center)
                        .size(64.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.92f))
                        .clickable { controlsVisible = true; onTogglePlay() },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("▶", color = Color.Black, fontSize = 26.sp, fontWeight = FontWeight.Black)
                }
            }
            if (controlsVisible) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .align(Alignment.TopStart)
                        .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.72f), Color.Transparent)))
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val exitShape = RoundedCornerShape(99.dp)
                    Row(
                        Modifier
                            .clip(exitShape)
                            .background(Color(0x99000000))
                            .border(1.dp, Color.White.copy(alpha = 0.25f), exitShape)
                            .clickable { onExit() }
                            .padding(horizontal = 12.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("⤡ 退出全屏", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Spacer(Modifier.width(12.dp))
                    Text(
                        title,
                        color = Color.White,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            if (controlsVisible) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .align(Alignment.BottomCenter)
                        .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.84f))))
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                ) {
                    Slider(
                        value = currentMs.toFloat().coerceIn(0f, durationMs.coerceAtLeast(1).toFloat()),
                        onValueChange = { v -> onSeek(v.toLong()) },
                        valueRange = 0f..durationMs.coerceAtLeast(1).toFloat(),
                        colors = SliderDefaults.colors(
                            thumbColor = Color.White,
                            activeTrackColor = Color.White,
                            inactiveTrackColor = Color.White.copy(alpha = 0.25f),
                        ),
                        modifier = Modifier.fillMaxWidth().height(24.dp),
                    )
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        PrimaryButton(
                            text = if (isPlaying) "❚❚ 暂停" else "▶ 播放",
                            onClick = { controlsVisible = true; onTogglePlay() },
                            filled = true,
                        )
                        Text(
                            "${formatClock(currentMs)} / ${formatClock(durationMs)}",
                            color = Color.White.copy(alpha = 0.82f), fontSize = 11.5.sp,
                        )
                        Spacer(Modifier.weight(1f))
                        listOf(0.8f, 1f, 1.25f, 1.5f).forEach { v ->
                            val on = kotlin.math.abs(speed - v) < 0.01f
                            Text(
                                if (v == 1f) "1×" else "${v}×",
                                color = if (on) Color.Black else Color.White.copy(alpha = 0.78f),
                                fontSize = 11.sp, fontWeight = FontWeight.SemiBold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(99.dp))
                                    .background(if (on) Color.White else Color.White.copy(alpha = 0.16f))
                                    .clickable { controlsVisible = true; onSpeed(v) }
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("字幕", color = Color.White.copy(alpha = 0.55f), fontSize = 11.sp)
                        listOf("both" to "双语", "zh" to "仅中", "en" to "仅英", "off" to "关").forEach { (m, label) ->
                            val on = subMode == m
                            Text(
                                label,
                                color = if (on) Color.Black else Color.White.copy(alpha = 0.82f),
                                fontSize = 11.sp, fontWeight = FontWeight.SemiBold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(99.dp))
                                    .background(if (on) Color.White else Color.White.copy(alpha = 0.16f))
                                    .clickable { controlsVisible = true; onSubMode(m) }
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
        }
        // 全屏字幕槽：位于画面下方，不被控件或画面遮挡
        if (sentence != null && subMode != "off") {
            SubtitleStrip(
                sentence = sentence,
                subMode = subMode,
                fullscreen = true,
                isTv = false,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun SideFactsCard(detail: TalkDetail, viewTalk: TalkUi, modifier: Modifier = Modifier, isTv: Boolean) {
    val shape = RoundedCornerShape(20.dp)
    Column(
        modifier
            .clip(shape)
            .background(Color.White.copy(alpha = 0.04f))
            .border(1.dp, TedColors.Line, shape)
            .padding(16.dp)
    ) {
        Text("本场数据", color = TedColors.Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.8.sp)
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FactTile("${detail.sentences.size}", "逐句字幕", Modifier.weight(1f), isTv)
            FactTile(if (viewTalk.hasChinese) "${Math.round(viewTalk.coverage * 100)}%" else "—", "中文覆盖", Modifier.weight(1f), isTv)
        }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FactTile("${detail.insight.thoughtChain.size}", "思维链路节点", Modifier.weight(1f), isTv)
            FactTile("${detail.insight.speechModel.rhetoric.size}", "修辞/技巧", Modifier.weight(1f), isTv)
        }
        Spacer(Modifier.height(12.dp))
        Badge(if (detail.insight.engine == "ai") "AI 深度解析" else "本地规则解析", tint = if (detail.insight.engine == "ai") Color(0xFFE6C8FF) else TedColors.Muted)
        Spacer(Modifier.height(8.dp))
        Text(
            "已内嵌核心观点、认知架构、思维链路、演讲模型与深度分析；点击下方标签逐层穿透。",
            color = TedColors.Muted, fontSize = if (isTv) 12.sp else 11.sp, lineHeight = if (isTv) 19.sp else 17.sp,
        )
    }
}

@Composable
private fun FactTile(value: String, label: String, modifier: Modifier = Modifier, isTv: Boolean) {
    Column(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .background(Color.White.copy(alpha = 0.045f))
            .border(1.dp, TedColors.Line, RoundedCornerShape(12.dp))
            .padding(horizontal = 10.dp, vertical = 9.dp)
    ) {
        Text(value, color = TedColors.Text, fontSize = if (isTv) 18.sp else 15.sp, fontWeight = FontWeight.Bold)
        Text(label, color = TedColors.Muted, fontSize = 10.sp, maxLines = 1)
    }
}

/* ============================ 核心观点 ============================ */

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CoreSection(
    detail: TalkDetail,
    viewTalk: TalkUi,
    lang: String,
    isTv: Boolean,
    isTablet: Boolean,
    modifier: Modifier = Modifier,
    onOpenTopic: (String) -> Unit,
) {
    val core = detail.insight.core
    val shape = RoundedCornerShape(22.dp)
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(
                Brush.radialGradient(
                    listOf(TedColors.Accent.copy(alpha = 0.14f), Color.White.copy(alpha = 0.035f))
                )
            )
            .border(1.dp, TedColors.Line, shape)
            .padding(if (isTv) 28.dp else 16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("CORE IDEA · 核心观点阐述", color = TedColors.Accent2, fontSize = if (isTv) 13.sp else 10.5.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            Badge(if (detail.insight.engine == "ai") "AI 深度解析" else "本地规则解析", tint = if (detail.insight.engine == "ai") Color(0xFFE6C8FF) else TedColors.Muted)
        }
        Spacer(Modifier.height(10.dp))
        Text(
            core.oneLiner.ifBlank { viewTalk.titleFor(lang) },
            color = TedColors.Text,
            fontSize = if (isTv) 27.sp else if (isTablet) 23.sp else 19.sp,
            fontWeight = FontWeight.ExtraBold,
            lineHeight = if (isTv) 36.sp else 26.sp,
            letterSpacing = (-0.3).sp,
        )
        if (core.abstract.isNotBlank()) {
            Spacer(Modifier.height(10.dp))
            Text(core.abstract, color = TedColors.Text2, fontSize = if (isTv) 16.sp else 13.5.sp, lineHeight = if (isTv) 26.sp else 22.sp)
        }
        if (core.takeaways.isNotEmpty()) {
            Spacer(Modifier.height(14.dp))
            if (isTablet || isTv) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    core.takeaways.take(3).forEachIndexed { i, tk ->
                        TakeawayCard(i, tk.title, tk.detail, Modifier.weight(1f), isTv)
                    }
                }
            } else {
                core.takeaways.take(3).forEachIndexed { i, tk ->
                    TakeawayCard(i, tk.title, tk.detail, Modifier.fillMaxWidth(), isTv)
                    Spacer(Modifier.height(8.dp))
                }
            }
        }
        if (core.questions.isNotEmpty() || core.whyItMatters.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            if (isTablet || isTv) {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Column(Modifier.weight(1.1f)) {
                        CoreLabel("演讲试图回答的问题")
                        core.questions.forEach { q ->
                            Row(Modifier.padding(vertical = 3.dp)) {
                                Text("?", color = TedColors.Text, fontSize = 10.sp, fontWeight = FontWeight.Bold, modifier = Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.12f)).padding(horizontal = 5.dp, vertical = 2.dp))
                                Spacer(Modifier.width(7.dp))
                                Text(q, color = TedColors.Text2, fontSize = if (isTv) 14.sp else 12.5.sp, lineHeight = if (isTv) 21.sp else 18.sp)
                            }
                        }
                    }
                    Column(Modifier.weight(1f)) {
                        CoreLabel("为什么值得看")
                        Text(core.whyItMatters, color = TedColors.Text2, fontSize = if (isTv) 14.sp else 12.5.sp, lineHeight = if (isTv) 21.sp else 18.sp)
                    }
                }
            } else {
                CoreLabel("演讲试图回答的问题")
                core.questions.forEach { q ->
                    Row(Modifier.padding(vertical = 3.dp)) {
                        Text("?", color = TedColors.Text, fontSize = 10.sp, fontWeight = FontWeight.Bold, modifier = Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.12f)).padding(horizontal = 5.dp, vertical = 2.dp))
                        Spacer(Modifier.width(7.dp))
                        Text(q, color = TedColors.Text2, fontSize = 12.5.sp, lineHeight = 18.sp)
                    }
                }
                if (core.whyItMatters.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    CoreLabel("为什么值得看")
                    Text(core.whyItMatters, color = TedColors.Text2, fontSize = 12.5.sp, lineHeight = 18.sp)
                }
            }
        }
        if (core.keywords.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                core.keywords.forEach { k ->
                    Row(
                        Modifier
                            .clip(RoundedCornerShape(99.dp))
                            .background(Color.White.copy(alpha = 0.07f))
                            .border(1.dp, TedColors.Line, RoundedCornerShape(99.dp))
                            .padding(horizontal = 9.dp, vertical = 4.dp)
                    ) {
                        Text(k.en, color = TedColors.Text, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        if (k.zh.isNotBlank()) {
                            Spacer(Modifier.width(4.dp))
                            Text(k.zh, color = TedColors.Muted, fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CoreLabel(text: String) {
    Text(text, color = TedColors.Muted, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.8.sp, modifier = Modifier.padding(bottom = 4.dp))
}

@Composable
private fun TakeawayCard(index: Int, title: String, detail: String, modifier: Modifier = Modifier, isTv: Boolean) {
    Column(
        modifier
            .clip(RoundedCornerShape(14.dp))
            .background(Color(0xAA0A0A0D))
            .border(1.dp, TedColors.Line, RoundedCornerShape(14.dp))
            .padding(12.dp)
    ) {
        Text("0${index + 1} / KEY POINT", color = TedColors.Accent2, fontSize = 9.5.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)
        Spacer(Modifier.height(4.dp))
        Text(title, color = TedColors.Text, fontSize = if (isTv) 15.sp else 13.5.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(3.dp))
        Text(detail, color = TedColors.Muted, fontSize = if (isTv) 13.sp else 11.5.sp, lineHeight = if (isTv) 20.sp else 17.sp)
    }
}

/* ============================ 思维链路 ============================ */

@Composable
private fun ChainCard(index: Int, c: ChainItem, isTv: Boolean, hPad: androidx.compose.ui.unit.Dp, onSeek: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 5.dp)) {
        Box(Modifier.width(34.dp), contentAlignment = Alignment.TopCenter) {
            Box(
                Modifier.padding(top = 10.dp).size(28.dp).clip(CircleShape).background(TedColors.Card)
                    .border(2.dp, TedColors.Accent, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text(String.format("%02d", index + 1), color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
            }
        }
        Spacer(Modifier.width(10.dp))
        Column(
            Modifier
                .weight(1f)
                .clip(RoundedCornerShape(16.dp))
                .background(Color.White.copy(alpha = 0.04f))
                .border(1.dp, TedColors.Line, RoundedCornerShape(16.dp))
                .padding(14.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(c.stage, color = TedColors.Text, fontSize = if (isTv) 17.sp else 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                if (c.startMs != null) {
                    val shape = RoundedCornerShape(99.dp)
                    Row(
                        Modifier
                            .clip(shape)
                            .focusRing(shape, isTv)
                            .background(TedColors.Accent.copy(alpha = 0.14f))
                            .border(1.dp, TedColors.Accent.copy(alpha = 0.4f), shape)
                            .clickable(onClick = onSeek)
                            .padding(horizontal = 9.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("▶ ${c.time.ifBlank { formatClock(c.startMs) }}", color = Color(0xFFFFB3AC), fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                    }
                } else if (c.time.isNotBlank()) {
                    Badge(c.time)
                }
            }
            if (c.purpose.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text("🎯 ${c.purpose}", color = TedColors.Muted, fontSize = if (isTv) 12.5.sp else 11.sp)
            }
            if (c.summary.isNotBlank()) {
                Spacer(Modifier.height(6.dp))
                Text(c.summary, color = TedColors.Text2, fontSize = if (isTv) 15.sp else 13.sp, lineHeight = if (isTv) 23.sp else 20.sp)
            }
            if (c.quote.isNotBlank() || c.quoteZh.isNotBlank()) {
                Spacer(Modifier.height(8.dp))
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.Black.copy(alpha = 0.28f))
                        .border(1.dp, TedColors.Line.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp)
                ) {
                    if (c.quote.isNotBlank()) Text("“${c.quote}”", color = TedColors.Text2, fontSize = if (isTv) 14.sp else 12.sp, fontWeight = FontWeight.Medium, lineHeight = if (isTv) 21.sp else 18.sp)
                    if (c.quoteZh.isNotBlank()) Text(c.quoteZh, color = TedColors.Muted, fontSize = if (isTv) 13.sp else 11.5.sp, lineHeight = if (isTv) 20.sp else 17.sp, modifier = Modifier.padding(top = 2.dp))
                }
            }
        }
    }
}

/* ============================ 认知架构 ============================ */

@Composable
private fun LayerCard(index: Int, layer: Layer, isTv: Boolean, hPad: androidx.compose.ui.unit.Dp) {
    var expanded by remember { mutableStateOf(index < 2) }
    val colors = listOf(TedColors.Blue, TedColors.Violet, Color(0xFFFF9F0A), Color(0xFF30D158), TedColors.Accent)
    val accent = colors[index % colors.size]
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = hPad, vertical = 5.dp)
            .clip(RoundedCornerShape(18.dp))
            .focusRing(RoundedCornerShape(18.dp), isTv)
            .background(Color.White.copy(alpha = 0.045f))
            .border(1.dp, TedColors.Line, RoundedCornerShape(18.dp))
            .clickable { expanded = !expanded }
            .padding(14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(if (isTv) 52.dp else 44.dp).clip(RoundedCornerShape(14.dp)).background(accent),
                contentAlignment = Alignment.Center,
            ) {
                Text(layer.level.ifBlank { "L${index + 1}" }, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(layer.name, color = TedColors.Text, fontSize = if (isTv) 18.sp else 16.sp, fontWeight = FontWeight.Bold)
                if (layer.summary.isNotBlank()) {
                    Text(layer.summary, color = TedColors.Muted, fontSize = if (isTv) 13.sp else 11.5.sp, modifier = Modifier.padding(top = 2.dp))
                }
            }
            Text(if (expanded) "⌃" else "⌄", color = TedColors.Dim, fontSize = 18.sp)
        }
        if (expanded && layer.points.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            layer.points.forEach { p ->
                Row(Modifier.padding(vertical = 3.dp)) {
                    Box(Modifier.padding(top = 7.dp).size(5.dp).clip(CircleShape).background(TedColors.Accent2))
                    Spacer(Modifier.width(8.dp))
                    Text(p, color = TedColors.Text2, fontSize = if (isTv) 15.sp else 13.sp, lineHeight = if (isTv) 23.sp else 20.sp)
                }
            }
        }
    }
}

/* ============================ 演讲模型 ============================ */

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ModelTab(detail: TalkDetail, isTv: Boolean, isTablet: Boolean, modifier: Modifier = Modifier, onCopyTemplate: (String) -> Unit) {
    val sm = detail.insight.speechModel
    Column(modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("SPEECH MODEL · 可迁移的演讲模型", color = TedColors.Accent2, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
        }
        Spacer(Modifier.height(8.dp))
        Row(
            Modifier.clip(RoundedCornerShape(99.dp)).background(TedColors.Accent.copy(alpha = 0.18f))
                .border(1.dp, TedColors.Accent.copy(alpha = 0.4f), RoundedCornerShape(99.dp))
                .padding(horizontal = 12.dp, vertical = 6.dp)
        ) {
            Text(sm.title.ifBlank { "演讲结构模型" }, color = Color.White, fontSize = if (isTv) 15.sp else 13.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(12.dp))
        ModelCard("开场钩子 · HOOK") {
            Text(sm.hook.ifBlank { "—" }, color = TedColors.Text, fontSize = if (isTv) 16.sp else 14.sp, lineHeight = if (isTv) 24.sp else 21.sp)
        }
        Spacer(Modifier.height(10.dp))
        if (isTablet || isTv) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ModelCard("结构骨架 · STRUCTURE", Modifier.weight(1f)) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        sm.structure.forEach { st ->
                            Row(
                                Modifier.clip(RoundedCornerShape(99.dp)).background(Color.White.copy(alpha = 0.06f))
                                    .border(1.dp, TedColors.Line, RoundedCornerShape(99.dp))
                                    .padding(horizontal = 9.dp, vertical = 4.dp)
                            ) {
                                Text(st.step, color = TedColors.Accent2, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                if (st.desc.isNotBlank()) Text("：${st.desc}", color = TedColors.Text2, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
                ModelCard("节奏 · RHYTHM", Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(
                            Modifier.size(66.dp).clip(CircleShape).background(TedColors.Card).border(3.dp, TedColors.Accent, CircleShape),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(if (sm.rhythm.value % 1.0 == 0.0) sm.rhythm.value.toInt().toString() else "%.1f".format(sm.rhythm.value), color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                                Text(sm.rhythm.metric, color = TedColors.Muted, fontSize = 8.5.sp)
                            }
                        }
                        Text(sm.rhythm.note, color = TedColors.Text2, fontSize = if (isTv) 14.sp else 12.sp, lineHeight = if (isTv) 21.sp else 18.sp, modifier = Modifier.weight(1f))
                    }
                }
            }
        } else {
            ModelCard("结构骨架 · STRUCTURE") {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    sm.structure.forEach { st ->
                        Row(
                            Modifier.clip(RoundedCornerShape(99.dp)).background(Color.White.copy(alpha = 0.06f))
                                .border(1.dp, TedColors.Line, RoundedCornerShape(99.dp))
                                .padding(horizontal = 9.dp, vertical = 4.dp)
                        ) {
                            Text(st.step, color = TedColors.Accent2, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                            if (st.desc.isNotBlank()) Text("：${st.desc}", color = TedColors.Text2, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            ModelCard("节奏 · RHYTHM") {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(
                        Modifier.size(62.dp).clip(CircleShape).background(TedColors.Card).border(3.dp, TedColors.Accent, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(if (sm.rhythm.value % 1.0 == 0.0) sm.rhythm.value.toInt().toString() else "%.1f".format(sm.rhythm.value), color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                            Text(sm.rhythm.metric, color = TedColors.Muted, fontSize = 8.sp)
                        }
                    }
                    Text(sm.rhythm.note, color = TedColors.Text2, fontSize = 12.sp, lineHeight = 18.sp, modifier = Modifier.weight(1f))
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        ModelCard("修辞与技巧 · RHETORIC") {
            sm.rhetoric.forEach { r ->
                Column(
                    Modifier.padding(bottom = 8.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.Black.copy(alpha = 0.22f)).padding(10.dp)
                ) {
                    Text(r.name, color = TedColors.Text, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    if (r.example.isNotBlank()) Text("“${r.example}”", color = TedColors.Muted, fontSize = 11.5.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 2.dp))
                    if (r.effect.isNotBlank()) Text(r.effect, color = TedColors.Text2, fontSize = 11.5.sp, modifier = Modifier.padding(top = 3.dp))
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        ModelCard("说服三支柱 · PERSUASION") {
            sm.persuasion.forEach { p ->
                Column(
                    Modifier.padding(bottom = 8.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.Black.copy(alpha = 0.22f)).padding(10.dp)
                ) {
                    Text(p.mode, color = TedColors.Accent2, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                    Text(p.label, color = TedColors.Text, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    Text(p.detail, color = TedColors.Muted, fontSize = 11.5.sp, lineHeight = 17.sp)
                    if (p.example.isNotBlank()) Text("“${p.example}”", color = TedColors.Text2, fontSize = 11.sp, modifier = Modifier.padding(top = 3.dp))
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        ModelCard("可复用模板 · TEMPLATE") {
            Text(
                sm.template.ifBlank { "—" },
                color = TedColors.Text2,
                fontSize = if (isTv) 14.sp else 12.5.sp,
                lineHeight = if (isTv) 23.sp else 20.sp,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF0A0A0D)).border(1.dp, TedColors.Line, RoundedCornerShape(12.dp)).padding(12.dp),
            )
            Spacer(Modifier.height(8.dp))
            PrimaryButton("复制模板", onClick = { onCopyTemplate(sm.template) }, tv = isTv, filled = false)
        }
    }
}

@Composable
private fun ModelCard(title: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .border(1.dp, TedColors.Line, RoundedCornerShape(16.dp))
            .padding(14.dp)
    ) {
        Text(title, color = TedColors.Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.8.sp)
        Spacer(Modifier.height(8.dp))
        content()
    }
}

/* ============================ 深度分析 ============================ */

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AnalysisTab(
    detail: TalkDetail,
    isTv: Boolean,
    isTablet: Boolean,
    modifier: Modifier = Modifier,
    onSeek: (Long) -> Unit,
    onAddVocab: (com.tedinsight.app.data.Vocab) -> Unit,
    onCopyTemplate: (String) -> Unit,
) {
    val da = detail.insight.deepAnalysis
    var savedVocab by remember { mutableStateOf<String?>(null) }
    Column(modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("AI 深度分析 · 把演讲变成自己的认知", color = TedColors.Text, fontSize = if (isTv) 20.sp else 16.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(4.dp))
        Text("优势 / 盲点 / 反方视角 / 迁移应用 · 本地规则解析结果已内嵌", color = TedColors.Muted, fontSize = 11.5.sp)
        Spacer(Modifier.height(12.dp))
        ModelCard("总体评价") {
            Text(da.summary, color = TedColors.Text2, fontSize = if (isTv) 15.sp else 13.5.sp, lineHeight = if (isTv) 24.sp else 21.sp)
        }
        Spacer(Modifier.height(10.dp))
        if (isTablet || isTv) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AnalysisListCard("✓ 论证优势", da.strengths, Modifier.weight(1f), isTv)
                AnalysisListCard("◐ 盲点与前提", da.blindSpots, Modifier.weight(1f), isTv)
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AnalysisListCard("⇄ 反方视角", da.counterarguments, Modifier.weight(1f), isTv)
                AnalysisListCard("↗ 迁移应用", da.applications, Modifier.weight(1f), isTv)
            }
        } else {
            AnalysisListCard("✓ 论证优势", da.strengths, Modifier.fillMaxWidth(), isTv)
            Spacer(Modifier.height(10.dp))
            AnalysisListCard("◐ 盲点与前提", da.blindSpots, Modifier.fillMaxWidth(), isTv)
            Spacer(Modifier.height(10.dp))
            AnalysisListCard("⇄ 反方视角", da.counterarguments, Modifier.fillMaxWidth(), isTv)
            Spacer(Modifier.height(10.dp))
            AnalysisListCard("↗ 迁移应用", da.applications, Modifier.fillMaxWidth(), isTv)
        }
        if (da.followUps.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            ModelCard("✦ 继续追问（AI 深度问题）") {
                Column {
                    da.followUps.forEach { q ->
                        Row(Modifier.padding(vertical = 3.dp)) {
                            Box(Modifier.padding(top = 7.dp).size(5.dp).clip(CircleShape).background(TedColors.Accent2))
                            Spacer(Modifier.width(8.dp))
                            Text(q, color = TedColors.Text2, fontSize = if (isTv) 14.sp else 12.5.sp, lineHeight = if (isTv) 21.sp else 18.sp)
                        }
                    }
                }
            }
        }
        if (detail.insight.quotes.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            ModelCard("❝ 金句摘录") {
                detail.insight.quotes.forEach { q ->
                    Column(
                        Modifier.padding(bottom = 8.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(Color.White.copy(alpha = 0.045f)).border(1.dp, TedColors.Line, RoundedCornerShape(12.dp))
                            .clickable(enabled = q.startMs != null) { q.startMs?.let { onSeek(it) } }
                            .padding(12.dp)
                    ) {
                        if (q.en.isNotBlank()) Text("“${q.en}”", color = TedColors.Text, fontSize = if (isTv) 15.sp else 13.sp, fontWeight = FontWeight.SemiBold, lineHeight = if (isTv) 23.sp else 20.sp)
                        if (q.zh.isNotBlank()) Text(q.zh, color = TedColors.Muted, fontSize = if (isTv) 13.sp else 11.5.sp, modifier = Modifier.padding(top = 3.dp))
                        if (q.startMs != null) Text("▶ 跳转到 ${formatClock(q.startMs)}", color = TedColors.Accent2, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        }
        if (detail.insight.vocab.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            ModelCard("▤ 语境生词（点击加入生词本）") {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    detail.insight.vocab.forEach { v ->
                        val shape = RoundedCornerShape(99.dp)
                        Row(
                            Modifier
                                .clip(shape)
                                .focusRing(shape, isTv)
                                .background(if (savedVocab == v.word) Color(0xFF143026) else Color.White.copy(alpha = 0.06f))
                                .border(1.dp, if (savedVocab == v.word) Color(0x553DDC97) else TedColors.Line, shape)
                                .clickable {
                                    onAddVocab(v)
                                    savedVocab = v.word
                                }
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Text(v.word, color = if (savedVocab == v.word) Color(0xFF8FF0C6) else TedColors.Text, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            val hint = v.meaning.ifBlank { v.contextZh }
                            if (hint.isNotBlank()) Text(" · ${hint.take(18)}", color = TedColors.Muted, fontSize = 11.sp, maxLines = 1)
                        }
                    }
                }
                if (savedVocab != null) {
                    Spacer(Modifier.height(6.dp))
                    Text("已加入生词本：$savedVocab", color = Color(0xFF8FF0C6), fontSize = 11.sp)
                }
            }
        }
    }
}

@Composable
private fun AnalysisListCard(title: String, items: List<String>, modifier: Modifier = Modifier, isTv: Boolean) {
    ModelCard(title, modifier) {
        if (items.isEmpty()) {
            Text("暂无", color = TedColors.Muted, fontSize = 12.sp)
        } else {
            items.forEach { item ->
                Row(Modifier.padding(vertical = 3.dp)) {
                    Box(Modifier.padding(top = 7.dp).size(5.dp).clip(CircleShape).background(TedColors.Accent2))
                    Spacer(Modifier.width(8.dp))
                    Text(item, color = TedColors.Text2, fontSize = if (isTv) 14.sp else 12.5.sp, lineHeight = if (isTv) 21.sp else 18.sp)
                }
            }
        }
    }
}

/* ============================ 逐句精读 ============================ */

@Composable
private fun TranscriptRow(
    index: Int,
    sentence: Sentence,
    active: Boolean,
    isFav: Boolean,
    isTv: Boolean,
    hPad: androidx.compose.ui.unit.Dp,
    onClick: () -> Unit,
    onFav: () -> Unit,
) {
    val shape = RoundedCornerShape(14.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = hPad, vertical = 2.dp)
            .clip(shape)
            .focusRing(shape, isTv)
            .background(if (active) TedColors.Accent.copy(alpha = 0.12f) else Color.Transparent)
            .border(1.dp, if (active) TedColors.Accent.copy(alpha = 0.4f) else Color.Transparent, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            formatClock(sentence.startMs),
            color = TedColors.Dim,
            fontSize = 10.5.sp,
            modifier = Modifier.width(44.dp).padding(top = 2.dp),
        )
        Column(Modifier.weight(1f)) {
            Text(
                sentence.zh.ifBlank { sentence.en },
                color = TedColors.Text,
                fontSize = if (isTv) 17.sp else 14.sp,
                fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                lineHeight = if (isTv) 25.sp else 21.sp,
            )
            if (sentence.zh.isNotBlank() && sentence.en.isNotBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(
                    sentence.en,
                    color = TedColors.Muted,
                    fontSize = if (isTv) 14.sp else 12.sp,
                    lineHeight = if (isTv) 21.sp else 18.sp,
                )
            }
        }
        Box(
            Modifier
                .padding(start = 8.dp)
                .size(34.dp)
                .clip(CircleShape)
                .focusRing(CircleShape, isTv)
                .clickable(onClick = onFav),
            contentAlignment = Alignment.Center,
        ) {
            Text(if (isFav) "★" else "☆", color = if (isFav) TedColors.Warn else TedColors.Muted, fontSize = 18.sp)
        }
    }
}

/* ============================ 关联推荐 ============================ */

@Composable
private fun RelatedGrid(
    talks: List<TalkUi>,
    lang: String,
    isTv: Boolean,
    isTablet: Boolean,
    hPad: androidx.compose.ui.unit.Dp,
    onOpenTalk: (String) -> Unit,
) {
    val cols = when {
        isTv -> 4
        isTablet -> 3
        else -> 2
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = hPad)) {
        Text("关联延伸 · 按共同主题与同讲者排序", color = TedColors.Muted, fontSize = 11.5.sp, modifier = Modifier.padding(bottom = 8.dp))
        talks.chunked(cols).forEach { row ->
            Row(Modifier.fillMaxWidth().padding(bottom = if (isTv) 16.dp else 10.dp), horizontalArrangement = Arrangement.spacedBy(if (isTv) 16.dp else 10.dp)) {
                row.forEach { t ->
                    BoxWithConstraints(Modifier.weight(1f)) {
                        TalkCardUi(t, lang, isTv, maxWidth, onClick = { onOpenTalk(t.id) })
                    }
                }
                repeat(cols - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun EmptyHint(text: String, hPad: androidx.compose.ui.unit.Dp) {
    Box(
        Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 30.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = TedColors.Muted, fontSize = 13.sp, textAlign = TextAlign.Center)
    }
}

private fun findSentenceIndex(sentences: List<Sentence>, ms: Long): Int {
    if (sentences.isEmpty()) return -1
    var lo = 0
    var hi = sentences.size - 1
    var ans = -1
    while (lo <= hi) {
        val mid = (lo + hi) ushr 1
        if (sentences[mid].startMs <= ms) {
            ans = mid
            lo = mid + 1
        } else {
            hi = mid - 1
        }
    }
    return if (ans < 0) 0 else ans
}
