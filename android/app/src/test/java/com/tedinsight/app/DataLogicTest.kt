package com.tedinsight.app

import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.Category
import com.tedinsight.app.data.FilterState
import com.tedinsight.app.data.HomeData
import com.tedinsight.app.data.SortMode
import com.tedinsight.app.data.SubTopic
import com.tedinsight.app.data.TalkUi
import com.tedinsight.app.data.TaxonomyInfo
import com.tedinsight.app.data.TrendsData
import com.tedinsight.app.data.altTitleFor
import com.tedinsight.app.data.filterTalks
import com.tedinsight.app.data.formatCount
import com.tedinsight.app.data.formatDuration
import com.tedinsight.app.data.titleFor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DataLogicTest {

    private fun talk(
        id: String, title: String, titleZh: String = "", speaker: String = "Speaker",
        durationMs: Long = 600_000, topics: List<String> = emptyList(),
        hasChinese: Boolean = true, coverage: Double = 1.0, sentenceCount: Int = 50,
        publishedAt: String = "2026-01-01", streamUrl: String = "https://hls.ted.com/talks/$id.m3u8",
        youtubeId: String = "",
    ) = TalkUi(
        id = id, slug = "slug_$id", title = title, titleZh = titleZh, speaker = speaker,
        durationMs = durationMs, topics = topics, description = "desc $title",
        descriptionZh = "简介 $title", sentenceCount = sentenceCount, coverage = coverage,
        hasChinese = hasChinese, streamUrl = streamUrl, youtubeId = youtubeId,
        publishedAt = publishedAt, thumbUrl = "", topicLabels = topics,
    )

    @Test
    fun formatsDurationAndCounts() {
        assertEquals("0:00", formatDuration(0))
        assertEquals("14:44", formatDuration(884_000))
        assertEquals("1:02:03", formatDuration(3_723_000))
        assertEquals("7,772", formatCount(7772))
        assertEquals("1.0万", formatCount(10000))
    }

    @Test
    fun bilingualTitlesSwitchAndFallback() {
        val t = talk("1", title = "Do schools kill creativity?", titleZh = "学校扼杀创造力")
        assertEquals("学校扼杀创造力", t.titleFor("zh"))
        assertEquals("Do schools kill creativity?", t.titleFor("en"))
        assertEquals("Do schools kill creativity?", t.altTitleFor("zh"))
        assertEquals("学校扼杀创造力", t.altTitleFor("en"))

        val noZh = talk("2", title = "AI therapy", titleZh = "")
        assertEquals("AI therapy", noZh.titleFor("zh"))
        assertEquals("", noZh.altTitleFor("zh"))
    }

    private fun sampleData(): AppData {
        val t1 = talk("1", "AI and the future", "AI 与未来", durationMs = 300_000, topics = listOf("ai"), publishedAt = "2026-03-01")
        val t2 = talk("2", "He said hello", "他说你好", durationMs = 900_000, topics = listOf("society"), hasChinese = false, coverage = 0.0, publishedAt = "2026-01-01")
        val t3 = talk("3", "Short creative talk", "短创意演讲", durationMs = 180_000, topics = listOf("creativity"), coverage = 0.5, publishedAt = "2026-02-01")
        val talks = listOf(t1, t2, t3)
        val cat = listOf(Category(slug = "tech", name = "Technology", nameZh = "技术", count = 1, subs = listOf(SubTopic(slug = "ai", name = "AI", nameZh = "人工智能", count = 1))))
        return AppData(
            talks = talks, byId = talks.associateBy { it.id }, bySlug = talks.associateBy { it.slug },
            home = HomeData(), trends = TrendsData(), categories = cat,
            topicTalks = mapOf("ai" to listOf("slug_1"), "society" to listOf("slug_2"), "creativity" to listOf("slug_3")),
            taxonomy = mapOf("ai" to TaxonomyInfo("AI", "人工智能"), "society" to TaxonomyInfo("Society", "社会")),
            speakers = emptyList(),
        )
    }

    @Test
    fun searchUsesWordBoundaryForAscii() {
        val data = sampleData()
        val res = filterTalks(data, FilterState(query = "AI"))
        assertEquals(listOf("1"), res.map { it.id }) // "said" 不应命中
        val q2 = filterTalks(data, FilterState(query = "创意"))
        assertEquals(listOf("3"), q2.map { it.id })
        assertEquals(1, filterTalks(data, FilterState(query = "演讲")).size)
    }

    @Test
    fun filtersSortAndQuietFilters() {
        val data = sampleData()
        assertEquals(listOf("1"), filterTalks(data, FilterState(categorySlug = "tech")).map { it.id })
        assertEquals(listOf("1", "3"), filterTalks(data, FilterState(topicSlug = "ai")).map { it.id } + filterTalks(data, FilterState(topicSlug = "creativity")).map { it.id })
        assertEquals(listOf("1", "3"), filterTalks(data, FilterState(zhOnly = true, shortOnly = true)).map { it.id })
        assertEquals(listOf("3", "1", "2"), filterTalks(data, FilterState(sort = SortMode.DURATION_ASC)).map { it.id })
        assertEquals(listOf("1", "3", "2"), filterTalks(data, FilterState(sort = SortMode.LATEST)).map { it.id })
        assertTrue(filterTalks(data, FilterState(zhOnly = true)).none { it.id == "2" })
        assertTrue(filterTalks(data, FilterState(speaker = "Nobody")).isEmpty())
        assertEquals(3, filterTalks(data, FilterState(speaker = "Speaker")).size)
    }

    @Test
    fun mediaSourceSemantics() {
        val hls = talk("10", "HLS Talk")
        assertFalse(hls.isYoutube)
        val yt = talk("11", "YouTube Talk", streamUrl = "", youtubeId = "abc123")
        assertTrue(yt.isYoutube)
    }
}
