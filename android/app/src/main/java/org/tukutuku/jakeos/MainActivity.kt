package org.tukutuku.jakeos

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.core.view.WindowCompat
import org.tukutuku.jakeos.data.JakeRepository
import org.tukutuku.jakeos.ui.JakeApp
import org.tukutuku.jakeos.ui.JakeTheme

class MainActivity : ComponentActivity() {
    override fun onResume() {
        super.onResume()
        org.tukutuku.jakeos.focus.FocusController.reconcile(applicationContext)
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val repository = JakeRepository(applicationContext)
        setContent {
            JakeTheme {
                JakeApp(repository, initialRoute = when { intent.getBooleanExtra("open_inbox", false) -> "inbox"; else -> intent.getStringExtra("jake_route")?.takeIf { it in setOf("brief","capture","schedule/new","focus") } ?: "home" })
            }
        }
    }
}
