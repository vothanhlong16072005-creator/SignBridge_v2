package expo.modules.signbridgevision

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import androidx.camera.core.ImageProxy
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import java.io.File

/**
 * Extracts MediaPipe Hand + Pose landmarks on a CameraX background executor thread.
 * Reuses a single Bitmap and dense 543x3 float buffer per frame to minimize allocation
 * and buffer-copy overhead. Never logs raw frames or landmark coordinates.
 */
class MediaPipeLandmarkExtractor(context: Context) : AutoCloseable {

  private var handLandmarker: HandLandmarker? = null
  private var poseLandmarker: PoseLandmarker? = null
  private var reusableBitmap: Bitmap? = null

  init {
    val handTaskFile = File(context.filesDir, "mediapipe/hand_landmarker.task")
    if (handTaskFile.exists()) {
      val handOptions = HandLandmarker.HandLandmarkerOptions.builder()
        .setBaseOptions(BaseOptions.builder().setModelAssetPath(handTaskFile.absolutePath).build())
        .setRunningMode(RunningMode.IMAGE)
        .setNumHands(2)
        .build()
      handLandmarker = HandLandmarker.createFromOptions(context, handOptions)
    }

    val poseTaskFile = File(context.filesDir, "mediapipe/pose_landmarker_lite.task")
    if (poseTaskFile.exists()) {
      val poseOptions = PoseLandmarker.PoseLandmarkerOptions.builder()
        .setBaseOptions(BaseOptions.builder().setModelAssetPath(poseTaskFile.absolutePath).build())
        .setRunningMode(RunningMode.IMAGE)
        .build()
      poseLandmarker = PoseLandmarker.createFromOptions(context, poseOptions)
    }
  }

  /**
   * Converts the ImageProxy into a dense 543x3 FloatArray using holistic slot offsets:
   * - [0..32]: Pose (33 points)
   * - [33..500]: Face (468 points, zero-filled when face landmarker is inactive)
   * - [501..521]: Left Hand (21 points)
   * - [522..542]: Right Hand (21 points)
   * Missing slots stay Float.NaN and are zero-filled by LandmarkPreprocessor.
   */
  fun extractFrame(imageProxy: ImageProxy): Pair<FloatArray, Long> {
    val startedNs = SystemClock.elapsedRealtimeNanos()
    val dense = FloatArray(LandmarkPreprocessor.HOLISTIC_LANDMARKS * 3) { Float.NaN }

    try {
      val hands = handLandmarker
      val pose = poseLandmarker
      if (hands == null && pose == null) {
        return dense to (SystemClock.elapsedRealtimeNanos() - startedNs)
      }

      val bitmap = ensureReusableBitmap(imageProxy.width, imageProxy.height)
      imageProxy.toBitmap().let { converted ->
        val pixels = IntArray(converted.width * converted.height)
        converted.getPixels(pixels, 0, converted.width, 0, 0, converted.width, converted.height)
        bitmap.setPixels(pixels, 0, converted.width, 0, 0, converted.width, converted.height)
        if (converted !== bitmap) {
          converted.recycle()
        }
      }

      val mpImage = BitmapImageBuilder(bitmap).build()

      hands?.detect(mpImage)?.let { result ->
        val landmarksList = result.landmarks()
        val handednessList = result.handednesses()
        for (h in landmarksList.indices) {
          val category = handednessList.getOrNull(h)?.firstOrNull()?.categoryName() ?: "Right"
          val slotStart = if (category.equals("Left", ignoreCase = true)) 501 else 522
          val handPoints = landmarksList[h]
          for (i in handPoints.indices) {
            if (i >= 21) break
            val pt = handPoints[i]
            val base = (slotStart + i) * 3
            dense[base] = pt.x()
            dense[base + 1] = pt.y()
            dense[base + 2] = pt.z()
          }
        }
      }

      pose?.detect(mpImage)?.let { result ->
        val firstPose = result.landmarks().firstOrNull()
        if (firstPose != null) {
          for (i in firstPose.indices) {
            if (i >= 33) break
            val pt = firstPose[i]
            val base = i * 3
            dense[base] = pt.x()
            dense[base + 1] = pt.y()
            dense[base + 2] = pt.z()
          }
        }
      }
    } finally {
      imageProxy.close()
    }

    return dense to (SystemClock.elapsedRealtimeNanos() - startedNs)
  }

  private fun ensureReusableBitmap(width: Int, height: Int): Bitmap {
    val existing = reusableBitmap
    if (existing != null && !existing.isRecycled && existing.width == width && existing.height == height) {
      return existing
    }
    existing?.recycle()
    val created = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    reusableBitmap = created
    return created
  }

  override fun close() {
    handLandmarker?.close()
    poseLandmarker?.close()
    reusableBitmap?.recycle()
    reusableBitmap = null
  }
}
