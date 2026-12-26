package cn.model3d.mobile

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.*
import android.content.pm.PackageInstaller
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.content.pm.PackageInfoCompat
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors
import java.util.concurrent.Future
import com.facebook.react.bridge.*
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

private const val ORIGIN = "__UPDATE_ORIGIN__"
private const val UPDATES = "model3d.updates"
private const val PERIODIC = 4202
private const val NOW = 4203
private const val DOWNLOAD = 4204
private const val NOTICE = 4201
private val Context.prefs get() = getSharedPreferences(UPDATES, Context.MODE_PRIVATE)
private val Context.installer get() = packageManager.packageInstaller
private fun Context.allowed() = Build.VERSION.SDK_INT < 26 || packageManager.canRequestPackageInstalls()
private fun Context.enabled() = prefs.getBoolean("enabled", false) && allowed()
private val Context.jobs get() = getSystemService(JobScheduler::class.java)

// Use a system job even if the RN process is still alive. Android 16 can
// deny network access to an in-process scheduler after the app loses focus.
// The check itself is small and runs on any network. The APK waits for one without a data charge.
private fun enqueue(ctx: Context, id: Int = NOW) {
  if (ctx.jobs.getPendingJob(id) != null) return
  val request = JobInfo.Builder(id, ComponentName(ctx, UpdateJob::class.java))
    .setRequiredNetworkType(if (id == DOWNLOAD) JobInfo.NETWORK_TYPE_UNMETERED else JobInfo.NETWORK_TYPE_ANY)
    .setBackoffCriteria(60000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
  if (id == PERIODIC) request.setPersisted(true).setPeriodic(TimeUnit.HOURS.toMillis(4), TimeUnit.MINUTES.toMillis(12))
  else if (id == NOW) request.setMinimumLatency(15000).setOverrideDeadline(TimeUnit.MINUTES.toMillis(2))
  check(ctx.jobs.schedule(request.build()) == JobScheduler.RESULT_SUCCESS)
}

class UpdateModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "Model3DUpdates"

  @ReactMethod fun configure(site: String, device: String, promise: Promise) {
    try {
      if (ORIGIN.isEmpty() || site != ORIGIN || BuildConfig.DEBUG) {
        promise.resolve("unavailable")
        return
      }
      require(device.matches(Regex("[a-f0-9]{16,64}")))
      ctx.prefs.edit().putString("device", device).apply()
      enqueue(ctx, PERIODIC)
      promise.resolve(when {
        ctx.enabled() -> "on"
        !ctx.prefs.contains("enabled") -> "ask"
        else -> "off"
      })
    } catch (e: Exception) { promise.reject("CONFIGURE_UPDATES", e) }
  }

  @ReactMethod fun setEnabled(value: Boolean, promise: Promise) {
    try {
      ctx.prefs.edit().putBoolean("enabled", value).remove("rejected").apply()
      if (!value) {
        ctx.jobs.cancel(NOW)
        ctx.jobs.cancel(DOWNLOAD)
        clearSession(ctx)
      } else if (!ctx.allowed()) {
        val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      } else enqueue(ctx)
      promise.resolve(ctx.enabled())
    } catch (e: Exception) { promise.reject("UPDATE_SETTINGS", e) }
  }

  @ReactMethod fun prepare() {
    runCatching { if (ctx.enabled()) enqueue(ctx) }
  }

  /** The SHA-256 of the APK that is downloaded, checked and waiting to be installed; null without one */
  @ReactMethod fun ready(promise: Promise) {
    promise.resolve(if (ctx.allowed()) ctx.readyHash() else null)
  }

  /** Installs it now, asked for by the person in the open app: Android's question comes up over it */
  @ReactMethod fun install(promise: Promise) {
    installs.execute {
      try {
        if (TransferService.running != null) {
          promise.reject("TRANSFER", "A transfer is running")
          return@execute
        }
        val hash = requireNotNull(ctx.readyHash())
        // It lay in the cache since it was checked
        if (sha256(ctx.apk) != hash) {
          dropApk(ctx)
          throw IOException("Damaged update")
        }
        clearSession(ctx)
        ctx.prefs.edit().remove("rejected").apply()
        commit(ctx, hash, true) { false }
        promise.resolve(null)
      } catch (e: Exception) { promise.reject("INSTALL_UPDATE", e) }
    }
  }

  /** Why the app ended since a time: crashes and freezes only, newest first, without any detail. Android 11 and later */
  @ReactMethod fun exits(since: Double, promise: Promise) {
    val out = Arguments.createArray()
    if (Build.VERSION.SDK_INT >= 30) runCatching {
      for (exit in ctx.getSystemService(ActivityManager::class.java).getHistoricalProcessExitReasons(null, 0, 10)) {
        val kind = when (exit.reason) {
          ApplicationExitInfo.REASON_CRASH, ApplicationExitInfo.REASON_CRASH_NATIVE -> "Crash"
          ApplicationExitInfo.REASON_ANR -> "NotResponding"
          else -> continue
        }
        if (exit.timestamp <= since) continue
        out.pushMap(Arguments.createMap().apply {
          putDouble("at", exit.timestamp.toDouble())
          putString("kind", kind)
        })
      }
    }
    promise.resolve(out)
  }

  private companion object { val installs = Executors.newSingleThreadExecutor() }
}

// The verified APK stays until it is installed or a newer one replaces it: a phone that has to ask the person,
// or was told no, must not fetch the same file again.
private val Context.apk get() = File(cacheDir, "pending-update.apk")
private fun Context.readyHash(): String? {
  val hash = prefs.getString("ready", null) ?: return null
  return hash.takeIf { apk.length() > 0 && apk.length() == prefs.getLong("readySize", -1) }
}
private fun dropApk(ctx: Context) {
  ctx.prefs.edit().remove("ready").remove("readySize").apply()
  ctx.apk.delete()
}

private fun MessageDigest.hex() = digest().joinToString("") { "%02x".format(it) }
private fun sha256(file: File): String {
  val digest = MessageDigest.getInstance("SHA-256")
  file.inputStream().use { input ->
    val buffer = ByteArray(65536)
    while (true) {
      val count = input.read(buffer)
      if (count < 0) break
      digest.update(buffer, 0, count)
    }
  }
  return digest.hex()
}

/** Hands the APK to Android. false: cancelled() became true at the last moment. asked: the person waits for it in the app */
private fun commit(ctx: Context, hash: String, asked: Boolean, cancelled: () -> Boolean): Boolean {
  val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
  params.setAppPackageName(ctx.packageName)
  params.setSize(ctx.apk.length())
  if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
  val id = ctx.installer.createSession(params)
  try {
    ctx.installer.openSession(id).use { session ->
      session.openWrite("base.apk", 0, ctx.apk.length()).use { out ->
        ctx.apk.inputStream().use { it.copyTo(out) }
        session.fsync(out)
      }
      val result = Intent(ctx, UpdateResult::class.java)
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
      val sender = PendingIntent.getBroadcast(ctx, id, result, flags).intentSender
      if (cancelled()) {
        session.abandon()
        return false
      }
      ctx.prefs.edit().putInt("session", id).putString("hash", hash).putBoolean("asked", asked).commit()
      session.commit(sender)
    }
  } catch (e: Exception) {
    runCatching { ctx.installer.abandonSession(id) }
    throw e
  }
  return true
}

private fun clearSession(ctx: Context) {
  val id = ctx.prefs.getInt("session", -1)
  if (id >= 0) runCatching { ctx.installer.abandonSession(id) }
  ctx.prefs.edit().remove("session").remove("hash").remove("asked").apply()
  ctx.getSystemService(NotificationManager::class.java).cancel(NOTICE)
}

private fun notifyUpdate(ctx: Context, confirmation: Intent? = null) {
  val manager = ctx.getSystemService(NotificationManager::class.java)
  if (Build.VERSION.SDK_INT >= 26) {
    manager.createNotificationChannel(NotificationChannel(UPDATES, "Model3D", NotificationManager.IMPORTANCE_DEFAULT))
  }
  if (!manager.areNotificationsEnabled()) return
  val action = PendingIntent.getActivity(ctx, NOTICE, confirmation ?: Intent(ctx, MainActivity::class.java),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  val zh = java.util.Locale.getDefault().language == "zh"
  val text = if (confirmation == null) {
    if (zh) "有新版本，点按查看" else "Update available. Tap to review."
  } else {
    if (zh) "点按确认安装更新" else "Tap to confirm the update."
  }
  val notice = NotificationCompat.Builder(ctx, UPDATES).setSmallIcon(android.R.drawable.stat_sys_download_done)
    .setContentTitle("Model3D").setContentText(text).setContentIntent(action)
    .setOnlyAlertOnce(true).setAutoCancel(true).build()
  try { manager.notify(NOTICE, notice) } catch (_: SecurityException) { /* permission revoked */ }
}

// Only the explicit PackageInstaller callback can reach this non-exported receiver.
class UpdateResult : BroadcastReceiver() {
  @Suppress("DEPRECATION")
  override fun onReceive(ctx: Context, intent: Intent) {
    val id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
    if (id < 0 || id != ctx.prefs.getInt("session", -1)) return
    when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
        if (confirm == null) clearSession(ctx)
        else if (ctx.prefs.getBoolean("asked", false)) {
          runCatching { ctx.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            .onFailure { notifyUpdate(ctx, confirm) }
        // Without notifications the session waits: the app offers the same APK when it is next opened.
        } else if (ctx.enabled()) notifyUpdate(ctx, confirm)
        else clearSession(ctx)
      }
      PackageInstaller.STATUS_SUCCESS -> {
        clearSession(ctx)
        dropApk(ctx)
      }
      else -> {
        // Respect a declined installation or a system rejection. Don't resubmit
        // the same APK on every resume. Re-enabling updates allows a new try.
        ctx.prefs.edit().putString("rejected", ctx.prefs.getString("hash", null)).apply()
        clearSession(ctx)
      }
    }
  }
}

private data class Release(val path: String, val version: String, val build: Long, val size: Long, val hash: String)
private fun release(body: JSONObject): Release? {
  require(body.getBoolean("ok"))
  if (body.getString("update") == "none") return null
  require(body.getString("update") in listOf("offer", "required"))
  val r = body.getJSONObject("latest")
  val version = r.getString("version")
  val build = if (r.has("build")) r.getLong("build") else 0L
  val path = r.getString("url")
  val size = r.getLong("size")
  val hash = r.getString("sha256").lowercase()
  require(version.matches(Regex("""\d{1,9}\.\d{1,9}\.\d{1,9}""")))
  val current = BuildConfig.VERSION_NAME.split('.').map { it.toInt() }
  val diff = version.split('.').map { it.toInt() }.zip(current).firstOrNull { it.first != it.second }
  require(if (diff == null) build > BuildConfig.VERSION_CODE else diff.first > diff.second)
  require(!r.has("build") || build > BuildConfig.VERSION_CODE)
  require(path.matches(Regex("""/app/download/android/[A-Za-z0-9][A-Za-z0-9._-]*\.apk""")))
  require(size in 1..(256L * 1024 * 1024) && hash.matches(Regex("[a-f0-9]{64}")))
  return Release(path, version, build, size, hash)
}

private fun <T> read(path: String, block: (java.io.InputStream) -> T): T {
  val connection = URL(ORIGIN + path).openConnection() as HttpURLConnection
  try {
    connection.instanceFollowRedirects = false
    connection.useCaches = false
    connection.connectTimeout = 15000
    connection.readTimeout = 30000
    connection.setRequestProperty("X-M3D-Client", "mobile/" + BuildConfig.VERSION_NAME)
    if (connection.responseCode != 200) throw IOException("Update unavailable")
    return connection.inputStream.use(block)
  } finally { connection.disconnect() }
}

@Suppress("DEPRECATION")
private fun verifyPackage(ctx: Context, file: File, rel: Release) {
  val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
  fun signers(info: PackageInfo) = if (Build.VERSION.SDK_INT >= 28) info.signingInfo!!.apkContentsSigners.toSet()
    else info.signatures!!.toSet()
  val installed = ctx.packageManager.getPackageInfo(ctx.packageName, flags)
  val apk = requireNotNull(ctx.packageManager.getPackageArchiveInfo(file.absolutePath, flags))
  val code = PackageInfoCompat.getLongVersionCode(apk)
  require(apk.packageName == ctx.packageName && apk.versionName == rel.version)
  require(code > PackageInfoCompat.getLongVersionCode(installed) && (rel.build == 0L || rel.build == code))
  val expected = signers(installed)
  require(expected.isNotEmpty() && signers(apk) == expected)
}

private fun inUse(): Boolean {
  val process = ActivityManager.RunningAppProcessInfo()
  ActivityManager.getMyMemoryState(process)
  return process.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND ||
    TransferService.running != null
}

class UpdateJob : JobService() {
  private val executor = Executors.newSingleThreadExecutor()
  private val active = mutableMapOf<JobParameters, Future<*>>()
  private val main = Handler(Looper.getMainLooper())

  override fun onStartJob(params: JobParameters): Boolean {
    active[params] = executor.submit {
      val retry = UpdateWorker(applicationContext).run()
      main.post { if (active.remove(params) != null) jobFinished(params, retry) }
    }
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    active.keys.firstOrNull { it.jobId == params.jobId }?.let { active.remove(it)?.cancel(true) }
    return true
  }

  override fun onDestroy() {
    active.clear()
    executor.shutdownNow()
    super.onDestroy()
  }
}

private class UpdateWorker(private val ctx: Context) {
  private val isStopped get() = Thread.currentThread().isInterrupted

  // JobScheduler expects true only for a transient failure or an active app.
  fun run(): Boolean = try {
    if (ORIGIN.isEmpty() || BuildConfig.DEBUG || isStopped) false else runCheck()
  } catch (e: IOException) {
    android.util.Log.i("Model3DUpdate", "Update deferred: " + e.javaClass.simpleName)
    true
  } catch (e: Exception) {
    android.util.Log.w("Model3DUpdate", "Update rejected: " + e.javaClass.simpleName)
    false
  }

  private fun runCheck(): Boolean {
    val device = Uri.encode(ctx.prefs.getString("device", "") ?: "")
    val url = "/api/v1/app/release?platform=android&version=" + BuildConfig.VERSION_NAME +
      "&build=" + BuildConfig.VERSION_CODE + "&device=" + device
    val rel = read(url) { stream ->
      val bytes = ByteArray(65537)
      var size = 0
      while (size < bytes.size) {
        val n = stream.read(bytes, size, bytes.size - size)
        if (n < 0) break
        size += n
      }
      require(size < bytes.size)
      release(JSONObject(String(bytes, 0, size, Charsets.UTF_8)))
    }
    val file = ctx.apk
    if (rel == null) {
      clearSession(ctx)
      dropApk(ctx)
      return false
    }
    if (!ctx.enabled() || ctx.prefs.getString("rejected", null) == rel.hash) {
      clearSession(ctx)
      // Turned down once, it can still be installed from inside the app
      if (!ctx.enabled() || ctx.readyHash() != rel.hash) dropApk(ctx)
      if (!inUse()) notifyUpdate(ctx)
      return false
    }
    val previous = ctx.prefs.getInt("session", -1)
    if (previous >= 0 && ctx.prefs.getString("hash", null) == rel.hash &&
        ctx.installer.getSessionInfo(previous) != null) return false
    clearSession(ctx)
    if (file.exists() && (file.length() != rel.size || sha256(file) != rel.hash)) dropApk(ctx)
    if (!file.exists()) {
      if (ctx.getSystemService(ConnectivityManager::class.java).isActiveNetworkMetered) {
        enqueue(ctx, DOWNLOAD)
        return false
      }
      val digest = MessageDigest.getInstance("SHA-256")
      try {
        read(rel.path) { input ->
          file.outputStream().use { out ->
            val buffer = ByteArray(65536)
            var total = 0L
            while (true) {
              val count = input.read(buffer)
              if (count < 0) break
              total += count
              require(total <= rel.size && !isStopped && ctx.enabled())
              digest.update(buffer, 0, count)
              out.write(buffer, 0, count)
            }
          }
        }
        require(file.length() == rel.size && digest.hex() == rel.hash)
      } catch (e: Exception) { dropApk(ctx); throw e }
    }
    try { verifyPackage(ctx, file, rel) } catch (e: Exception) { dropApk(ctx); throw e }
    ctx.prefs.edit().putString("ready", rel.hash).putLong("readySize", rel.size).apply()
    if (inUse()) return true
    if (isStopped || !ctx.enabled()) return false
    return !commit(ctx, rel.hash, false) { isStopped || !ctx.enabled() || inUse() }
  }
}
