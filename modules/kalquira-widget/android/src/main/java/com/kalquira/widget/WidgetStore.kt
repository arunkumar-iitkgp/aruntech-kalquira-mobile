package com.kalquira.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import org.json.JSONObject

/**
 * The display-only card data the widget renders. No personal data belongs here.
 *
 * `streakDays` and `signedIn` exist so the provider can choose a colour scheme
 * from a number instead of parsing the human-readable streak label. Both are
 * re-validated on the way in and out, so an older payload simply falls back to
 * the neutral card instead of breaking the render.
 */
internal data class WidgetState(
  val title: String,
  val prompt: String,
  val streak: String,
  val progress: String,
  val cta: String,
  val deepLink: String,
  val streakDays: Int = 0,
  val signedIn: Boolean = false,
)

/**
 * Android SharedPreferences store for the widget.
 *
 * The JS layer formats the strings and this object writes them for the widget
 * process to read. Every field is re-validated on the way in and on the way
 * out, so a truncated write, an older payload or a corrupted file falls back to
 * a friendly card instead of an empty widget.
 */
internal object WidgetStore {
  private const val PREFS_NAME = "kalquira_widget"
  private const val KEY_TITLE = "title"
  private const val KEY_PROMPT = "prompt"
  private const val KEY_STREAK = "streak"
  private const val KEY_PROGRESS = "progress"
  private const val KEY_CTA = "cta"
  private const val KEY_DEEP_LINK = "deep_link"
  private const val KEY_STREAK_DAYS = "streak_days"
  private const val KEY_SIGNED_IN = "signed_in"

  const val DEFAULT_TITLE = "kalquira"
  const val DEFAULT_PROMPT =
    "Ready to learn? Tap to start today's Math & English practice!"
  const val DEFAULT_STREAK = "Start your streak today"
  const val DEFAULT_PROGRESS = "No practice yet · 0 stars"
  const val DEFAULT_CTA = "Start practice"
  const val DEFAULT_DEEP_LINK = "kalquira:///"

  private const val MAX_TITLE = 48
  private const val MAX_PROMPT = 120
  private const val MAX_LINE = 64
  private const val MAX_CTA = 32
  private const val MAX_DEEP_LINK = 160
  private const val MAX_STREAK_DAYS = 9_999

  fun defaultState(): WidgetState = WidgetState(
    title = DEFAULT_TITLE,
    prompt = DEFAULT_PROMPT,
    streak = DEFAULT_STREAK,
    progress = DEFAULT_PROGRESS,
    cta = DEFAULT_CTA,
    deepLink = DEFAULT_DEEP_LINK,
    streakDays = 0,
    signedIn = false,
  )

  /**
   * Persists a payload formatted by `src/lib/widget.ts` and refreshes placed
   * widgets immediately. A blank or malformed payload clears the store, so the
   * widget returns to the "ready to learn" card rather than stale progress.
   */
  fun writeFromJson(context: Context?, payload: String?): Boolean {
    val target = context?.applicationContext ?: return false
    val state = parse(payload)
    val preferences = target.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    if (state == null) {
      preferences.edit().clear().apply()
    } else {
      preferences.edit()
        .putString(KEY_TITLE, state.title)
        .putString(KEY_PROMPT, state.prompt)
        .putString(KEY_STREAK, state.streak)
        .putString(KEY_PROGRESS, state.progress)
        .putString(KEY_CTA, state.cta)
        .putString(KEY_DEEP_LINK, state.deepLink)
        .putInt(KEY_STREAK_DAYS, state.streakDays)
        .putBoolean(KEY_SIGNED_IN, state.signedIn)
        .apply()
    }

    refresh(target)
    return state != null
  }

  fun read(context: Context): WidgetState {
    val preferences = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val prompt = preferences.getString(KEY_PROMPT, null).orEmpty()
    if (prompt.isBlank()) return defaultState()

    return WidgetState(
      title = clean(preferences.getString(KEY_TITLE, null), MAX_TITLE, DEFAULT_TITLE),
      prompt = clean(prompt, MAX_PROMPT, DEFAULT_PROMPT),
      streak = clean(preferences.getString(KEY_STREAK, null), MAX_LINE, DEFAULT_STREAK),
      progress = clean(preferences.getString(KEY_PROGRESS, null), MAX_LINE, DEFAULT_PROGRESS),
      cta = clean(preferences.getString(KEY_CTA, null), MAX_CTA, DEFAULT_CTA),
      deepLink = sanitiseDeepLink(preferences.getString(KEY_DEEP_LINK, null)),
      streakDays = clampStreakDays(preferences.getInt(KEY_STREAK_DAYS, 0)),
      signedIn = preferences.getBoolean(KEY_SIGNED_IN, false),
    )
  }

  /** Refreshes every widget instance on the home screen right away. */
  fun refresh(context: Context?) {
    val target = context?.applicationContext ?: return
    val manager = AppWidgetManager.getInstance(target)
    val ids = manager.getAppWidgetIds(
      ComponentName(target, KalquiraWidgetProvider::class.java),
    )
    for (id in ids) {
      KalquiraWidgetProvider.render(target, manager, id)
    }
  }

  fun parse(payload: String?): WidgetState? {
    if (payload.isNullOrBlank()) return null
    return try {
      val json = JSONObject(payload)
      WidgetState(
        title = clean(json.optString("title"), MAX_TITLE, DEFAULT_TITLE),
        prompt = clean(json.optString("prompt"), MAX_PROMPT, DEFAULT_PROMPT),
        streak = clean(json.optString("streak"), MAX_LINE, DEFAULT_STREAK),
        progress = clean(json.optString("progress"), MAX_LINE, DEFAULT_PROGRESS),
        cta = clean(json.optString("cta"), MAX_CTA, DEFAULT_CTA),
        deepLink = sanitiseDeepLink(json.optString("deepLink")),
        streakDays = clampStreakDays(json.optInt("streakDays", 0)),
        signedIn = json.optBoolean("signedIn", false),
      )
    } catch (_: Exception) {
      null
    }
  }

  private fun clampStreakDays(value: Int): Int = value.coerceIn(0, MAX_STREAK_DAYS)

  private fun clean(value: String?, max: Int, fallback: String): String {
    val text = value.orEmpty().replace(Regex("\\s+"), " ").trim()
    if (text.isEmpty()) return fallback
    if (text.length <= max) return text
    return text.substring(0, (max - 1).coerceAtLeast(1)).trimEnd() + "…"
  }

  /** Only a link back into this app is ever turned into a tap intent. */
  private fun sanitiseDeepLink(value: String?): String {
    val link = value.orEmpty().trim()
    if (link.length > MAX_DEEP_LINK) return DEFAULT_DEEP_LINK
    if (!link.startsWith("kalquira://")) return DEFAULT_DEEP_LINK
    if (!Regex("^kalquira:///[A-Za-z0-9/_?=&.\\-]*$").matches(link)) return DEFAULT_DEEP_LINK
    return link
  }
}
