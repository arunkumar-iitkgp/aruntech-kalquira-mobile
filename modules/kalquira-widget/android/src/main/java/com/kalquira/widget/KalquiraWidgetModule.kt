package com.kalquira.widget

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS-facing bridge: `setState(payload)` stores and repaints the widget, and
 * `refresh()` repaints the last stored card without rewriting it.
 */
class KalquiraWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KalquiraWidget")

    AsyncFunction("setState") { payload: String ->
      WidgetStore.writeFromJson(appContext.reactContext, payload)
    }

    AsyncFunction("refresh") {
      WidgetStore.refresh(appContext.reactContext)
      true
    }
  }
}
