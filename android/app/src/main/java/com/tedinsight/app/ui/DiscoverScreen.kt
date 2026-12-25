package com.tedinsight.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.FilterState
import com.tedinsight.app.data.LocalState
import com.tedinsight.app.data.SortMode
import com.tedinsight.app.data.TalkUi
import com.tedinsight.app.data.filterTalks
import com.tedinsight.app.data.formatCount
import com.tedinsight.app.data.topicZh

@Composable
fun DiscoverScreen(
    data: AppData,
    local: LocalState,
    isTv: Boolean,
    isTablet: Boolean,
    preset: FilterState,
    onOpenTalk: (String) -> Unit,
) {
    val lang = local.settings.titleLang
    var filter by remember { mutableStateOf(preset) }
    var limit by remember { mutableIntStateOf(if (isTv) 80 else 36) }
    val hPad = when {
        isTv -> 40.dp
        isTablet -> 24.dp
        else -> 16.dp
    }
    val cols = when {
        isTv -> 5
        isTablet -> 4
        else -> 2
    }
    val filtered = remember(filter, data) { filterTalks(data, filter) }
    val activeCat = data.categories.firstOrNull { it.slug == filter.categorySlug }

    fun update(f: FilterState) {
        filter = f
        limit = if (isTv) 80 else 36
    }

    LazyVerticalGrid(
        columns = GridCells.Fixed(cols),
        modifier = Modifier.fillMaxSize().background(TedColors.Bg),
        contentPadding = PaddingValues(start = hPad, end = hPad, top = 6.dp, bottom = if (isTablet) 80.dp else 24.dp),
        horizontalArrangement = Arrangement.spacedBy(if (isTv) 16.dp else 12.dp),
        verticalArrangement = Arrangement.spacedBy(if (isTv) 18.dp else 14.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column {
                Text("发现", color = TedColors.Text, fontSize = if (isTv) 32.sp else 26.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.4).sp)
                Text("全站 ${formatCount(data.talks.size)} 场 · 每场都提供核心观点与认知解析", color = TedColors.Muted, fontSize = if (isTv) 14.sp else 12.sp)
                Spacer(Modifier.height(12.dp))
                // 搜索框
                val searchShape = RoundedCornerShape(99.dp)
                Row(
                    Modifier
                        .fillMaxWidth()
                        .height(if (isTv) 52.dp else 44.dp)
                        .clip(searchShape)
                        .focusRing(searchShape, isTv)
                        .background(Color.White.copy(alpha = 0.07f))
                        .border(1.dp, TedColors.Line, searchShape)
                        .padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Filled.Search, contentDescription = null, tint = TedColors.Dim, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (filter.query.isBlank()) {
                            Text("搜索标题 / 讲者 / 主题 / 简介…", color = TedColors.Dim, fontSize = if (isTv) 15.sp else 13.sp)
                        }
                        BasicTextField(
                            value = filter.query,
                            onValueChange = { q -> update(filter.copy(query = q)) },
                            singleLine = true,
                            textStyle = TextStyle(color = TedColors.Text, fontSize = if (isTv) 15.sp else 13.5.sp),
                            cursorBrush = SolidColor(TedColors.Accent2),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (filter.query.isNotBlank()) {
                        Icon(
                            Icons.Filled.Clear,
                            contentDescription = "清除搜索",
                            tint = TedColors.Muted,
                            modifier = Modifier
                                .size(24.dp)
                                .clip(RoundedCornerShape(99.dp))
                                .clickable { update(filter.copy(query = "")) }
                                .padding(3.dp),
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                // 排序 + 快捷筛选
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(listOf("仅中文字幕" to filter.zhOnly, "短视频 ≤ 6 分钟" to filter.shortOnly)) { (label, on) ->
                        Chip(label, selected = on, onClick = {
                            if (label.startsWith("仅中")) update(filter.copy(zhOnly = !filter.zhOnly))
                            else update(filter.copy(shortOnly = !filter.shortOnly))
                        }, tv = isTv)
                    }
                    items(SortMode.values().toList()) { mode ->
                        Chip(mode.label, selected = filter.sort == mode, onClick = { update(filter.copy(sort = mode)) }, tv = isTv)
                    }
                }
                Spacer(Modifier.height(8.dp))
                // 分类
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        Chip("全部", selected = filter.categorySlug.isBlank(), onClick = {
                            update(filter.copy(categorySlug = "", topicSlug = ""))
                        }, tv = isTv)
                    }
                    items(data.categories, key = { it.slug }) { c ->
                        Chip(
                            "${c.nameZh.ifBlank { c.name }} ${formatCount(c.count)}",
                            selected = filter.categorySlug == c.slug,
                            onClick = { update(filter.copy(categorySlug = if (filter.categorySlug == c.slug) "" else c.slug, topicSlug = "")) },
                            tv = isTv,
                        )
                    }
                }
                // 子主题
                if (activeCat != null && activeCat.subs.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        item {
                            Chip("全部子主题", selected = filter.topicSlug.isBlank(), onClick = { update(filter.copy(topicSlug = "")) }, tv = isTv)
                        }
                        items(activeCat.subs.take(30), key = { it.slug }) { sub ->
                            Chip(
                                "${sub.nameZh.ifBlank { sub.name }} ${sub.count}",
                                selected = filter.topicSlug == sub.slug,
                                onClick = { update(filter.copy(topicSlug = if (filter.topicSlug == sub.slug) "" else sub.slug)) },
                                tv = isTv,
                            )
                        }
                    }
                }
                // 生效筛选 + 计数
                val activeChips = buildList {
                    if (filter.speaker.isNotBlank()) add("讲者：${filter.speaker}")
                    if (filter.topicSlug.isNotBlank()) add("主题：${topicZh(filter.topicSlug, data.taxonomy)}")
                }
                Spacer(Modifier.height(10.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    activeChips.forEach { label ->
                        Row(
                            Modifier
                                .clip(RoundedCornerShape(99.dp))
                                .background(TedColors.Accent.copy(alpha = 0.16f))
                                .border(1.dp, TedColors.Accent.copy(alpha = 0.4f), RoundedCornerShape(99.dp))
                                .clickable {
                                    if (label.startsWith("讲者")) update(filter.copy(speaker = ""))
                                    else update(filter.copy(topicSlug = ""))
                                }
                                .padding(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Text("$label  ×", color = Color_FFB5AE, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Spacer(Modifier.weight(1f))
                    Text(
                        "命中 ${formatCount(filtered.size)} / 全站 ${formatCount(data.talks.size)}",
                        color = TedColors.Muted,
                        fontSize = if (isTv) 13.sp else 11.5.sp,
                    )
                }
                Spacer(Modifier.height(4.dp))
            }
        }

        if (filtered.isEmpty()) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column(
                    Modifier.fillMaxWidth().padding(vertical = 60.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text("没有匹配的演讲", color = TedColors.Text, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    Text("试试更换关键词或清除筛选条件", color = TedColors.Muted, fontSize = 12.5.sp)
                    Spacer(Modifier.height(14.dp))
                    PrimaryButton("清除全部筛选", onClick = { update(FilterState(sort = filter.sort)) }, tv = isTv)
                }
            }
        } else {
            items(filtered.take(limit), key = { it.id }) { talk ->
                BoxWithConstraints {
                    TalkCardUi(
                        talk = talk, lang = lang, tv = isTv, width = maxWidth,
                        onClick = { onOpenTalk(talk.id) },
                    )
                }
            }
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column(
                    Modifier.fillMaxWidth().padding(vertical = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    if (filtered.size > limit) {
                        PrimaryButton(
                            "加载更多（还有 ${formatCount(filtered.size - limit)} 场）",
                            onClick = { limit += if (isTv) 80 else 36 },
                            tv = isTv,
                        )
                    } else {
                        Text("已显示全部 ${formatCount(filtered.size)} 场结果", color = TedColors.Dim, fontSize = 11.5.sp)
                    }
                }
            }
        }
    }
}

private val Color_FFB5AE = androidx.compose.ui.graphics.Color(0xFFFFB5AE)
