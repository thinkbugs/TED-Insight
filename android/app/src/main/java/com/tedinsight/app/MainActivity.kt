package com.tedinsight.app

import android.graphics.Color as AndroidColor
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.tedinsight.app.ui.TedApp
import com.tedinsight.app.ui.TedTheme
import com.tedinsight.app.ui.TedViewModel

class MainActivity : ComponentActivity() {
    private val vm: TedViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
        )
        val forceTv = intent?.getBooleanExtra("force_tv", false) == true
        setContent {
            TedTheme {
                TedApp(vm = vm, forceTv = forceTv)
            }
        }
    }
}
