package com.tedinsight.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.FavSentence
import com.tedinsight.app.data.FavTalk
import com.tedinsight.app.data.HistoryItem
import com.tedinsight.app.data.LocalProfile
import com.tedinsight.app.data.LocalSettings
import com.tedinsight.app.data.LocalState
import com.tedinsight.app.data.LocalStore
import com.tedinsight.app.data.Sentence
import com.tedinsight.app.data.TalkDetail
import com.tedinsight.app.data.TalkUi
import com.tedinsight.app.data.TedRepository
import com.tedinsight.app.data.VocabItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

sealed interface UiState {
    data object Loading : UiState
    data class Error(val message: String) : UiState
    data class Ready(val data: AppData) : UiState
}

class TedViewModel(app: Application) : AndroidViewModel(app) {
    val repo = TedRepository(app)
    private val store = LocalStore(app)

    private val _uiState = MutableStateFlow<UiState>(UiState.Loading)
    val uiState: StateFlow<UiState> = _uiState.asStateFlow()

    private val _local = MutableStateFlow(store.load())
    val local: StateFlow<LocalState> = _local.asStateFlow()

    private val detailCache = mutableMapOf<String, TalkDetail>()

    fun loadData(force: Boolean = false) {
        viewModelScope.launch {
            _uiState.value = UiState.Loading
            runCatching { withContext(Dispatchers.Default) { repo.loadAll(force) } }
                .onSuccess { _uiState.value = UiState.Ready(it) }
                .onFailure { _uiState.value = UiState.Error(it.message ?: "数据加载失败，请检查网络后重试") }
        }
    }

    suspend fun loadDetail(id: String): TalkDetail {
        detailCache[id]?.let { return it }
        val d = withContext(Dispatchers.IO) { repo.getTalkDetail(id) }
        detailCache[id] = d
        return d
    }

    private fun updateLocal(transform: (LocalState) -> LocalState) {
        val next = transform(_local.value)
        _local.value = next
        store.save(next)
    }

    fun updateSettings(transform: (LocalSettings) -> LocalSettings) =
        updateLocal { it.copy(settings = transform(it.settings)) }

    fun setTitleLang(lang: String) = updateSettings { it.copy(titleLang = lang) }
    fun setSpeed(v: Float) = updateSettings { it.copy(speed = v) }
    fun setSubtitleMode(mode: String) = updateSettings { it.copy(subtitleMode = mode) }

    fun updateProfile(transform: (LocalProfile) -> LocalProfile) =
        updateLocal { it.copy(profile = transform(it.profile)) }

    fun toggleFavTalk(id: String) = updateLocal { s ->
        if (s.favorites.any { it.id == id }) s.copy(favorites = s.favorites.filterNot { it.id == id })
        else s.copy(favorites = listOf(FavTalk(id, System.currentTimeMillis())) + s.favorites)
    }

    fun toggleFavSentence(talkId: String, sent: Sentence, title: String) = updateLocal { s ->
        val exists = s.favSentences.any { it.talkId == talkId && it.startMs == sent.startMs }
        if (exists) s.copy(favSentences = s.favSentences.filterNot { it.talkId == talkId && it.startMs == sent.startMs })
        else s.copy(
            favSentences = listOf(
                FavSentence(talkId, sent.startMs, sent.zh, sent.en, title, System.currentTimeMillis())
            ) + s.favSentences
        )
    }

    fun removeFavSentence(talkId: String, startMs: Long) = updateLocal { s ->
        s.copy(favSentences = s.favSentences.filterNot { it.talkId == talkId && it.startMs == startMs })
    }

    fun touchHistory(talk: TalkUi, seconds: Long) = updateLocal { s ->
        val item = HistoryItem(talk.id, seconds.coerceAtLeast(0), talk.durationMs, System.currentTimeMillis())
        s.copy(history = (listOf(item) + s.history.filterNot { it.id == talk.id }).take(60))
    }

    fun removeHistory(id: String) = updateLocal { s -> s.copy(history = s.history.filterNot { it.id == id }) }

    fun clearHistory() = updateLocal { s -> s.copy(history = emptyList()) }

    fun addVocab(word: String, meaning: String, context: String = "", talkId: String = "") = updateLocal { s ->
        val w = word.trim()
        if (w.isEmpty()) s else s.copy(
            vocab = (listOf(VocabItem(w, meaning.trim(), context, talkId, System.currentTimeMillis()))
                    + s.vocab.filterNot { it.word.equals(w, ignoreCase = true) }).take(500)
        )
    }

    fun removeVocab(word: String) = updateLocal { s -> s.copy(vocab = s.vocab.filterNot { it.word == word }) }

    fun clearAllLocal() {
        store.clear()
        _local.value = LocalState()
    }
}
