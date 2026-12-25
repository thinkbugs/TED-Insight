package com.tedinsight.app.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.tedinsight.app.data.CardTalk
import com.tedinsight.app.data.TalkUi
import com.tedinsight.app.data.descFor
import com.tedinsight.app.data.formatDuration
import com.tedinsight.app.data.titleFor

@Composable
fun Modifier.focusRing(shape: Shape = RoundedCornerShape(18.dp), tv: Boolean = false): Modifier {
    var focused by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(if (focused) (if (tv) 1.055f else 1.025f) else 1f, label = "focusScale")
    return this
        .onFocusChanged { focused = it.isFocused }
        .graphicsLayer { scaleX = scale; scaleY = scale }
        .border(
            width = if (focused) 2.dp else 0.dp,
            color = if (focused) TedColors.Accent2 else Color.Transparent,
            shape = shape,
        )
}

fun gradientFor(seed: String): Brush {
    var h = 0
    for (c in seed) h = h * 31 + c.code
    val hue = ((h % 360) + 360) % 360
    return Brush.linearGradient(
        listOf(
            Color.hsv(hue.toFloat(), 0.42f, 0.30f),
            Color.hsv(((hue + 42) % 360).toFloat(), 0.48f, 0.13f),
        )
    )
}

@Composable
fun Badge(
    text: String,
    tint: Color = TedColors.Text,
    bg: Color = Color(0xCC0A0A0C),
    borderColor: Color = TedColors.LineStrong,
) {
    val shape = RoundedCornerShape(99.dp)
    Box(
        Modifier
            .clip(shape)
            .background(bg)
            .border(1.dp, borderColor, shape)
            .padding(horizontal = 7.dp, vertical = 3.dp)
    ) {
        Text(text, color = tint, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
fun Chip(
    text: String,
    selected: Boolean = false,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tv: Boolean = false,
) {
    val shape = RoundedCornerShape(99.dp)
    Box(
        modifier
            .clip(shape)
            .focusRing(shape, tv)
            .background(if (selected) Color.White else Color.White.copy(alpha = 0.07f))
            .border(1.dp, if (selected) Color.White else TedColors.Line, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = if (tv) 16.dp else 12.dp, vertical = if (tv) 9.dp else 7.dp)
    ) {
        Text(
            text,
            color = if (selected) Color.Black else TedColors.Text2,
            fontSize = if (tv) 14.sp else 12.5.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            maxLines = 1,
        )
    }
}

@Composable
fun SectionHeader(
    title: String,
    subtitle: String = "",
    modifier: Modifier = Modifier,
    action: String = "",
    onAction: (() -> Unit)? = null,
    tv: Boolean = false,
) {
    Row(
        modifier.fillMaxWidth().padding(top = if (tv) 28.dp else 18.dp, bottom = if (tv) 10.dp else 8.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                title,
                color = TedColors.Text,
                fontSize = if (tv) 23.sp else 18.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.3).sp,
            )
            if (subtitle.isNotBlank()) {
                Text(subtitle, color = TedColors.Muted, fontSize = if (tv) 13.sp else 11.5.sp, modifier = Modifier.padding(top = 2.dp))
            }
        }
        if (action.isNotBlank() && onAction != null) {
            Text(
                action,
                color = TedColors.Muted,
                fontSize = if (tv) 14.sp else 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .focusRing(RoundedCornerShape(8.dp), tv)
                    .clickable(onClick = onAction)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }
    }
}

@Composable
fun PosterCard(
    id: String,
    slug: String,
    title: String,
    titleZh: String,
    speaker: String,
    durationMs: Long,
    description: String,
    descriptionZh: String,
    hasChinese: Boolean,
    coverage: Double,
    thumbUrl: String,
    topicLabels: List<String>,
    isYoutube: Boolean,
    lang: String,
    tv: Boolean,
    width: Dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(if (tv) 20.dp else 16.dp)
    val shownTitle = if (lang == "en") title.ifBlank { titleZh } else titleZh.ifBlank { title }
    Column(
        modifier
            .width(width)
            .clip(shape)
            .focusRing(shape, tv)
            .clickable(onClick = onClick)
            .padding(bottom = 6.dp)
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(shape)
                .background(gradientFor(slug.ifBlank { id }))
        ) {
            Text(
                (speaker.ifBlank { shownTitle }).take(1).uppercase(),
                color = Color.White.copy(alpha = 0.22f),
                fontSize = 40.sp,
                fontWeight = FontWeight.ExtraBold,
                modifier = Modifier.align(Alignment.Center),
            )
            if (thumbUrl.isNotBlank()) {
                AsyncImage(
                    model = thumbUrl,
                    contentDescription = shownTitle,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            Box(
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color.Transparent, Color.Black.copy(alpha = 0.15f), Color.Black.copy(alpha = 0.68f))
                        )
                    )
            )
            Row(
                Modifier.align(Alignment.TopStart).padding(8.dp),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Badge(formatDuration(durationMs))
                if (hasChinese) Badge("中字 ${Math.round(coverage * 100)}%", tint = Color(0xFF8FF0C6), borderColor = Color(0x553DDC97))
                if (isYoutube) Badge("YouTube")
            }
        }
        Spacer(Modifier.height(if (tv) 8.dp else 6.dp))
        Text(
            shownTitle,
            color = TedColors.Text,
            fontSize = if (tv) 16.sp else 13.5.sp,
            fontWeight = FontWeight.SemiBold,
            lineHeight = if (tv) 22.sp else 18.sp,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 2.dp),
        )
        Spacer(Modifier.height(2.dp))
        val meta = listOf(speaker, topicLabels.take(2).joinToString(" · ")).filter { it.isNotBlank() }.joinToString(" · ")
        if (meta.isNotBlank()) {
            Text(
                meta,
                color = TedColors.Muted,
                fontSize = if (tv) 12.sp else 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(horizontal = 2.dp),
            )
        }
    }
}

@Composable
fun TalkCardUi(
    talk: TalkUi,
    lang: String,
    tv: Boolean,
    width: Dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    PosterCard(
        id = talk.id, slug = talk.slug, title = talk.title, titleZh = talk.titleZh,
        speaker = talk.speaker, durationMs = talk.durationMs,
        description = talk.description, descriptionZh = talk.descriptionZh,
        hasChinese = talk.hasChinese, coverage = talk.coverage, thumbUrl = talk.thumbUrl,
        topicLabels = talk.topicLabels, isYoutube = talk.isYoutube, lang = lang, tv = tv,
        width = width, onClick = onClick, modifier = modifier,
    )
}

@Composable
fun TalkCardCard(
    card: CardTalk,
    lang: String,
    tv: Boolean,
    width: Dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    PosterCard(
        id = card.id, slug = card.slug, title = card.title, titleZh = card.titleZh,
        speaker = card.speaker, durationMs = card.durationMs,
        description = card.description, descriptionZh = card.descriptionZh,
        hasChinese = card.hasChinese, coverage = card.coverage, thumbUrl = card.thumb,
        topicLabels = card.topicLabels, isYoutube = card.kind == "youtube" || card.id.startsWith("yt"),
        lang = lang, tv = tv, width = width, onClick = onClick, modifier = modifier,
    )
}

@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tv: Boolean = false,
    filled: Boolean = true,
    fontSize: TextUnit = if (tv) 15.sp else 13.sp,
) {
    val shape = RoundedCornerShape(99.dp)
    Box(
        modifier
            .clip(shape)
            .focusRing(shape, tv)
            .background(if (filled) Color.White else Color.White.copy(alpha = 0.09f))
            .border(1.dp, if (filled) Color.White else TedColors.LineStrong, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = if (tv) 24.dp else 16.dp, vertical = if (tv) 12.dp else 9.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            color = if (filled) Color.Black else TedColors.Text,
            fontSize = fontSize,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
        )
    }
}
