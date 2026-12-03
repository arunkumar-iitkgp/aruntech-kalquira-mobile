package com.kalquira.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.widget.RemoteViews

/**
 * Cycles the owl mascot through its static drawables for a short burst.
 *
 * Home screen widgets cannot play Lottie or GIF loops, so the illusion is made
 * by swapping an ImageView resource a few times after a widget update. This is
 * deliberately cheap:
 *
 *  - one shared main-thread Handler, no service, no wakelock, no alarms;
 *  - partial RemoteViews updates that touch only the mascot view;
 *  - a bounded burst (frames × passes) that stops on its own and settles back
 *    on the idle frame;
 *  - nothing at all while the device is in power-save mode or the user has
 *    enabled the accessibility setting that removes animations;
 *  - at most [MAX_ACTIVE] widgets animating at once.
 *
 * Updates arrive when the app writes a new card, when the launcher re-binds the
 * widget and on the platform's periodic update, so the mascot comes back to
 * life around real activity instead of running forever in the background.
 */
internal object WidgetAnimator {
  private const val FRAME_INTERVAL_MS = 650L
  private const val PASSES = 3
  private const val MAX_ACTIVE = 3

  private val handler = Handler(Looper.getMainLooper())
  private val tickers = mutableMapOf<Int, Runnable>()

  /**
   * Starts (or restarts) the burst for one widget. Ids are resolved by the
   * provider because only the app module owns the generated resources.
   */
  fun start(
    context: Context,
    manager: AppWidgetManager,
    widgetId: Int,
    layoutId: Int,
    mascotId: Int,
    frameIds: IntArray,
  ) {
    val app = context.applicationContext
    handler.post {
      stopOnMain(widgetId)
      if (layoutId == 0 || mascotId == 0 || frameIds.size < 2) return@post
      if (tickers.size >= MAX_ACTIVE) return@post
      if (!shouldAnimate(app)) {
        pushFrame(app, manager, widgetId, layoutId, mascotId, frameIds.first())
        return@post
      }

      var frame = 0
      var remaining = frameIds.size * PASSES
      val ticker = object : Runnable {
        override fun run() {
          if (remaining <= 0 || !shouldAnimate(app)) {
            // Settle on the idle pose so a stopped widget never freezes mid-hop.
            pushFrame(app, manager, widgetId, layoutId, mascotId, frameIds.first())
            tickers.remove(widgetId)
            return
          }
          frame += 1
          pushFrame(app, manager, widgetId, layoutId, mascotId, frameIds[frame % frameIds.size])
          remaining -= 1
          handler.postDelayed(this, FRAME_INTERVAL_MS)
        }
      }

      tickers[widgetId] = ticker
      handler.postDelayed(ticker, FRAME_INTERVAL_MS)
    }
  }

  fun stop(widgetId: Int) {
    handler.post { stopOnMain(widgetId) }
  }

  fun stopAll() {
    handler.post {
      for ((_, ticker) in tickers) handler.removeCallbacks(ticker)
      tickers.clear()
    }
  }

  private fun stopOnMain(widgetId: Int) {
    tickers.remove(widgetId)?.let { handler.removeCallbacks(it) }
  }

  private fun pushFrame(
    app: Context,
    manager: AppWidgetManager,
    widgetId: Int,
    layoutId: Int,
    mascotId: Int,
    frameId: Int,
  ) {
    if (frameId == 0) return
    val partial = RemoteViews(app.packageName, layoutId)
    partial.setImageViewResource(mascotId, frameId)
    manager.partiallyUpdateAppWidget(widgetId, partial)
  }

  private fun shouldAnimate(context: Context): Boolean =
    !inPowerSave(context) && animationsEnabled(context)

  private fun inPowerSave(context: Context): Boolean {
    val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
    return power?.isPowerSaveMode == true
  }

  /**
   * "Remove animations" under Accessibility > Text and display sets the system
   * animator duration scale to zero. Honour it so the widget stays static for
   * users who asked for no motion (and for launchers that disable animation).
   * An unreadable setting is treated as motion allowed, matching the platform
   * default when the value has never been written.
   */
  private fun animationsEnabled(context: Context): Boolean = try {
    Settings.Global.getFloat(
      context.contentResolver,
      Settings.Global.ANIMATOR_DURATION_SCALE,
      1f,
    ) > 0f
  } catch (_: Exception) {
    true
  }
}
