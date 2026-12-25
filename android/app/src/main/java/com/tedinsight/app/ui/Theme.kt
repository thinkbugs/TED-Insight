package com.tedinsight.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object TedColors {
    val Bg = Color(0xFF050506)
    val BgSoft = Color(0xFF0B0B0E)
    val Surface = Color(0xFF121216)
    val Card = Color(0xFF16171C)
    val Card2 = Color(0xFF1C1D23)
    val Line = Color(0xFF2A2C36)
    val LineStrong = Color(0xFF3A3D4A)
    val Text = Color(0xFFF5F5F7)
    val Text2 = Color(0xFFD6D7DD)
    val Muted = Color(0xFF9A9AA5)
    val Dim = Color(0xFF6B6C76)
    val Accent = Color(0xFFE62B1E)
    val Accent2 = Color(0xFFFF6A4D)
    val Ok = Color(0xFF3DDC97)
    val Warn = Color(0xFFFFB02E)
    val Blue = Color(0xFF5AC8FA)
    val Violet = Color(0xFFBF5AF2)
}

private val Scheme = darkColorScheme(
    primary = TedColors.Accent,
    onPrimary = Color.White,
    secondary = TedColors.Accent2,
    background = TedColors.Bg,
    surface = TedColors.Surface,
    onBackground = TedColors.Text,
    onSurface = TedColors.Text,
    surfaceVariant = TedColors.Card,
    outline = TedColors.Line,
)

private val TedTypography = Typography(
    displaySmall = TextStyle(fontSize = 34.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.6).sp, lineHeight = 40.sp),
    headlineMedium = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp, lineHeight = 32.sp),
    headlineSmall = TextStyle(fontSize = 21.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.2).sp, lineHeight = 28.sp),
    titleLarge = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.Bold, lineHeight = 24.sp),
    titleMedium = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold, lineHeight = 21.sp),
    titleSmall = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.SemiBold, lineHeight = 18.sp),
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontSize = 13.5.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold),
    labelSmall = TextStyle(fontSize = 10.5.sp, fontWeight = FontWeight.Medium),
)

@Composable
fun TedTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = Scheme, typography = TedTypography, content = content)
}
