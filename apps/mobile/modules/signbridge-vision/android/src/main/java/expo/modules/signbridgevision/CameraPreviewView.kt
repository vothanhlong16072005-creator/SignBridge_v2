package expo.modules.signbridgevision

import android.content.Context
import android.os.SystemClock
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * CameraX PreviewView wrapped as an ExpoView.
 * Runs ImageAnalysis on a background executor thread with KEEP_ONLY_LATEST backpressure,
 * measures preview FPS, and unbinds all CameraX sessions on detach or stopSession().
 */
class CameraPreviewView(
  context: Context,
  appContext: AppContext
) : ExpoView(context, appContext) {

  private val previewView = PreviewView(context).apply {
    layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    implementationMode = PreviewView.ImplementationMode.PERFORMANCE
  }
  private val onFpsSample by EventDispatcher()

  private val analysisExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val sessionRunning = AtomicBoolean(false)
  private var cameraProvider: ProcessCameraProvider? = null
  private var extractor: MediaPipeLandmarkExtractor? = null
  private var facingMode: String = "front"

  private val frameCounter = AtomicInteger(0)
  @Volatile
  private var fpsWindowStartMs: Long = SystemClock.elapsedRealtime()
  @Volatile
  var latestPreviewFps: Double = 0.0
    private set

  init {
    addView(previewView)
    activeInstance = this
  }

  companion object {
    @Volatile
    var activeInstance: CameraPreviewView? = null
    @Volatile
    var frameListener: ((FloatArray) -> Unit)? = null
  }

  fun setSessionActive(active: Boolean) {
    if (active) {
      startSession()
    } else {
      stopSession()
    }
  }

  fun setCameraFacing(facing: String) {
    facingMode = facing
    if (sessionRunning.get()) {
      stopSession()
      startSession()
    }
  }

  fun startSession() {
    if (sessionRunning.getAndSet(true)) return
    val lifecycleOwner = appContext.currentActivity as? LifecycleOwner ?: run {
      sessionRunning.set(false)
      return
    }

    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      if (!sessionRunning.get()) return@addListener
      val provider = future.get()
      cameraProvider = provider

      if (extractor == null) {
        extractor = MediaPipeLandmarkExtractor(context)
      }

      val preview = Preview.Builder().build().also {
        it.surfaceProvider = previewView.surfaceProvider
      }

      val analysis = ImageAnalysis.Builder()
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
        .build()

      fpsWindowStartMs = SystemClock.elapsedRealtime()
      frameCounter.set(0)

      analysis.setAnalyzer(analysisExecutor) { imageProxy ->
        if (!sessionRunning.get()) {
          imageProxy.close()
          return@setAnalyzer
        }
        val currentExtractor = extractor
        if (currentExtractor != null) {
          val (denseFrame, _) = currentExtractor.extractFrame(imageProxy)
          frameListener?.invoke(denseFrame)
        } else {
          imageProxy.close()
        }

        val count = frameCounter.incrementAndGet()
        val nowMs = SystemClock.elapsedRealtime()
        val elapsedMs = nowMs - fpsWindowStartMs
        if (elapsedMs >= 1000L) {
          val fps = (count * 1000.0) / elapsedMs.toDouble()
          latestPreviewFps = fps
          fpsWindowStartMs = nowMs
          frameCounter.set(0)
          onFpsSample(mapOf("fps" to fps))
        }
      }

      val selector = if (facingMode == "back") {
        CameraSelector.DEFAULT_BACK_CAMERA
      } else {
        CameraSelector.DEFAULT_FRONT_CAMERA
      }

      provider.unbindAll()
      provider.bindToLifecycle(lifecycleOwner, selector, preview, analysis)
    }, ContextCompat.getMainExecutor(context))
  }

  fun stopSession() {
    sessionRunning.set(false)
    ContextCompat.getMainExecutor(context).execute {
      cameraProvider?.unbindAll()
    }
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    stopSession()
    extractor?.close()
    extractor = null
    analysisExecutor.shutdownNow()
    if (activeInstance === this) {
      activeInstance = null
    }
  }
}
