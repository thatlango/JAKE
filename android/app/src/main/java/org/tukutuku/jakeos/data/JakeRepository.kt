package org.tukutuku.jakeos.data

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.squareup.moshi.JsonAdapter
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.File
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.CancellationException
import java.util.concurrent.TimeUnit
import okhttp3.Authenticator
import okhttp3.Credentials
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Route
import okhttp3.logging.HttpLoggingInterceptor
import org.tukutuku.jakeos.BuildConfig
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory

class SessionStore(context: Context) {
    private val masterKey = MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
    private val prefs = EncryptedSharedPreferences.create(
        context,
        "jakeos_session",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    var accessToken: String?
        get() = prefs.getString("access_token", null)
        set(value) = prefs.edit().putString("access_token", value).apply()
    var refreshToken: String?
        get() = prefs.getString("refresh_token", null)
        set(value) = prefs.edit().putString("refresh_token", value).apply()
    var email: String?
        get() = prefs.getString("email", null)
        set(value) = prefs.edit().putString("email", value).apply()
    var displayName: String?
        get() = prefs.getString("display_name", null)
        set(value) = prefs.edit().putString("display_name", value).apply()

    val coreUserId: String? get() = prefs.getString("core_user_id", null)
    val generation: String? get() = prefs.getString("session_generation", null)

    var showInboxPreviews: Boolean
        get() = prefs.getBoolean("widget_inbox_previews", false)
        set(value) = prefs.edit().putBoolean("widget_inbox_previews", value).apply()

    fun save(payload: AuthPayload, newLogin: Boolean = false) {
        val newGeneration = if (newLogin) UUID.randomUUID().toString() else generation
        val editor = prefs.edit()
        if (newLogin || coreUserId != payload.user.coreUserId) editor.remove("widget_inbox_previews")
        editor
            .putString("core_user_id", payload.user.coreUserId)
            .putString("session_generation", newGeneration)
            .putString("access_token", payload.session.accessToken)
            .putString("refresh_token", payload.session.refreshToken)
            .putString("email", payload.user.email)
            .putString("display_name", payload.user.displayName ?: payload.user.fullName)
            .apply()
    }

    fun clear() = prefs.edit().clear().apply()
    fun isSignedIn() = !accessToken.isNullOrBlank() && !refreshToken.isNullOrBlank() && !coreUserId.isNullOrBlank() && !generation.isNullOrBlank()
}

data class Loaded<T>(val data: T?, val stale: Boolean = false, val error: String? = null)

private class SnapshotCache(private val context: Context) {
    private val dir = File(context.filesDir, "jakeos-cache").apply { mkdirs() }
    fun <T> put(key: String, adapter: JsonAdapter<T>, value: T) {
        runCatching { File(dir, "$key.json").writeText(adapter.toJson(value)) }
    }
    fun <T> get(key: String, adapter: JsonAdapter<T>): T? = runCatching {
        val file = File(dir, "$key.json")
        if (!file.exists()) null else adapter.fromJson(file.readText())
    }.getOrNull()
    fun clear() = runCatching { dir.listFiles()?.forEach { it.delete() } }
}

private data class SessionStamp(val generation: String, val owner: String)

class JakeRepository(private val context: Context) {
    companion object { private val refreshLock = Any() }
    val session = SessionStore(context)
    private val cache = SnapshotCache(context)
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
    private val authAdapter = moshi.adapter(AuthEnvelope::class.java)
    private val mediaJson = "application/json; charset=utf-8".toMediaType()

    private val rawClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    private fun stamp(): SessionStamp? = synchronized(SessionStore::class.java) {
        if (!session.isSignedIn()) null
        else SessionStamp(session.generation ?: return@synchronized null, session.coreUserId ?: return@synchronized null)
    }

    private fun refreshSynchronously(expected: SessionStamp): String? {
        val refresh = synchronized(SessionStore::class.java) {
            if (stamp() != expected) return null
            session.refreshToken ?: return null
        }
        val body = moshi.adapter(RefreshRequest::class.java).toJson(RefreshRequest(refresh)).toRequestBody(mediaJson)
        val request = Request.Builder()
            .url(BuildConfig.JAKEOS_API_BASE_URL + "auth/refresh")
            .post(body)
            .header("Accept", "application/json")
            .build()
        return runCatching {
            rawClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@use null
                val envelope = authAdapter.fromJson(response.body?.string().orEmpty())
                val payload = envelope?.payload() ?: return@use null
                synchronized(SessionStore::class.java) {
                    if (stamp() != expected || session.refreshToken != refresh || payload.user.coreUserId != expected.owner) return@use null
                    session.save(payload)
                    payload.session.accessToken
                }
            }
        }.getOrNull()
    }

    private val authenticator = Authenticator { _: Route?, response ->
        if (responseCount(response) >= 2) return@Authenticator null
        val expected = response.request.tag(SessionStamp::class.java) ?: return@Authenticator null
        synchronized(refreshLock) {
            if (stamp() != expected) return@synchronized null
            val prior = response.request.header("Authorization")?.removePrefix("Bearer ")
            val current = session.accessToken
            val token = if (!current.isNullOrBlank() && current != prior) current else refreshSynchronously(expected)
            if (token.isNullOrBlank() || stamp() != expected) null
            else response.request.newBuilder().header("Authorization", "Bearer $token").build()
        }
    }

    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .addInterceptor { chain ->
            val (expected, request) = synchronized(SessionStore::class.java) {
                val active = stamp() ?: throw IOException("Sign-in required")
                val token = session.accessToken ?: throw IOException("Sign-in required")
                active to chain.request().newBuilder().header("Accept", "application/json")
                    .header("Authorization", "Bearer $token").tag(SessionStamp::class.java, active).build()
            }
            val response = chain.proceed(request)
            if (stamp() != expected) {
                response.close()
                throw IOException("Session changed")
            }
            response
        }
        .authenticator(authenticator)
        .apply {
            if (BuildConfig.DEBUG) addInterceptor(HttpLoggingInterceptor().setLevel(HttpLoggingInterceptor.Level.BASIC))
        }
        .build()

    private val api = Retrofit.Builder()
        .baseUrl(BuildConfig.JAKEOS_API_BASE_URL)
        .client(client)
        .addConverterFactory(MoshiConverterFactory.create(moshi))
        .build()
        .create(JakeApi::class.java)

    private val aiApi = Retrofit.Builder()
        .baseUrl(BuildConfig.JAKEOS_API_BASE_URL)
        .client(client.newBuilder().readTimeout(90, TimeUnit.SECONDS).callTimeout(95, TimeUnit.SECONDS).build())
        .addConverterFactory(MoshiConverterFactory.create(moshi))
        .build()
        .create(JakeApi::class.java)

    private val authApi = Retrofit.Builder()
        .baseUrl(BuildConfig.JAKEOS_API_BASE_URL)
        .client(rawClient)
        .addConverterFactory(MoshiConverterFactory.create(moshi))
        .build()
        .create(JakeApi::class.java)

    suspend fun login(email: String, password: String): TukuUser {
        val payload = authApi.login(LoginRequest(email.trim(), password)).payload()
            ?: error("Tuku Auth did not return a JakeOS session")
        org.tukutuku.jakeos.focus.FocusController.end(context,"new_login")
        synchronized(SessionStore::class.java) {
            cache.clear()
            org.tukutuku.jakeos.widget.JakeWidget.clear(context)
            session.save(payload, newLogin = true)
        }
        org.tukutuku.jakeos.widget.JakeWidget.schedule(context)
        return payload.user
    }

    fun logout() {
        org.tukutuku.jakeos.focus.FocusController.end(context,"signed_out")
        synchronized(SessionStore::class.java) {
            session.clear()
            cache.clear()
            org.tukutuku.jakeos.widget.JakeWidget.clear(context)
        }
    }

    // Widget reads intentionally bypass the shared snapshot cache.
    suspend fun widgetDay(): DayResponse = api.day()
    suspend fun widgetHome(): HomeResponse = api.home()
    suspend fun inbox(): InboxSnapshot = api.inbox()
    suspend fun brief(): PersonalBrief = api.brief()
    suspend fun trackFollowup(request: FollowupRequest): PrivateFollowup = api.trackFollowup(request).item
    suspend fun completeFollowup(id: String): PrivateFollowup = api.completeFollowup(id).item

    fun setWidgetPreviews(enabled: Boolean) {
        synchronized(SessionStore::class.java) {
            if (!session.isSignedIn()) return
            session.showInboxPreviews = enabled
            if (!enabled) org.tukutuku.jakeos.widget.JakeWidget.hidePreviews(context)
        }
        org.tukutuku.jakeos.widget.JakeWidget.schedule(context)
    }

    suspend fun day(): Loaded<DayResponse> = cached("day", moshi.adapter(DayResponse::class.java)) { api.day() }
    suspend fun home(): Loaded<HomeResponse> = cached("home", moshi.adapter(HomeResponse::class.java)) { api.home() }
    suspend fun today(): Loaded<TodayResponse> = cached("today", moshi.adapter(TodayResponse::class.java)) { api.today() }
    suspend fun projects(): Loaded<ProjectListResponse> = cached("projects", moshi.adapter(ProjectListResponse::class.java)) { api.projects() }
    suspend fun estate(force: Boolean = false): Loaded<EstateResponse> = cached("estate", moshi.adapter(EstateResponse::class.java)) { api.estate(if (force) 1 else null) }
    suspend fun product(code: String, force: Boolean = false): Loaded<ProductResponse> = cached("product-${safeKey(code)}", moshi.adapter(ProductResponse::class.java)) { api.estateProduct(code, if (force) 1 else null) }
    suspend fun watch(): Loaded<WatchResponse> = cached("watch", moshi.adapter(WatchResponse::class.java)) { api.watch() }
    suspend fun completeTask(id: String) = api.completeTask(id).task
    suspend fun createTask(request: TaskCreateRequest) = api.createTask(request).task
    suspend fun createScheduleItem(request: ScheduleItemRequest) = api.createScheduleItem(request)
    suspend fun askJake(message: String, history: List<AiHistory>) = aiApi.ai(AiRequest(message, history))

    private suspend fun <T> cached(key: String, adapter: JsonAdapter<T>, fetch: suspend () -> T): Loaded<T> {
        val expected = stamp() ?: return Loaded(null, error = "Sign-in required")
        val scopedKey = expected.generation + "-" + key
        return try {
            val value = fetch()
            synchronized(SessionStore::class.java) {
                if (stamp() != expected) Loaded(null, error = "Session changed")
                else {
                    cache.put(scopedKey, adapter, value)
                    Loaded(value, stale = false)
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            synchronized(SessionStore::class.java) {
                if (stamp() != expected) Loaded(null, error = "Session changed")
                else {
                    val fallback = cache.get(scopedKey, adapter)
                    if (fallback != null) Loaded(fallback, stale = true, error = error.message)
                    else Loaded(null, stale = false, error = error.message ?: "JakeOS is unavailable")
                }
            }
        }
    }

    private fun safeKey(value: String) = value.lowercase().replace(Regex("[^a-z0-9_-]"), "-").take(80)

    private fun responseCount(response: okhttp3.Response): Int {
        var current: okhttp3.Response? = response
        var count = 1
        while (current?.priorResponse != null) {
            count += 1
            current = current.priorResponse
        }
        return count
    }
}
