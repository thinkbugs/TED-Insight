@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.tedinsight.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.CardTalk
import com.tedinsight.app.data.FilterState
import com.tedinsight.app.data.LocalState
import com.tedinsight.app.data.RisingTopic
import com.tedinsight.app.data.formatClock
import com.tedinsight.app.data.formatCount
import com.tedinsight.app.data.descFor
import com.tedinsight.app.data.formatDuration
import com.tedinsight.app.data.titleFor
import kotlinx.coroutines.delay

@Composable
fun HomeScreen(
    data: AppData,
    local: LocalState,
    isTv: Boolean,
    isTablet: Boolean,
    onOpenTalk: (String) -> Unit,
    onOpenDiscover: (FilterState) -> Unit,
    onOpenTrends: () -> Unit,
) {
    val lang = local.settings.titleLang
    val hPad = when {
        isTv -> 40.dp
        isTablet -> 24.dp
        else -> 16.dp
    }
    val cardW = when {
        isTv -> 360.dp
        isTablet -> 280.dp
        else -> 238.dp
    }
    val home = data.home
    val hero = if (home.hero.isNotEmpty()) home.hero else data.trends.recent

    LazyColumn(
        Modifier.fillMaxSize().background(TedColors.Bg),
        contentPadding = PaddingValues(bottom = when { isTv -> 32.dp; isTablet -> 76.dp; else -> 20.dp }),
    ) {
        item {
            if (hero.isNotEmpty()) {
                HeroPager(
                    items = hero, data = data, lang = lang, isTv = isTv, hPad = hPad,
                    onOpenTalk = onOpenTalk,
                )
            }
        }
        item {
            StatsStrip(home.stats, isTv, hPad)
        }
        // 继续学习
        val historyTalks = local.history.mapNotNull { h -> data.byId[h.id]?.let { it to h } }.take(12)
        if (historyTalks.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader("继续学习", "从上次停下的地方接着听", tv = isTv)
                }
            }
            item {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = hPad),
                    horizontalArrangement = Arrangement.spacedBy(if (isTv) 16.dp else 12.dp),
                ) {
                    items(historyTalks, key = { it.first.id }) { (talk, hist) ->
                        Column {
                            TalkCardUi(talk, lang, isTv, cardW, onClick = { onOpenTalk(talk.id) })
                            val pct = if (hist.durationMs > 0) (hist.seconds * 1000f / hist.durationMs).coerceIn(0f, 1f) else 0f
                            Box(
                                Modifier
                                    .padding(horizontal = 6.dp)
                                    .width(cardW - 12.dp)
                                    .height(3.dp)
                                    .clip(RoundedCornerShape(99.dp))
                                    .background(Color.White.copy(alpha = 0.12f))
                            ) {
                                Box(Modifier.fillMaxWidth(pct).height(3.dp).background(TedColors.Accent))
                            }
                            Text(
                                "已看 ${formatDuration(hist.seconds * 1000)}",
                                color = TedColors.Muted,
                                fontSize = 10.5.sp,
                                modifier = Modifier.padding(start = 6.dp, top = 4.dp),
                            )
                        }
                    }
                }
            }
        }
        // 今日一场 + 编辑视角
        val daily = home.daily ?: data.trends.recent.firstOrNull()
        if (daily != null || home.editors.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    if (isTablet || isTv) {
                        Row(
                            Modifier.fillMaxWidth().padding(top = 18.dp),
                            horizontalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            if (daily != null) {
                                DailyCard(daily, lang, isTv, Modifier.weight(1.15f)) { onOpenTalk(daily.id) }
                            }
                            EditorsCard(home.editors, isTv, Modifier.weight(0.85f))
                        }
                    } else {
                        if (daily != null) DailyCard(daily, lang, isTv, Modifier.fillMaxWidth()) { onOpenTalk(daily.id) }
                        Spacer(Modifier.height(12.dp))
                        EditorsCard(home.editors, isTv, Modifier.fillMaxWidth())
                    }
                }
            }
        }
        // 合集
        items(home.collections, key = { it.key }) { col ->
            Column {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader(
                        title = col.title,
                        subtitle = col.subtitle,
                        action = "全部",
                        onAction = {
                            onOpenDiscover(
                                FilterState(
                                    sort = when (col.key) {
                                        "english" -> com.tedinsight.app.data.SortMode.CHINESE
                                        else -> com.tedinsight.app.data.SortMode.LATEST
                                    },
                                    zhOnly = col.key == "english",
                                )
                            )
                        },
                        tv = isTv,
                    )
                }
                LazyRow(
                    contentPadding = PaddingValues(horizontal = hPad),
                    horizontalArrangement = Arrangement.spacedBy(if (isTv) 16.dp else 12.dp),
                ) {
                    items(col.items, key = { it.id }) { card ->
                        TalkCardCard(card, lang, isTv, cardW, onClick = { onOpenTalk(card.id) })
                    }
                }
            }
        }
        // 分类
        if (data.categories.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader("按主题探索", "20 个主分类 · 387 个主题", tv = isTv)
                }
            }
            item {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = hPad),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(data.categories, key = { it.slug }) { cat ->
                        CategoryTile(cat.nameZh.ifBlank { cat.name }, cat.name, cat.count, isTv, cat.slug) {
                            onOpenDiscover(FilterState(categorySlug = cat.slug))
                        }
                    }
                }
            }
        }
        // 升温主题
        if (home.rising.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader(
                        "正在升温的主题", "按近两年新演讲占比相对历史平均计算",
                        action = "趋势洞察", onAction = onOpenTrends, tv = isTv,
                    )
                }
            }
            item {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = hPad),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(home.rising.take(10), key = { it.slug }) { r ->
                        RisingTile(r, isTv) { onOpenDiscover(FilterState(topicSlug = r.slug)) }
                    }
                }
            }
        }
        // 讲者
        if (data.speakers.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader("值得追踪的讲者", "同讲者连播 · 建立你的思想谱系", tv = isTv)
                }
            }
            item {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = hPad),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(data.speakers.take(12), key = { it.name }) { sp ->
                        SpeakerPill(sp.name, sp.count, isTv) { onOpenDiscover(FilterState(speaker = sp.name)) }
                    }
                }
            }
        }
        item {
            Text(
                "TED Insight · 全站 ${formatCount(data.talks.size)} 场 · 在线视频 · 逐句双语 · 认知架构 · 思维链路 · 演讲模型",
                color = TedColors.Dim,
                fontSize = 10.5.sp,
                modifier = Modifier.padding(horizontal = hPad, vertical = 22.dp),
            )
        }
    }
}

@Composable
private fun HeroPager(
    items: List<CardTalk>,
    data: AppData,
    lang: String,
    isTv: Boolean,
    hPad: androidx.compose.ui.unit.Dp,
    onOpenTalk: (String) -> Unit,
) {
    val pager = rememberPagerState(pageCount = { items.size })
    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(items.size, isTv) {
        if (items.size > 1 && !isTv) {
            while (true) {
                delay(7000)
                if (!pager.isScrollInProgress) {
                    val next = (pager.currentPage + 1) % items.size
                    pager.animateScrollToPage(next)
                }
            }
        }
    }
    if (isTv) {
        LaunchedEffect(Unit) {
            delay(450)
            runCatching { firstFocus.requestFocus() }
        }
    }
    Column(Modifier.padding(top = if (isTv) 0.dp else 4.dp)) {
        HorizontalPager(
            state = pager,
            contentPadding = PaddingValues(horizontal = hPad),
            pageSpacing = if (isTv) 20.dp else 12.dp,
        ) { page ->
            val t = items[page]
            val shape = RoundedCornerShape(if (isTv) 28.dp else 22.dp)
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(if (isTv) 430.dp else 430.dp)
                    .clip(shape)
                    .background(gradientFor(t.slug.ifBlank { t.id }))
                    .border(1.dp, TedColors.Line, shape)
            ) {
                if (t.thumb.isNotBlank()) {
                    AsyncImage(
                        model = t.thumb,
                        contentDescription = t.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
                Box(
                    Modifier.fillMaxSize().background(
                        Brush.horizontalGradient(
                            0f to Color(0xF2050506),
                            0.48f to Color(0xB3050506),
                            1f to Color(0x33050506),
                        )
                    )
                )
                Box(
                    Modifier.fillMaxSize().background(
                        Brush.verticalGradient(listOf(Color.Transparent, Color(0xCC050506)), startY = 260f)
                    )
                )
                Column(
                    Modifier
                        .align(Alignment.BottomStart)
                        .padding(horizontal = if (isTv) 40.dp else 20.dp, vertical = if (isTv) 36.dp else 22.dp)
                        .fillMaxWidth(0.86f)
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "本周精选 · ${String.format("%02d", page + 1)} / ${String.format("%02d", items.size)}",
                            color = TedColors.Accent2,
                            fontSize = if (isTv) 14.sp else 10.5.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.2.sp,
                        )
                        if (t.hasChinese) {
                            Badge("中英双语 ${Math.round(t.coverage * 100)}%", tint = Color(0xFF8FF0C6), borderColor = Color(0x553DDC97))
                        }
                        if (t.kind == "youtube") Badge("YouTube") else Badge("在线视频")
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        t.titleFor(lang),
                        color = Color.White,
                        fontSize = if (isTv) 38.sp else 27.sp,
                        fontWeight = FontWeight.ExtraBold,
                        lineHeight = if (isTv) 44.sp else 33.sp,
                        letterSpacing = (-0.5).sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val alt = if (lang == "en") t.titleZh else t.title
                    if (alt.isNotBlank() && alt != t.titleFor(lang)) {
                        Spacer(Modifier.height(4.dp))
                        Text(alt, color = Color.White.copy(alpha = 0.62f), fontSize = if (isTv) 15.sp else 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Spacer(Modifier.height(8.dp))
                    val desc = t.descFor(lang)
                    if (desc.isNotBlank()) {
                        Text(
                            desc,
                            color = Color.White.copy(alpha = 0.82f),
                            fontSize = if (isTv) 15.sp else 12.5.sp,
                            lineHeight = if (isTv) 23.sp else 19.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        listOf(t.speaker, formatDuration(t.durationMs), t.topicLabels.take(3).joinToString(" · ")).filter { it.isNotBlank() }.joinToString("  ·  "),
                        color = Color.White.copy(alpha = 0.76f),
                        fontSize = if (isTv) 13.sp else 11.sp,
                        maxLines = 1,
                    )
                    Spacer(Modifier.height(if (isTv) 18.dp else 12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        PrimaryButton(
                            text = "▶ 开始学习",
                            onClick = { onOpenTalk(t.id) },
                            tv = isTv,
                            modifier = if (isTv && page == 0) Modifier.focusRequester(firstFocus) else Modifier,
                        )
                        PrimaryButton(
                            text = "查看核心观点",
                            onClick = { onOpenTalk(t.id) },
                            tv = isTv,
                            filled = false,
                        )
                    }
                }
                // page indicators
                Row(
                    Modifier
                        .align(Alignment.BottomEnd)
                        .padding(if (isTv) 36.dp else 22.dp),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    repeat(items.size) { i ->
                        Box(
                            Modifier
                                .width(if (i == pager.currentPage) 22.dp else 12.dp)
                                .height(4.dp)
                                .clip(RoundedCornerShape(99.dp))
                                .background(if (i == pager.currentPage) Color.White else Color.White.copy(alpha = 0.3f))
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StatsStrip(stats: com.tedinsight.app.data.Stats, isTv: Boolean, hPad: androidx.compose.ui.unit.Dp) {
    val tiles = listOf(
        formatCount(stats.talks) to "全站演讲 · 可在线播放",
        "${formatCount(stats.hours)} 小时" to "累计思想时长",
        formatCount(stats.withChinese) to "场带中文字幕",
        formatCount(stats.topics) to "个主题 · ${stats.categories} 大分类",
        String.format("%.1f 万", stats.sentences / 10000.0) to "句双语精读语料",
    )
    LazyRow(
        contentPadding = PaddingValues(horizontal = hPad, vertical = if (isTv) 14.dp else 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        items(tiles) { (value, label) ->
            Column(
                Modifier
                    .width(if (isTv) 190.dp else 148.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color.White.copy(alpha = 0.045f))
                    .border(1.dp, TedColors.Line, RoundedCornerShape(16.dp))
                    .padding(horizontal = 14.dp, vertical = 11.dp)
            ) {
                Text(value, color = TedColors.Text, fontSize = if (isTv) 22.sp else 18.sp, fontWeight = FontWeight.Bold)
                Text(label, color = TedColors.Muted, fontSize = if (isTv) 11.5.sp else 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun DailyCard(card: CardTalk, lang: String, isTv: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(20.dp)
    Row(
        modifier
            .clip(shape)
            .focusRing(shape, isTv)
            .background(Color.White.copy(alpha = 0.045f))
            .border(1.dp, TedColors.Line, shape)
            .clickable(onClick = onClick)
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .width(if (isTv) 210.dp else 128.dp)
                .aspectRatio(16f / 9f)
                .clip(RoundedCornerShape(14.dp))
                .background(gradientFor(card.slug))
        ) {
            if (card.thumb.isNotBlank()) {
                AsyncImage(card.thumb, contentDescription = card.title, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text("今日一场 · DAILY PICK", color = TedColors.Accent2, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            Spacer(Modifier.height(4.dp))
            Text(card.titleFor(lang), color = TedColors.Text, fontSize = if (isTv) 17.sp else 14.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(4.dp))
            Text(
                listOf(card.speaker, formatDuration(card.durationMs)).filter { it.isNotBlank() }.joinToString(" · "),
                color = TedColors.Muted, fontSize = 11.sp, maxLines = 1,
            )
        }
    }
}

@Composable
private fun EditorsCard(editors: List<String>, isTv: Boolean, modifier: Modifier = Modifier) {
    Column(
        modifier
            .clip(RoundedCornerShape(20.dp))
            .background(
                Brush.radialGradient(
                    listOf(TedColors.Accent.copy(alpha = 0.20f), Color.White.copy(alpha = 0.03f))
                )
            )
            .border(1.dp, TedColors.Line, RoundedCornerShape(20.dp))
            .padding(16.dp)
    ) {
        Text("EDITOR'S NOTE · 编辑视角", color = TedColors.Accent2, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
        Spacer(Modifier.height(8.dp))
        editors.forEach { e ->
            Row(Modifier.padding(vertical = 3.dp)) {
                Box(Modifier.padding(top = 6.dp).size(5.dp).clip(RoundedCornerShape(99.dp)).background(TedColors.Accent2))
                Spacer(Modifier.width(8.dp))
                Text(e, color = TedColors.Text2, fontSize = if (isTv) 13.sp else 11.5.sp, lineHeight = if (isTv) 20.sp else 17.sp)
            }
        }
    }
}

@Composable
private fun CategoryTile(nameZh: String, nameEn: String, count: Int, isTv: Boolean, key: String, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        Modifier
            .width(if (isTv) 210.dp else 152.dp)
            .clip(shape)
            .focusRing(shape, isTv)
            .background(gradientFor(key))
            .border(1.dp, TedColors.Line, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = if (isTv) 16.dp else 13.dp)
    ) {
        Text(nameEn.uppercase(), color = Color.White.copy(alpha = 0.45f), fontSize = 9.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.8.sp, maxLines = 1)
        Spacer(Modifier.height(4.dp))
        Text(nameZh, color = Color.White, fontSize = if (isTv) 17.sp else 14.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(3.dp))
        Text("${formatCount(count)} 场", color = Color.White.copy(alpha = 0.6f), fontSize = 10.5.sp)
    }
}

@Composable
private fun RisingTile(r: RisingTopic, isTv: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        Modifier
            .width(if (isTv) 250.dp else 190.dp)
            .clip(shape)
            .focusRing(shape, isTv)
            .background(Color.White.copy(alpha = 0.045f))
            .border(1.dp, TedColors.Line, shape)
            .clickable(onClick = onClick)
            .padding(13.dp)
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(r.nameZh, color = TedColors.Text, fontSize = if (isTv) 15.sp else 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Text("×${r.momentum}", color = Color(0xFFFFB3AC), fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
        }
        Spacer(Modifier.height(5.dp))
        Text("${r.name} · 近两年 ${r.recentShare}% · 共 ${r.total} 场", color = TedColors.Muted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(8.dp))
        Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(99.dp)).background(Color.White.copy(alpha = 0.1f))) {
            Box(
                Modifier.fillMaxWidth((r.momentum / 4.0).toFloat().coerceIn(0.08f, 1f))
                    .height(4.dp)
                    .background(Brush.horizontalGradient(listOf(TedColors.Accent, Color(0xFFFF9A76))))
            )
        }
    }
}

@Composable
private fun SpeakerPill(name: String, count: Int, isTv: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(99.dp)
    Row(
        Modifier
            .clip(shape)
            .focusRing(shape, isTv)
            .background(Color.White.copy(alpha = 0.05f))
            .border(1.dp, TedColors.Line, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(if (isTv) 34.dp else 28.dp).clip(RoundedCornerShape(99.dp)).background(TedColors.Accent),
            contentAlignment = Alignment.Center,
        ) {
            Text(name.take(1).uppercase(), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.width(8.dp))
        Column {
            Text(name, color = TedColors.Text, fontSize = if (isTv) 14.sp else 12.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            Text("$count 场", color = TedColors.Muted, fontSize = 10.sp)
        }
    }
}
