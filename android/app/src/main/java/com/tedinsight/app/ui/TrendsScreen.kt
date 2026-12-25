package com.tedinsight.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.FilterState
import com.tedinsight.app.data.LocalState
import com.tedinsight.app.data.RisingTopic
import com.tedinsight.app.data.formatCount
import com.tedinsight.app.data.topicZh

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TrendsScreen(
    data: AppData,
    local: LocalState,
    isTv: Boolean,
    isTablet: Boolean,
    onOpenTalk: (String) -> Unit,
    onOpenDiscover: (FilterState) -> Unit,
) {
    val lang = local.settings.titleLang
    val t = data.trends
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
    val maxMom = t.rising.maxOfOrNull { it.momentum }?.coerceAtLeast(1.0) ?: 1.0
    val maxCat = t.categories.maxOfOrNull { it.count }?.coerceAtLeast(1) ?: 1
    val maxYear = t.yearly.maxOfOrNull { it.count }?.coerceAtLeast(1) ?: 1

    LazyColumn(
        Modifier.fillMaxSize().background(TedColors.Bg),
        contentPadding = PaddingValues(bottom = if (isTablet) 76.dp else 32.dp),
    ) {
        item {
            Column(
                Modifier
                    .padding(horizontal = hPad, vertical = if (isTv) 10.dp else 6.dp)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(24.dp))
                    .background(
                        Brush.radialGradient(
                            listOf(
                                Color(0x33BF5AF2),
                                Color(0x1A5AC8FA),
                                Color.White.copy(alpha = 0.03f),
                            )
                        )
                    )
                    .border(1.dp, TedColors.Line, RoundedCornerShape(24.dp))
                    .padding(if (isTv) 28.dp else 18.dp)
            ) {
                Text("TRENDS & SIGNALS · 趋势洞察", color = TedColors.Accent2, fontSize = if (isTv) 13.sp else 10.5.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                Spacer(Modifier.height(6.dp))
                Text("想法正在往哪里流动", color = TedColors.Text, fontSize = if (isTv) 32.sp else 25.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.4).sp)
                Spacer(Modifier.height(6.dp))
                Text(
                    "基于全站 ${formatCount(t.stats.talks)} 场演讲的主题分布、发布时间与语言覆盖，观察哪些议题正在加速，以及它们对英语学习、演讲表达与思考方式的启示。",
                    color = TedColors.Muted, fontSize = if (isTv) 14.sp else 12.5.sp, lineHeight = if (isTv) 22.sp else 19.sp,
                )
                Spacer(Modifier.height(12.dp))
                val stats = listOf(
                    formatCount(t.stats.talks) to "场演讲",
                    formatCount(t.stats.topics) to "个主题",
                    "${t.stats.categories}" to "大分类",
                    formatCount(t.stats.withChinese) to "场带中文",
                    "${formatCount(t.stats.hours)}h" to "累计时长",
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    stats.forEach { (v, l) ->
                        Column(
                            Modifier.width(if (isTv) 150.dp else 104.dp).clip(RoundedCornerShape(14.dp))
                                .background(Color.White.copy(alpha = 0.055f)).border(1.dp, TedColors.Line, RoundedCornerShape(14.dp))
                                .padding(horizontal = 10.dp, vertical = 9.dp)
                        ) {
                            Text(v, color = TedColors.Text, fontSize = if (isTv) 20.sp else 16.sp, fontWeight = FontWeight.Bold)
                            Text(l, color = TedColors.Muted, fontSize = 10.sp)
                        }
                    }
                }
            }
        }

        // 关键信号
        item {
            Column(Modifier.padding(horizontal = hPad)) {
                SectionHeader("关键信号", "从数据自动提取的 ${t.insights.size} 条观察", tv = isTv)
            }
        }
        items(t.insights.size) { i ->
            val x = t.insights[i]
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = hPad, vertical = 4.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .focusRing(RoundedCornerShape(16.dp), isTv)
                    .background(Color.White.copy(alpha = 0.04f))
                    .border(1.dp, TedColors.Line, RoundedCornerShape(16.dp))
                    .clickable(enabled = x.topic.isNotBlank()) { if (x.topic.isNotBlank()) onOpenDiscover(FilterState(topicSlug = x.topic)) }
                    .padding(14.dp)
            ) {
                Text(String.format("%02d", i + 1), color = TedColors.Accent2, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.width(26.dp).padding(top = 2.dp))
                Column(Modifier.weight(1f)) {
                    Text(x.title, color = TedColors.Text, fontSize = if (isTv) 17.sp else 14.5.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(3.dp))
                    Text(x.text, color = TedColors.Muted, fontSize = if (isTv) 13.5.sp else 12.sp, lineHeight = if (isTv) 21.sp else 18.sp)
                    if (x.topic.isNotBlank()) {
                        Spacer(Modifier.height(4.dp))
                        Text("查看相关演讲 →", color = TedColors.Accent2, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }

        // 升温榜
        item {
            Column(Modifier.padding(horizontal = hPad)) {
                SectionHeader("升温最快的主题", "近两年新演讲占比相对历史平均的倍数（热度 ×）", tv = isTv)
            }
        }
        items(t.rising.size) { i ->
            val r = t.rising[i]
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = hPad, vertical = 4.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .focusRing(RoundedCornerShape(16.dp), isTv)
                    .background(Color.White.copy(alpha = 0.04f))
                    .border(1.dp, TedColors.Line, RoundedCornerShape(16.dp))
                    .clickable { onOpenDiscover(FilterState(topicSlug = r.slug)) }
                    .padding(horizontal = 12.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(String.format("%02d", i + 1), color = if (i < 3) TedColors.Accent2 else TedColors.Dim, fontSize = if (isTv) 18.sp else 15.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.width(28.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(r.nameZh, color = TedColors.Text, fontSize = if (isTv) 16.sp else 14.sp, fontWeight = FontWeight.Bold)
                        Text(r.name, color = TedColors.Dim, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Spacer(Modifier.height(5.dp))
                    Box(Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(99.dp)).background(Color.White.copy(alpha = 0.09f))) {
                        Box(
                            Modifier.fillMaxWidth((r.momentum / maxMom).toFloat().coerceIn(0.05f, 1f)).height(5.dp)
                                .background(Brush.horizontalGradient(listOf(TedColors.Accent, Color(0xFFFF9A76))))
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    Text("近两年占比 ${r.recentShare}% · 历史均值 ${r.overallShare}% · 共 ${r.total} 场", color = TedColors.Muted, fontSize = 10.sp)
                }
                Spacer(Modifier.width(10.dp))
                Column(horizontalAlignment = Alignment.End) {
                    Text("×${r.momentum}", color = Color(0xFFFFB3AC), fontSize = if (isTv) 19.sp else 16.sp, fontWeight = FontWeight.ExtraBold)
                    Text("热度倍数", color = TedColors.Muted, fontSize = 9.sp)
                }
            }
        }

        // 分类版图
        item {
            Column(Modifier.padding(horizontal = hPad)) {
                SectionHeader("分类版图", "20 个主分类的演讲数量分布", tv = isTv)
                t.categories.take(10).forEach { c ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 4.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .focusRing(RoundedCornerShape(10.dp), isTv)
                            .clickable { onOpenDiscover(FilterState(categorySlug = c.slug)) }
                            .padding(horizontal = 4.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(c.nameZh.ifBlank { c.name }, color = TedColors.Text2, fontSize = if (isTv) 14.sp else 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.width(if (isTv) 150.dp else 96.dp))
                        Spacer(Modifier.width(8.dp))
                        Box(Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(99.dp)).background(Color.White.copy(alpha = 0.07f))) {
                            Box(
                                Modifier.fillMaxWidth((c.count.toFloat() / maxCat).coerceIn(0.03f, 1f)).height(8.dp)
                                    .background(Brush.horizontalGradient(listOf(TedColors.Accent.copy(alpha = 0.9f), Color(0xFFFF8A65))))
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Text(formatCount(c.count), color = TedColors.Muted, fontSize = 10.5.sp, modifier = Modifier.width(46.dp))
                    }
                }
            }
        }

        // 年度发布分布
        if (t.yearly.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader("发布时间分布", "演讲发布年份统计", tv = isTv)
                    Row(
                        Modifier.fillMaxWidth().height(if (isTv) 200.dp else 160.dp).clip(RoundedCornerShape(16.dp))
                            .background(Color.White.copy(alpha = 0.035f)).border(1.dp, TedColors.Line, RoundedCornerShape(16.dp))
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.Bottom,
                        horizontalArrangement = Arrangement.spacedBy(if (isTv) 6.dp else 3.dp),
                    ) {
                        t.yearly.forEach { y ->
                            Column(
                                Modifier.weight(1f).fillMaxSize(),
                                verticalArrangement = Arrangement.Bottom,
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Box(
                                    Modifier.fillMaxWidth(0.72f).height(((y.count.toFloat() / maxYear) * (if (isTv) 150 else 116)).coerceAtLeast(3f).dp)
                                        .clip(RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp, bottomStart = 2.dp, bottomEnd = 2.dp))
                                        .background(Brush.verticalGradient(listOf(TedColors.Accent2, TedColors.Accent.copy(alpha = 0.45f))))
                                )
                                Spacer(Modifier.height(4.dp))
                                Text(String.format("%02d", y.year % 100), color = TedColors.Dim, fontSize = if (isTv) 10.sp else 8.sp, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }

        // 主题热度地图
        item {
            Column(Modifier.padding(horizontal = hPad)) {
                SectionHeader("主题热度地图", "点击任意主题直达相关演讲", tv = isTv)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    t.topics.take(28).forEachIndexed { i, tp ->
                        val shape = RoundedCornerShape(99.dp)
                        Row(
                            Modifier
                                .clip(shape)
                                .focusRing(shape, isTv)
                                .background(Color.White.copy(alpha = 0.055f))
                                .border(1.dp, TedColors.Line, shape)
                                .clickable { onOpenDiscover(FilterState(topicSlug = tp.slug)) }
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Text(tp.nameZh.ifBlank { tp.name }, color = TedColors.Text, fontSize = if (i < 6) 13.sp else 11.5.sp, fontWeight = if (i < 6) FontWeight.Bold else FontWeight.Medium)
                            Spacer(Modifier.width(4.dp))
                            Text(formatCount(tp.count), color = TedColors.Muted, fontSize = 10.sp)
                        }
                    }
                }
            }
        }

        // 高频讲者
        if (t.speakers.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader("高频讲者", "按入库演讲数量排序", tv = isTv)
                }
            }
            item {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = hPad),
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                ) {
                    items(t.speakers.take(14), key = { it.name }) { sp ->
                        val shape = RoundedCornerShape(99.dp)
                        Row(
                            Modifier.clip(shape).focusRing(shape, isTv)
                                .background(Color.White.copy(alpha = 0.05f)).border(1.dp, TedColors.Line, shape)
                                .clickable { onOpenDiscover(FilterState(speaker = sp.name)) }
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(Modifier.size(if (isTv) 30.dp else 26.dp).clip(RoundedCornerShape(99.dp)).background(TedColors.Accent), contentAlignment = Alignment.Center) {
                                Text(sp.name.take(1).uppercase(), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.width(7.dp))
                            Column {
                                Text(sp.name, color = TedColors.Text, fontSize = if (isTv) 14.sp else 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                Text("${sp.count} 场", color = TedColors.Muted, fontSize = 9.5.sp)
                            }
                        }
                    }
                }
            }
        }

        // 近期新演讲
        if (t.recent.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = hPad)) {
                    SectionHeader("近期值得关注的新演讲", "最近发布且带完整中文字幕的演讲", action = "全部", onAction = { onOpenDiscover(FilterState(zhOnly = true)) }, tv = isTv)
                }
            }
            item {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = hPad),
                    horizontalArrangement = Arrangement.spacedBy(if (isTv) 16.dp else 12.dp),
                ) {
                    items(t.recent, key = { it.id }) { card ->
                        TalkCardCard(card, lang, isTv, cardW, onClick = { onOpenTalk(card.id) })
                    }
                }
            }
        }
    }
}
