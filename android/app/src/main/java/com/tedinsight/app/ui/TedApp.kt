package com.tedinsight.app.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tedinsight.app.data.AppData
import com.tedinsight.app.data.FilterState
import com.tedinsight.app.data.LocalState

sealed interface Screen {
    data object Home : Screen
    data class Discover(val preset: FilterState = FilterState()) : Screen
    data class Detail(val id: String) : Screen
    data object Trends : Screen
    data object Me : Screen
}

private data class NavItem(val tab: Screen, val label: String, val icon: ImageVector)

private val NAV_ITEMS = listOf(
    NavItem(Screen.Home, "首页", Icons.Filled.Home),
    NavItem(Screen.Discover(), "发现", Icons.Filled.Search),
    NavItem(Screen.Trends, "趋势", Icons.Filled.Star),
    NavItem(Screen.Me, "我的", Icons.Filled.Person),
)

private fun isSameTab(a: Screen, b: Screen): Boolean = when {
    a is Screen.Home && b is Screen.Home -> true
    a is Screen.Discover && b is Screen.Discover -> true
    a is Screen.Trends && b is Screen.Trends -> true
    a is Screen.Me && b is Screen.Me -> true
    else -> false
}

@Composable
fun TedApp(vm: TedViewModel, forceTv: Boolean = false) {
    val uiState by vm.uiState.collectAsStateWithLifecycle()
    val local by vm.local.collectAsStateWithLifecycle()
    val config = LocalConfiguration.current
    val context = LocalContext.current
    val systemTv = remember(config.uiMode) {
        (config.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION ||
            context.packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
    }
    val isTv = forceTv || systemTv
    val isTablet = config.smallestScreenWidthDp >= 600
    val view = LocalView.current

    LaunchedEffect(Unit) {
        if (vm.uiState.value is UiState.Loading) vm.loadData()
    }

    val stack = remember { mutableStateListOf<Screen>(Screen.Home) }
    val current = stack.last()
    var detailFullscreen by remember { mutableStateOf(false) }
    val fullscreenActive = detailFullscreen && current is Screen.Detail
    val nav: (Screen) -> Unit = { detailFullscreen = false; stack.add(it) }
    val goTab: (Screen) -> Unit = { tab ->
        detailFullscreen = false
        stack.clear()
        stack.add(tab)
    }
    val back: () -> Unit = {
        if (detailFullscreen) detailFullscreen = false
        else if (stack.size > 1) stack.removeAt(stack.lastIndex)
    }
    BackHandler(enabled = stack.size > 1 || detailFullscreen) { back() }

    DisposableEffect(fullscreenActive) {
        val activity = context.findActivity()
        var savedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        if (activity != null) {
            val controller = WindowCompat.getInsetsController(activity.window, view)
            if (fullscreenActive) {
                savedOrientation = activity.requestedOrientation
                activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                controller.hide(WindowInsetsCompat.Type.systemBars())
                controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            } else {
                controller.show(WindowInsetsCompat.Type.systemBars())
            }
        }
        onDispose {
            if (fullscreenActive && activity != null) {
                activity.requestedOrientation =
                    if (!isTablet && !isTv) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT else savedOrientation
                WindowCompat.getInsetsController(activity.window, view).show(WindowInsetsCompat.Type.systemBars())
            }
        }
    }

    val lang = local.settings.titleLang

    Box(Modifier.fillMaxSize().background(TedColors.Bg)) {
        when (val st = uiState) {
            is UiState.Loading -> LoadingScreen(isTv)
            is UiState.Error -> ErrorScreen(st.message, isTv) { vm.loadData(true) }
            is UiState.Ready -> {
                val data = st.data
                if (isTv) {
                    Column(
                        Modifier.fillMaxSize().then(
                            if (fullscreenActive) Modifier else Modifier.statusBarsPadding().navigationBarsPadding()
                        )
                    ) {
                        if (!fullscreenActive) {
                            TvTopBar(current, onTab = goTab, onBack = back, lang = lang, onLang = vm::setTitleLang, isDetail = current is Screen.Detail)
                        }
                        Box(Modifier.weight(1f).fillMaxWidth()) {
                            ScreenHost(current, data, local, vm, isTv, isTablet, nav, goTab, back, fullscreenActive) { detailFullscreen = it }
                        }
                    }
                } else if (isTablet) {
                    Row(
                        Modifier.fillMaxSize().then(
                            if (fullscreenActive) Modifier else Modifier.statusBarsPadding().navigationBarsPadding()
                        )
                    ) {
                        if (!fullscreenActive) SideRail(current, onTab = goTab)
                        Column(Modifier.weight(1f).fillMaxSize()) {
                            if (!fullscreenActive) AppTopBar(current = current, lang = lang, onLang = vm::setTitleLang, onBack = back)
                            Box(Modifier.weight(1f).fillMaxWidth()) {
                                ScreenHost(current, data, local, vm, isTv, isTablet, nav, goTab, back, fullscreenActive) { detailFullscreen = it }
                            }
                        }
                    }
                } else {
                    Column(
                        Modifier.fillMaxSize().then(
                            if (fullscreenActive) Modifier else Modifier.statusBarsPadding()
                        )
                    ) {
                        if (!fullscreenActive) AppTopBar(current = current, lang = lang, onLang = vm::setTitleLang, onBack = back)
                        Box(Modifier.weight(1f).fillMaxWidth()) {
                            ScreenHost(current, data, local, vm, isTv, isTablet, nav, goTab, back, fullscreenActive) { detailFullscreen = it }
                        }
                        if (!fullscreenActive) {
                            if (current !is Screen.Detail) {
                                BottomNavBar(current, onTab = goTab, modifier = Modifier.navigationBarsPadding())
                            } else {
                                Spacer(Modifier.navigationBarsPadding())
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun Context.findActivity(): Activity? {
    var ctx: Context = this
    while (ctx is ContextWrapper) {
        if (ctx is Activity) return ctx
        ctx = ctx.baseContext
    }
    return null
}

@Composable
private fun ScreenHost(
    current: Screen,
    data: AppData,
    local: LocalState,
    vm: TedViewModel,
    isTv: Boolean,
    isTablet: Boolean,
    nav: (Screen) -> Unit,
    goTab: (Screen) -> Unit,
    back: () -> Unit,
    fullscreen: Boolean = false,
    onFullscreenChange: (Boolean) -> Unit = {},
) {
    when (current) {
        is Screen.Home -> HomeScreen(
            data = data, local = local, isTv = isTv, isTablet = isTablet,
            onOpenTalk = { id -> nav(Screen.Detail(id)) },
            onOpenDiscover = { preset -> nav(Screen.Discover(preset)) },
            onOpenTrends = { goTab(Screen.Trends) },
        )
        is Screen.Discover -> key(current.preset) {
            DiscoverScreen(
                data = data, local = local, isTv = isTv, isTablet = isTablet,
                preset = current.preset,
                onOpenTalk = { id -> nav(Screen.Detail(id)) },
            )
        }
        is Screen.Detail -> key(current.id) {
            DetailScreen(
                vm = vm, data = data, local = local, talkId = current.id,
                isTv = isTv, isTablet = isTablet,
                onOpenTalk = { id -> nav(Screen.Detail(id)) },
                onOpenTopic = { topic -> nav(Screen.Discover(FilterState(topicSlug = topic))) },
                onBack = back,
                fullscreen = fullscreen,
                onFullscreenChange = onFullscreenChange,
            )
        }
        is Screen.Trends -> TrendsScreen(
            data = data, local = local, isTv = isTv, isTablet = isTablet,
            onOpenTalk = { id -> nav(Screen.Detail(id)) },
            onOpenDiscover = { preset -> nav(Screen.Discover(preset)) },
        )
        is Screen.Me -> MeScreen(
            data = data, local = local, vm = vm, isTv = isTv, isTablet = isTablet,
            onOpenTalk = { id -> nav(Screen.Detail(id)) },
            onOpenDiscover = { preset -> nav(Screen.Discover(preset)) },
        )
    }
}

@Composable
private fun BrandMark(small: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier
                .clip(RoundedCornerShape(7.dp))
                .background(TedColors.Accent)
                .padding(horizontal = if (small) 6.dp else 8.dp, vertical = if (small) 3.dp else 4.dp)
        ) {
            Text("TED", color = Color.White, fontSize = if (small) 11.sp else 13.sp, fontWeight = FontWeight.Black, letterSpacing = 0.8.sp)
        }
        if (!small) {
            Spacer(Modifier.width(7.dp))
            Text("Insight", color = TedColors.Text, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun LangToggle(lang: String, onLang: (String) -> Unit, tv: Boolean = false) {
    val shape = RoundedCornerShape(99.dp)
    Row(
        Modifier
            .clip(shape)
            .background(Color.White.copy(alpha = 0.07f))
            .border(1.dp, TedColors.Line, shape)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        listOf("en" to "EN", "zh" to "中文").forEach { (code, label) ->
            val on = lang == code
            Box(
                Modifier
                    .clip(RoundedCornerShape(99.dp))
                    .background(if (on) Color.White else Color.Transparent)
                    .focusRing(RoundedCornerShape(99.dp), tv)
                    .clickable { onLang(code) }
                    .padding(horizontal = if (tv) 12.dp else 9.dp, vertical = if (tv) 6.dp else 4.dp)
            ) {
                Text(
                    label,
                    color = if (on) Color.Black else TedColors.Muted,
                    fontSize = if (tv) 13.sp else 11.5.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun AppTopBar(current: Screen, lang: String, onLang: (String) -> Unit, onBack: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(54.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (current is Screen.Detail) {
            Row(
                Modifier
                    .clip(RoundedCornerShape(99.dp))
                    .focusRing(RoundedCornerShape(99.dp))
                    .clickable(onClick = onBack)
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Filled.ArrowBack, contentDescription = "返回", tint = TedColors.Text, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(4.dp))
                Text("返回", color = TedColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
            Spacer(Modifier.weight(1f))
            LangToggle(lang, onLang)
        } else {
            BrandMark()
            Spacer(Modifier.weight(1f))
            LangToggle(lang, onLang)
        }
    }
}

@Composable
private fun BottomNavBar(current: Screen, onTab: (Screen) -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier
            .fillMaxWidth()
            .background(TedColors.BgSoft)
            .border(1.dp, TedColors.Line.copy(alpha = 0.6f))
            .padding(horizontal = 8.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceAround,
    ) {
        NAV_ITEMS.forEach { item ->
            val selected = isSameTab(current, item.tab)
            Column(
                Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(14.dp))
                    .focusRing(RoundedCornerShape(14.dp))
                    .background(if (selected) Color.White.copy(alpha = 0.09f) else Color.Transparent)
                    .clickable { onTab(item.tab) }
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Icon(item.icon, contentDescription = item.label, tint = if (selected) Color.White else TedColors.Muted, modifier = Modifier.size(21.dp))
                Text(item.label, color = if (selected) Color.White else TedColors.Muted, fontSize = 10.5.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium)
            }
        }
    }
}

@Composable
private fun SideRail(current: Screen, onTab: (Screen) -> Unit) {
    Column(
        Modifier
            .width(88.dp)
            .fillMaxSize()
            .background(TedColors.BgSoft)
            .border(1.dp, TedColors.Line.copy(alpha = 0.6f))
            .padding(vertical = 16.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(TedColors.Accent)
                    .padding(horizontal = 7.dp, vertical = 4.dp)
            ) {
                Text("TED", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Black, letterSpacing = 0.8.sp)
            }
            Spacer(Modifier.height(3.dp))
            Text("Insight", color = TedColors.Text, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1)
        }
        Spacer(Modifier.height(24.dp))
        NAV_ITEMS.forEach { item ->
            val selected = isSameTab(current, item.tab)
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .focusRing(RoundedCornerShape(16.dp))
                    .background(if (selected) Color.White.copy(alpha = 0.1f) else Color.Transparent)
                    .border(1.dp, if (selected) TedColors.LineStrong else Color.Transparent, RoundedCornerShape(16.dp))
                    .clickable { onTab(item.tab) }
                    .padding(vertical = 10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Icon(item.icon, contentDescription = item.label, tint = if (selected) Color.White else TedColors.Muted, modifier = Modifier.size(23.dp))
                Spacer(Modifier.height(4.dp))
                Text(item.label, color = if (selected) Color.White else TedColors.Muted, fontSize = 11.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium)
            }
            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
private fun TvTopBar(current: Screen, onTab: (Screen) -> Unit, onBack: () -> Unit, lang: String, onLang: (String) -> Unit, isDetail: Boolean) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(78.dp)
            .padding(horizontal = 40.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (isDetail) {
            PrimaryButton(text = "← 返回", onClick = onBack, tv = true, filled = false)
            Spacer(Modifier.width(4.dp))
            Text("演讲详情", color = TedColors.Text, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.weight(1f))
            LangToggle(lang, onLang, tv = true)
        } else {
            BrandMark()
            Spacer(Modifier.width(26.dp))
            NAV_ITEMS.forEach { item ->
                val selected = isSameTab(current, item.tab)
                val shape = RoundedCornerShape(99.dp)
                Row(
                    Modifier
                        .clip(shape)
                        .focusRing(shape, tv = true)
                        .background(if (selected) Color.White else Color.White.copy(alpha = 0.05f))
                        .border(1.dp, if (selected) Color.White else Color.Transparent, shape)
                        .clickable { onTab(item.tab) }
                        .padding(horizontal = 18.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(item.icon, contentDescription = null, tint = if (selected) Color.Black else TedColors.Muted, modifier = Modifier.size(18.dp))
                    Text(item.label, color = if (selected) Color.Black else TedColors.Text2, fontSize = 15.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium)
                }
            }
            Spacer(Modifier.weight(1f))
            LangToggle(lang, onLang, tv = true)
        }
    }
}

@Composable
private fun LoadingScreen(isTv: Boolean) {
    Column(
        Modifier.fillMaxSize().background(TedColors.Bg),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier
                .clip(RoundedCornerShape(18.dp))
                .background(TedColors.Accent)
                .padding(horizontal = 14.dp, vertical = 10.dp)
        ) {
            Text("TED", color = Color.White, fontSize = if (isTv) 30.sp else 22.sp, fontWeight = FontWeight.Black, letterSpacing = 1.sp)
        }
        Spacer(Modifier.height(16.dp))
        Text("TED Insight", color = TedColors.Text, fontSize = if (isTv) 28.sp else 22.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        Text("正在加载全站 7772 场演讲与认知解析…", color = TedColors.Muted, fontSize = if (isTv) 15.sp else 12.5.sp)
        Spacer(Modifier.height(22.dp))
        CircularProgressIndicator(color = TedColors.Accent, strokeWidth = 3.dp, modifier = Modifier.size(28.dp))
    }
}

@Composable
private fun ErrorScreen(message: String, isTv: Boolean, onRetry: () -> Unit) {
    Column(
        Modifier.fillMaxSize().background(TedColors.Bg).padding(28.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("加载失败", color = TedColors.Text, fontSize = if (isTv) 26.sp else 20.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        Text(message, color = TedColors.Muted, fontSize = if (isTv) 15.sp else 13.sp, textAlign = TextAlign.Center)
        Spacer(Modifier.height(20.dp))
        PrimaryButton("重新加载", onClick = onRetry, tv = isTv)
    }
}
