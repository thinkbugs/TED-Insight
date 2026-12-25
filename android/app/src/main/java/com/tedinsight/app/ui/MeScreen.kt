package com.tedinsight.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.FilterState
import com.tedinsight.app.data.LocalProfile
import com.tedinsight.app.data.LocalState
import com.tedinsight.app.data.formatCount
import com.tedinsight.app.data.formatDuration
import com.tedinsight.app.data.titleFor
import com.tedinsight.app.data.topicZh

private val LEVELS = listOf("beginner" to "入门", "intermediate" to "进阶", "advanced" to "高阶")
private val AVATAR_COLORS = listOf("#E62B1E", "#FF6A4D", "#BF5AF2", "#5AC8FA", "#30D158", "#FF9F0A", "#FF375F", "#64D2FF")
private val AVATAR_EMOJIS = listOf("🎓", "📚", "🧠", "🎤", "✨", "🚀", "🌱", "🎯", "🦉", "🔥", "🪐", "🧭")
private val TABS = listOf("history" to "学习记录", "favorites" to "收藏", "vocab" to "生词本", "settings" to "偏好设置")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MeScreen(
    data: AppData,
    local: LocalState,
    vm: TedViewModel,
    isTv: Boolean,
    isTablet: Boolean,
    onOpenTalk: (String) -> Unit,
    onOpenDiscover: (FilterState) -> Unit,
) {
    val lang = local.settings.titleLang
    val hPad = when {
        isTv -> 40.dp
        isTablet -> 24.dp
        else -> 16.dp
    }
    var tab by remember { mutableStateOf("history") }
    var editDialog by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    val profile = local.profile
    val history = local.history
    val watched = history.map { it.id }.toSet().size
    val totalSec = history.sumOf { it.seconds }
    val minutes = totalSec / 60

    LazyColumn(
        Modifier.fillMaxSize().background(TedColors.Bg),
        contentPadding = PaddingValues(bottom = if (isTablet) 80.dp else 36.dp),
    ) {
        // Profile hero
        item {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = hPad, vertical = 8.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(
                        Brush.radialGradient(
                            listOf(TedColors.Accent.copy(alpha = 0.20f), Color.White.copy(alpha = 0.035f))
                        )
                    )
                    .border(1.dp, TedColors.Line, RoundedCornerShape(24.dp))
                    .padding(if (isTv) 28.dp else 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier.size(if (isTv) 84.dp else 62.dp).clip(CircleShape)
                        .background(parseHex(profile.avatarColor, TedColors.Accent)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(profile.avatarEmoji.ifBlank { profile.name.take(1) }, color = Color.White, fontSize = if (isTv) 34.sp else 26.sp, fontWeight = FontWeight.ExtraBold)
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text("MY SPACE · 本地学习空间", color = TedColors.Accent2, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                    Spacer(Modifier.height(3.dp))
                    Text(profile.name, color = TedColors.Text, fontSize = if (isTv) 28.sp else 21.sp, fontWeight = FontWeight.ExtraBold)
                    Spacer(Modifier.height(3.dp))
                    Text(profile.goal, color = TedColors.Muted, fontSize = if (isTv) 14.sp else 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.height(6.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Badge(LEVELS.firstOrNull { it.first == profile.level }?.second?.plus("水平") ?: "进阶水平")
                        Badge("每日目标 ${profile.dailyTarget} 分钟")
                        Badge("本机离线资料 · 无需登录", tint = Color(0xFF8FF0C6), borderColor = Color(0x553DDC97))
                    }
                }
                Spacer(Modifier.width(8.dp))
                PrimaryButton("编辑资料", onClick = { editDialog = true }, tv = isTv, filled = false)
            }
        }
        // Stats row
        item {
            val stats = listOf(
                "$watched" to "学习场次",
                (if (minutes >= 60) "${minutes / 60}h ${minutes % 60}m" else "${minutes}m") to "学习时长",
                "${local.favorites.size}" to "收藏演讲",
                "${local.favSentences.size}" to "收藏金句",
                "${local.vocab.size}" to "生词",
            )
            LazyRow(
                contentPadding = PaddingValues(horizontal = hPad, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(stats) { (v, l) ->
                    Column(
                        Modifier.width(if (isTv) 150.dp else 96.dp).clip(RoundedCornerShape(14.dp))
                            .background(Color.White.copy(alpha = 0.04f)).border(1.dp, TedColors.Line, RoundedCornerShape(14.dp))
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(v, color = TedColors.Text, fontSize = if (isTv) 22.sp else 17.sp, fontWeight = FontWeight.ExtraBold)
                        Text(l, color = TedColors.Muted, fontSize = 10.sp)
                    }
                }
            }
        }
        // Tabs
        item {
            LazyRow(
                contentPadding = PaddingValues(horizontal = hPad, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(TABS) { (k, label) ->
                    Chip(label, selected = tab == k, onClick = { tab = k }, tv = isTv)
                }
            }
        }

        when (tab) {
            "history" -> {
                if (history.isEmpty()) {
                    item { EmptyStateCard("还没有学习记录", "打开任意一场演讲，播放进度会自动记在这里。", hPad, "去发现演讲", { onOpenDiscover(FilterState()) }, isTv) }
                } else {
                    item {
                        Row(Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("继续学习 · 最近 ${history.size} 场", color = TedColors.Muted, fontSize = 11.5.sp, modifier = Modifier.weight(1f))
                            Text("清空记录", color = TedColors.Muted, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clip(RoundedCornerShape(8.dp)).focusRing(RoundedCornerShape(8.dp), isTv).clickable { confirmClear = true }.padding(horizontal = 8.dp, vertical = 4.dp))
                        }
                    }
                    items(history, key = { it.id }) { h ->
                        val talk = data.byId[h.id]
                        if (talk != null) {
                            HistoryRow(talk, h.seconds, h.durationMs, lang, isTv, hPad, onClick = { onOpenTalk(talk.id) }, onRemove = { vm.removeHistory(h.id) })
                        }
                    }
                }
            }
            "favorites" -> {
                val favTalks = local.favorites.mapNotNull { data.byId[it.id] }
                if (favTalks.isEmpty() && local.favSentences.isEmpty()) {
                    item { EmptyStateCard("还没有收藏", "在详情页点击「☆ 收藏」或逐句精读中收藏句子，会出现在这里。", hPad, "去发现演讲", { onOpenDiscover(FilterState()) }, isTv) }
                } else {
                    if (favTalks.isNotEmpty()) {
                        item {
                            SectionHeader("收藏的演讲", "${favTalks.size} 场", modifier = Modifier.padding(horizontal = hPad), tv = isTv)
                        }
                        val cols = when {
                            isTv -> 4
                            isTablet -> 3
                            else -> 2
                        }
                        items(favTalks.chunked(cols)) { row ->
                            Row(Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(if (isTv) 16.dp else 10.dp)) {
                                row.forEach { t ->
                                    BoxWithConstraints(Modifier.weight(1f)) {
                                        val cellWidth = this.maxWidth
                                        Column {
                                            TalkCardUi(t, lang, isTv, cellWidth, onClick = { onOpenTalk(t.id) })
                                            Text("取消收藏", color = TedColors.Muted, fontSize = 11.sp, modifier = Modifier.padding(start = 4.dp, bottom = 4.dp).clip(RoundedCornerShape(6.dp)).clickable { vm.toggleFavTalk(t.id) }.padding(4.dp))
                                        }
                                    }
                                }
                                repeat(cols - row.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                    if (local.favSentences.isNotEmpty()) {
                        item {
                            SectionHeader("收藏的金句 / 句子", "${local.favSentences.size} 句", modifier = Modifier.padding(horizontal = hPad), tv = isTv)
                        }
                        itemsIndexed(local.favSentences, key = { i, s -> "${s.talkId}_${s.startMs}_$i" }) { _, s ->
                            Column(
                                Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 4.dp)
                                    .clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.04f))
                                    .border(1.dp, TedColors.Line, RoundedCornerShape(14.dp)).padding(12.dp)
                            ) {
                                if (s.zh.isNotBlank()) Text(s.zh, color = TedColors.Text, fontSize = if (isTv) 16.sp else 14.sp, fontWeight = FontWeight.SemiBold)
                                if (s.en.isNotBlank()) Text(s.en, color = TedColors.Muted, fontSize = if (isTv) 14.sp else 12.sp, modifier = Modifier.padding(top = 2.dp))
                                Spacer(Modifier.height(6.dp))
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text("${s.title} · ${formatDuration(s.startMs)}", color = TedColors.Dim, fontSize = 10.5.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text("去听", color = TedColors.Accent2, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { onOpenTalk(s.talkId) }.padding(horizontal = 8.dp, vertical = 4.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("删除", color = TedColors.Muted, fontSize = 11.sp, modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { vm.removeFavSentence(s.talkId, s.startMs) }.padding(horizontal = 8.dp, vertical = 4.dp))
                                }
                            }
                        }
                    }
                }
            }
            "vocab" -> {
                if (local.vocab.isEmpty()) {
                    item { EmptyStateCard("生词本还是空的", "在详情页「深度分析 → 语境生词」点击词条即可加入生词本。", hPad, "去发现演讲", { onOpenDiscover(FilterState(zhOnly = true)) }, isTv) }
                } else {
                    item {
                        Text("共 ${local.vocab.size} 个词 · 本机保存", color = TedColors.Muted, fontSize = 11.5.sp, modifier = Modifier.padding(horizontal = hPad, vertical = 8.dp))
                    }
                    itemsIndexed(local.vocab, key = { i, v -> "${v.word}_$i" }) { _, v ->
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 4.dp)
                                .clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.04f))
                                .border(1.dp, TedColors.Line, RoundedCornerShape(14.dp)).padding(12.dp),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(v.word, color = TedColors.Text, fontSize = if (isTv) 17.sp else 15.sp, fontWeight = FontWeight.Bold)
                                if (v.meaning.isNotBlank()) Text(v.meaning, color = TedColors.Muted, fontSize = if (isTv) 14.sp else 12.sp, modifier = Modifier.padding(top = 2.dp))
                                if (v.context.isNotBlank()) Text(v.context, color = TedColors.Text2, fontSize = if (isTv) 13.sp else 11.5.sp, modifier = Modifier.padding(top = 3.dp))
                            }
                            Text("删除", color = TedColors.Muted, fontSize = 11.sp, modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { vm.removeVocab(v.word) }.padding(6.dp))
                        }
                    }
                }
            }
            "settings" -> {
                item {
                    Column(Modifier.padding(horizontal = hPad)) {
                        SettingsCard("双语标题偏好", "全站演讲标题支持中文 / 英文两种展示") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Chip("中文标题优先", selected = lang != "en", onClick = { vm.setTitleLang("zh") }, tv = isTv)
                                Chip("English first", selected = lang == "en", onClick = { vm.setTitleLang("en") }, tv = isTv)
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        SettingsCard("默认播放速度", "应用到所有演讲详情页的初始倍速") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf(0.8f, 1f, 1.25f, 1.5f).forEach { v ->
                                    Chip(if (v == 1f) "1.0×" else "${v}×", selected = kotlin.math.abs(local.settings.speed - v) < 0.01f, onClick = { vm.setSpeed(v) }, tv = isTv)
                                }
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        SettingsCard("默认字幕模式", "详情页播放器的初始字幕显示") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf("both" to "双语", "zh" to "仅中", "en" to "仅英", "off" to "字幕关").forEach { (m, label) ->
                                    Chip(label, selected = local.settings.subtitleMode == m, onClick = { vm.setSubtitleMode(m) }, tv = isTv)
                                }
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        SettingsCard("数据与存储", "学习记录、收藏、生词与设置均保存在本机（无需登录，卸载应用将清除）") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                PrimaryButton("清空本机数据", onClick = { confirmClear = true }, tv = isTv, filled = false)
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        SettingsCard("关于 TED Insight", "版本 1.0.0 · 原生 Android（手机 / 平板 / Android TV 自适应）") {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("数据源：https://callmind.yunti.uno/TED-Insight/data/（静态 JSON）", color = TedColors.Muted, fontSize = 11.5.sp)
                                Text("全站 ${formatCount(data.talks.size)} 场演讲 · 逐句双语字幕 · 核心观点 · 认知架构 · 思维链路 · 演讲模型 · 趋势洞察", color = TedColors.Muted, fontSize = 11.5.sp, lineHeight = 18.sp)
                                Text("视频在线播放：HLS（Media3 ExoPlayer）· YouTube 外链（WebView）· 封面 TED CDN", color = TedColors.Muted, fontSize = 11.5.sp)
                            }
                        }
                    }
                }
            }
        }
    }

    if (editDialog) {
        ProfileEditDialog(
            profile = profile,
            onDismiss = { editDialog = false },
            onSave = { p ->
                vm.updateProfile { p }
                editDialog = false
            },
        )
    }
    if (confirmClear) {
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            title = { Text("清空本机数据？", color = TedColors.Text) },
            text = { Text("将清除学习记录、收藏、生词与偏好设置（不影响账号云端数据，因为本应用为本地模式）。", color = TedColors.Muted) },
            confirmButton = { TextButton(onClick = { vm.clearAllLocal(); confirmClear = false }) { Text("确认清空", color = TedColors.Accent2) } },
            dismissButton = { TextButton(onClick = { confirmClear = false }) { Text("取消", color = TedColors.Muted) } },
            containerColor = TedColors.Card,
        )
    }
}

@Composable
private fun HistoryRow(
    talk: com.tedinsight.app.data.TalkUi,
    seconds: Long,
    durationMs: Long,
    lang: String,
    isTv: Boolean,
    hPad: androidx.compose.ui.unit.Dp,
    onClick: () -> Unit,
    onRemove: () -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    val dur = if (durationMs > 0) durationMs else talk.durationMs
    val pct = if (dur > 0) (seconds * 1000f / dur).coerceIn(0f, 1f) else 0f
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = hPad, vertical = 4.dp)
            .clip(shape)
            .focusRing(shape, isTv)
            .background(Color.White.copy(alpha = 0.04f))
            .border(1.dp, TedColors.Line, shape)
            .clickable(onClick = onClick)
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.width(if (isTv) 170.dp else 110.dp).aspectRatio(16f / 9f).clip(RoundedCornerShape(10.dp)).background(gradientFor(talk.slug))
        ) {
            if (talk.thumbUrl.isNotBlank()) {
                AsyncImage(talk.thumbUrl, contentDescription = talk.title, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(talk.titleFor(lang), color = TedColors.Text, fontSize = if (isTv) 16.sp else 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(2.dp))
            Text("${talk.speaker} · ${formatDuration(dur)} · 进度 ${formatDuration(seconds * 1000)}", color = TedColors.Muted, fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(6.dp))
            Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(99.dp)).background(Color.White.copy(alpha = 0.12f))) {
                Box(Modifier.fillMaxWidth(pct).height(3.dp).background(TedColors.Accent))
            }
        }
        Spacer(Modifier.width(8.dp))
        Text("移除", color = TedColors.Muted, fontSize = 11.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onRemove).padding(6.dp))
    }
}

@Composable
private fun SettingsCard(title: String, desc: String, content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White.copy(alpha = 0.04f))
            .border(1.dp, TedColors.Line, RoundedCornerShape(18.dp)).padding(14.dp)
    ) {
        Text(title, color = TedColors.Text, fontSize = 15.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(3.dp))
        Text(desc, color = TedColors.Muted, fontSize = 11.5.sp, lineHeight = 17.sp)
        Spacer(Modifier.height(10.dp))
        content()
    }
}

@Composable
private fun EmptyStateCard(title: String, desc: String, hPad: androidx.compose.ui.unit.Dp, action: String, onAction: () -> Unit, isTv: Boolean) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = hPad, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(title, color = TedColors.Text, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text(desc, color = TedColors.Muted, fontSize = 12.5.sp, lineHeight = 19.sp)
        Spacer(Modifier.height(14.dp))
        PrimaryButton(action, onClick = onAction, tv = isTv)
    }
}

private fun parseHex(hex: String, fallback: Color): Color = try {
    Color(android.graphics.Color.parseColor(hex))
} catch (e: Exception) {
    fallback
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ProfileEditDialog(profile: LocalProfile, onDismiss: () -> Unit, onSave: (LocalProfile) -> Unit) {
    var name by remember { mutableStateOf(profile.name) }
    var goal by remember { mutableStateOf(profile.goal) }
    var level by remember { mutableStateOf(profile.level) }
    var daily by remember { mutableStateOf(profile.dailyTarget) }
    var emoji by remember { mutableStateOf(profile.avatarEmoji) }
    var color by remember { mutableStateOf(profile.avatarColor) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = TedColors.Card,
        title = { Text("编辑个人资料", color = TedColors.Text, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.size(48.dp).clip(CircleShape).background(parseHex(color, TedColors.Accent)), contentAlignment = Alignment.Center) {
                        Text(emoji.ifBlank { name.take(1).ifBlank { "学" } }, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.weight(1f)) {
                        AVATAR_EMOJIS.forEach { e ->
                            Box(
                                Modifier.size(30.dp).clip(RoundedCornerShape(8.dp))
                                    .background(if (emoji == e) Color.White.copy(alpha = 0.2f) else Color.White.copy(alpha = 0.06f))
                                    .clickable { emoji = e },
                                contentAlignment = Alignment.Center,
                            ) { Text(e, fontSize = 15.sp) }
                        }
                    }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    AVATAR_COLORS.forEach { c ->
                        Box(
                            Modifier.size(24.dp).clip(CircleShape).background(parseHex(c, TedColors.Accent))
                                .border(if (color == c) 2.dp else 0.dp, if (color == c) Color.White else Color.Transparent, CircleShape)
                                .clickable { color = c }
                        )
                    }
                }
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("昵称") }, singleLine = true)
                OutlinedTextField(value = goal, onValueChange = { goal = it }, label = { Text("学习目标") }, maxLines = 2)
                Text("英语水平", color = TedColors.Muted, fontSize = 11.5.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    LEVELS.forEach { (k, label) -> Chip(label, selected = level == k, onClick = { level = k }, tv = false) }
                }
                Text("每日目标（分钟）", color = TedColors.Muted, fontSize = 11.5.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(10, 15, 20, 30, 45, 60).forEach { n -> Chip("$n", selected = daily == n, onClick = { daily = n }, tv = false) }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                onSave(profile.copy(name = name.trim().ifBlank { "学习者" }, goal = goal.trim(), level = level, dailyTarget = daily, avatarEmoji = emoji, avatarColor = color))
            }) { Text("保存", color = TedColors.Accent2, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消", color = TedColors.Muted) } },
    )
}
