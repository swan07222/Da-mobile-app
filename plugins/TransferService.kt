package cn.model3d.mobile

import android.app.*
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import androidx.core.app.NotificationCompat
import androidx.work.*
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

private const val CHANNEL = "model3d.transfers"
private const val PROGRESS = 4101
private const val RECOVERY = 4102
private const val WORK = "model3d.recovery"
private const val LIMIT = 2 * 60 * 60 * 1000L
private const val CANCEL = "cn.model3d.mobile.CANCEL_TRANSFER"
private val main = Handler(Looper.getMainLooper())

private fun notice(ctx: Context, title: String): NotificationCompat.Builder {
  val manager = ctx.getSystemService(NotificationManager::class.java)
  if (Build.VERSION.SDK_INT >= 26) {
    manager.createNotificationChannel(NotificationChannel(CHANNEL, "Model3D", NotificationManager.IMPORTANCE_LOW))
  }
  val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java)
    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE)
  return NotificationCompat.Builder(ctx, CHANNEL).setSmallIcon(android.R.drawable.stat_sys_download)
    .setContentTitle(title).setContentIntent(open).setOnlyAlertOnce(true)
    .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
}

// Only an opaque local ticket is persisted. Never replay uploads or persist access tokens.
class RecoveryWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
  override fun doWork(): Result {
    val key = inputData.getString("ticket") ?: return Result.success()
    val ctx = applicationContext
    synchronized(TransferService::class.java) {
      if (ctx.getSharedPreferences(WORK, 0).getString("ticket", null) != key) return Result.success()
      if (TransferService.running == key) return Result.retry()
      val msg = if (inputData.getBoolean("zh", false)) "请在“我的”中检查未完成的传输" else "Check pending transfers in Me"
      try {
        ctx.getSystemService(NotificationManager::class.java).notify(RECOVERY,
          notice(ctx, "Model3D").setAutoCancel(true).setContentText(msg).build())
      } catch (_: SecurityException) { /* notification permission was revoked */ }
    }
    return Result.success()
  }
}

private fun clearRecovery(ctx: Context) {
  synchronized(TransferService::class.java) {
    ctx.getSharedPreferences(WORK, 0).edit().remove("ticket").apply()
    ctx.getSystemService(NotificationManager::class.java).cancel(RECOVERY)
    WorkManager.getInstance(ctx).cancelUniqueWork(WORK)
  }
}

class TransferService : HeadlessJsTaskService() {
  companion object {
    @Volatile var running: String? = null
    var instance: TransferService? = null
  }
  private var ticket = ""
  private var uploading = false
  private var zh = false
  private val timeout = Runnable { cancel() }

  private fun notification(percent: Int): Notification {
    val title = if (zh) (if (uploading) "正在上传" else "正在下载") else (if (uploading) "Uploading" else "Downloading")
    val stop = Intent(this, TransferService::class.java).setAction(CANCEL).putExtra("ticket", ticket)
    val pending = PendingIntent.getService(this, ticket.hashCode(), stop, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    return notice(this, "Model3D · " + title).setOngoing(true)
      .setContentText(if (percent < 0) "…" else "$percent%")
      .setProgress(100, percent.coerceIn(0,100), percent < 0)
      .addAction(android.R.drawable.ic_delete, if (zh) "停止" else "Stop", pending).build()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val key = intent?.getStringExtra("ticket") ?: return START_NOT_STICKY
    if (intent.action == CANCEL) {
      if (ticket == key) cancel()
      else if (ticket.isEmpty()) stopSelf()
      return START_NOT_STICKY
    }
    ticket = key
    instance = this
    running = key
    uploading = intent.getBooleanExtra("upload", false)
    zh = intent.getBooleanExtra("zh", false)
    try {
      if (Build.VERSION.SDK_INT >= 29) startForeground(PROGRESS, notification(-1), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
      else startForeground(PROGRESS, notification(-1))
      // Keep the existing RN timers alive during a user-started transfer. A killed process never resubmits.
      val data = Arguments.createMap().apply { putString("ticket", key) }
      startTask(HeadlessJsTaskConfig("Model3DTransfer", data, LIMIT + 5000, true))
      main.removeCallbacks(timeout)
      main.postDelayed(timeout, LIMIT)
    } catch (_: RuntimeException) {
      cancel()
    }
    return START_NOT_STICKY
  }

  fun progress(value: Int, upload: Boolean) {
    uploading = upload
    try { getSystemService(NotificationManager::class.java).notify(PROGRESS, notification(value)) }
    catch (_: SecurityException) { /* notification permission was revoked */ }
  }

  private fun cancel() {
    reactContext?.emitDeviceEvent("Model3DTransferStop", ticket)
    finish()
  }

  fun finish() {
    main.removeCallbacks(timeout)
    running = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onTimeout(startId: Int, fgsType: Int) = cancel()

  override fun onDestroy() {
    main.removeCallbacks(timeout)
    if (instance == this) {
      if (running != null) reactContext?.emitDeviceEvent("Model3DTransferStop", ticket)
      running = null
      instance = null
    }
    super.onDestroy()
  }
}

class TransferModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "Model3DTransfer"

  @ReactMethod fun begin(key: String, upload: Boolean, zh: Boolean, recoverable: Boolean, promise: Promise) {
    main.post {
      try {
        val action = Intent(ctx, TransferService::class.java)
          .putExtra("ticket", key).putExtra("upload", upload).putExtra("zh", zh)
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(action) else ctx.startService(action)
        if (recoverable) {
          clearRecovery(ctx)
          ctx.getSharedPreferences(WORK, 0).edit().putString("ticket", key).apply()
          val work = OneTimeWorkRequest.Builder(RecoveryWorker::class.java)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInitialDelay(2, TimeUnit.MINUTES)
            .setInputData(Data.Builder().putString("ticket", key).putBoolean("zh", zh).build()).build()
          WorkManager.getInstance(ctx).enqueueUniqueWork(WORK, ExistingWorkPolicy.REPLACE, work)
        }
        promise.resolve(true)
      } catch (e: RuntimeException) {
        promise.reject("TRANSFER_START", e)
      }
    }
  }

  // upload: which one of several transfers the notice is about now
  @ReactMethod fun progress(key: String, percent: Int, upload: Boolean) {
    main.post { if (TransferService.running == key) TransferService.instance?.progress(percent, upload) }
  }

  @ReactMethod fun end(key: String, keepReminder: Boolean) {
    main.post {
      if (TransferService.running == key) TransferService.instance?.finish()
      if (!keepReminder && ctx.getSharedPreferences(WORK, 0).getString("ticket", null) == key) clearRecovery(ctx)
    }
  }

  @ReactMethod fun clear() { main.post { clearRecovery(ctx) } }

  /** Copies a file of the app into the phone's Downloads/Model3D, where every file app shows it (Android 10 and later) */
  @ReactMethod fun save(uri: String, name: String, type: String, promise: Promise) {
    if (Build.VERSION.SDK_INT < 29) return promise.reject("SAVE_FILE", "Android 10 or later")
    thread(name = "Model3DSave") {
      val resolver = ctx.contentResolver
      var saved: Uri? = null
      try {
        val values = ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, name)
          put(MediaStore.Downloads.MIME_TYPE, type)
          put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Model3D")
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IOException("insert")
        saved = target
        val from = File(Uri.parse(uri).path ?: throw IOException("path"))
        (resolver.openOutputStream(target) ?: throw IOException("open")).use { out ->
          from.inputStream().use { it.copyTo(out, 1 shl 20) }
        }
        values.clear()
        values.put(MediaStore.Downloads.IS_PENDING, 0)
        resolver.update(target, values, null, null)
        promise.resolve(null)
      } catch (e: Exception) {
        // half a file is not left behind
        try { saved?.let { resolver.delete(it, null, null) } } catch (_: Exception) { }
        promise.reject("SAVE_FILE", e)
      }
    }
  }
}

class TransferPackage : ReactPackage {
  @Deprecated("React Native legacy module interop")
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(TransferModule(context), UpdateModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
