package expo.modules.signbridgevision

import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentLinkedDeque
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.max

/**
 * Expo native module bridging CameraX + MediaPipe + LiteRT for offline sign inference.
 * Enforces bounded frame buffering, immediate teardown on background/inactive,
 * and zero logging of raw camera frames or landmarks.
 */
class SignBridgeVisionModule : Module() {

  private var preprocessor: LandmarkPreprocessor? = null
  private var classifier: LiteRtClassifier? = null
  private val isCapturing = AtomicBoolean(false)
  private val capturedFrames = ConcurrentLinkedDeque<FloatArray>()
  private val maxBufferedFrames = 120

  private fun appendCapturedFrame(denseFrame: FloatArray) {
    if (!isCapturing.get()) return
    while (capturedFrames.size >= maxBufferedFrames) {
      capturedFrames.pollFirst()
    }
    capturedFrames.addLast(denseFrame)
  }

  override fun definition() = ModuleDefinition {
    Name("SignBridgeVision")

    OnCreate {
      CameraPreviewView.frameListener = { denseFrame ->
        appendCapturedFrame(denseFrame)
      }
    }

    OnActivityEntersBackground {
      isCapturing.set(false)
      capturedFrames.clear()
      CameraPreviewView.activeInstance?.stopSession()
    }

    OnDestroy {
      isCapturing.set(false)
      capturedFrames.clear()
      CameraPreviewView.frameListener = null
      CameraPreviewView.activeInstance?.stopSession()
      classifier?.close()
      classifier = null
    }

    AsyncFunction("loadModel") { modelPath: String, manifestJson: String, labelsPath: String ->
      val nextPreprocessor = LandmarkPreprocessor.fromManifestJson(manifestJson)
      val nextClassifier = LiteRtClassifier.load(
        modelPath = modelPath,
        labelsPath = labelsPath,
        confidenceThreshold = nextPreprocessor.confidenceThreshold
      )
      classifier?.close()
      preprocessor = nextPreprocessor
      classifier = nextClassifier
      true
    }

    AsyncFunction("startSession") {
      CameraPreviewView.activeInstance?.startSession()
      CameraPreviewView.activeInstance != null
    }

    AsyncFunction("stopSession") {
      isCapturing.set(false)
      capturedFrames.clear()
      CameraPreviewView.activeInstance?.stopSession()
      null
    }

    AsyncFunction("startCapture") {
      capturedFrames.clear()
      isCapturing.set(true)
      null
    }

    AsyncFunction("stopAndPredict") { mirrored: Boolean ->
      val gestureEndNs = SystemClock.elapsedRealtimeNanos()
      isCapturing.set(false)

      val frames = capturedFrames.toList()
      capturedFrames.clear()

      val prep = preprocessor ?: throw IllegalStateException("Model manifest not loaded")
      val model = classifier ?: throw IllegalStateException("LiteRT classifier not loaded")

      if (frames.isEmpty()) {
        val totalMs = (SystemClock.elapsedRealtimeNanos() - gestureEndNs) / 1_000_000.0
        return@AsyncFunction mapOf(
          "label" to "",
          "confidence" to 0.0,
          "probabilities" to emptyList<Double>(),
          "insufficientSignal" to true,
          "preprocessMs" to 0.0,
          "inferenceMs" to 0.0,
          "totalMs" to totalMs,
          "previewFps" to (CameraPreviewView.activeInstance?.latestPreviewFps ?: 0.0),
          "framesCaptured" to 0
        )
      }

      val prepStartNs = SystemClock.elapsedRealtimeNanos()
      val inputBuffer = prep.preprocessDenseFrames(frames, mirrored)
      val preprocessMs = (SystemClock.elapsedRealtimeNanos() - prepStartNs) / 1_000_000.0

      val inferStartNs = SystemClock.elapsedRealtimeNanos()
      val result = model.classify(inputBuffer)
      val inferenceMs = (SystemClock.elapsedRealtimeNanos() - inferStartNs) / 1_000_000.0
      val totalMs = (SystemClock.elapsedRealtimeNanos() - gestureEndNs) / 1_000_000.0

      mapOf(
        "label" to result.label,
        "confidence" to result.confidence.toDouble(),
        "probabilities" to result.probabilities.map { it.toDouble() },
        "insufficientSignal" to result.insufficientSignal,
        "preprocessMs" to preprocessMs,
        "inferenceMs" to inferenceMs,
        "totalMs" to totalMs,
        "previewFps" to (CameraPreviewView.activeInstance?.latestPreviewFps ?: 0.0),
        "framesCaptured" to frames.size
      )
    }

    AsyncFunction("stopAndExtractLandmarks") { mirrored: Boolean ->
      isCapturing.set(false)
      val frames = capturedFrames.toList()
      capturedFrames.clear()

      val selectedIndices = preprocessor?.landmarkIndices ?: IntArray(42) { idx -> 501 + idx }
      val maxFrames = kotlin.math.min(frames.size, 300)
      val extractedFrames = ArrayList<List<List<Double>>>(maxFrames)

      for (f in 0 until maxFrames) {
        val dense = frames[f]
        val points = ArrayList<List<Double>>(selectedIndices.size)
        for (idx in selectedIndices) {
          val base = idx * 3
          if (base + 2 >= dense.size) {
            points.add(listOf(0.0, 0.0, 0.0))
            continue
          }
          val rawX = dense[base]
          val rawY = dense[base + 1]
          val rawZ = dense[base + 2]
          val x = if (rawX.isNaN() || !rawX.isFinite()) 0.0 else if (mirrored) 1.0 - rawX.toDouble() else rawX.toDouble()
          val y = if (rawY.isNaN() || !rawY.isFinite()) 0.0 else rawY.toDouble()
          val z = if (rawZ.isNaN() || !rawZ.isFinite()) 0.0 else rawZ.toDouble()
          points.add(listOf(x, y, z))
        }
        extractedFrames.add(points)
      }

      mapOf(
        "frames" to extractedFrames,
        "framesCaptured" to frames.size,
        "previewFps" to (CameraPreviewView.activeInstance?.latestPreviewFps ?: 0.0)
      )
    }

    AsyncFunction("evaluateGoldenFixtures") { manifestJson: String, goldenJson: String, modelPath: String, labelsPath: String ->
      val prep = LandmarkPreprocessor.fromManifestJson(manifestJson)
      val golden = JSONObject(File(goldenJson.removePrefix("file://")).readText(Charsets.UTF_8))
      val cases = golden.getJSONArray("cases")
      val results = mutableListOf<Map<String, Any>>()

      LiteRtClassifier.load(modelPath, labelsPath, prep.confidenceThreshold).use { model ->
        for (i in 0 until cases.length()) {
          val testCase = cases.getJSONObject(i)
          val name = testCase.getString("name")
          val mirrored = testCase.getBoolean("mirrored")
          val denseFrames = parseSparseFramesToDense(testCase.getJSONArray("frames"))
          val outTensor = FloatArray(prep.totalFloats)
          val inputBuffer = prep.preprocessDenseFrames(denseFrames, mirrored, outTensor)

          val expectedTensor = testCase.getJSONArray("tensor")
          var maxTensorDelta = 0.0
          for (t in 0 until expectedTensor.length()) {
            maxTensorDelta = max(maxTensorDelta, abs(outTensor[t].toDouble() - expectedTensor.getDouble(t)))
          }

          val prediction = model.classify(inputBuffer)
          val expectedProbs = testCase.getJSONArray("probabilities")
          var maxProbDelta = 0.0
          for (p in 0 until expectedProbs.length()) {
            maxProbDelta = max(maxProbDelta, abs(prediction.probabilities[p].toDouble() - expectedProbs.getDouble(p)))
          }

          val expectedTop1 = testCase.getJSONArray("top_5").getJSONObject(0).getString("label")
          results.add(
            mapOf(
              "name" to name,
              "top1Match" to (prediction.label == expectedTop1),
              "expectedTop1" to expectedTop1,
              "actualTop1" to prediction.label,
              "maxProbabilityDelta" to maxProbDelta,
              "maxTensorDelta" to maxTensorDelta
            )
          )
        }
      }
      results
    }

    View(CameraPreviewView::class) {
      Events("onFpsSample")

      Prop("active") { view: CameraPreviewView, active: Boolean ->
        view.setSessionActive(active)
      }

      Prop("facing") { view: CameraPreviewView, facing: String ->
        view.setCameraFacing(facing)
      }
    }
  }

  private fun parseSparseFramesToDense(framesJson: JSONArray): List<FloatArray> {
    val result = ArrayList<FloatArray>(framesJson.length())
    for (f in 0 until framesJson.length()) {
      val dense = FloatArray(LandmarkPreprocessor.HOLISTIC_LANDMARKS * 3) { Float.NaN }
      val sparseFrame = framesJson.getJSONArray(f)
      for (p in 0 until sparseFrame.length()) {
        val entry = sparseFrame.getJSONArray(p)
        val landmarkIdx = entry.getInt(0)
        val coords = entry.getJSONArray(1)
        val base = landmarkIdx * 3
        for (axis in 0 until 3) {
          dense[base + axis] = if (coords.isNull(axis)) Float.NaN else coords.getDouble(axis).toFloat()
        }
      }
      result.add(dense)
    }
    return result
  }
}
