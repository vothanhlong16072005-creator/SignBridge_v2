package expo.modules.signbridgevision

import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Exact Kotlin port of @signbridge/landmark-core preprocessing:
 * - Selects landmark_indices from 543-slot Holistic frames
 * - Samples sequenceLength frames via uniform_endpoints
 * - Applies unmirror_x (1f - x) when mirrored == true
 * - Zero-pads remaining time steps (zero_end) and fills null/NaN with missingValueFill (0f)
 * - Writes directly into a reusable native-order ByteBuffer to minimize GC & copies.
 */
class LandmarkPreprocessor(
  val sequenceLength: Int,
  val landmarkIndices: IntArray,
  val missingValueFill: Float = 0f,
  val confidenceThreshold: Float = 0.8f
) {
  val featureCount: Int = landmarkIndices.size
  val totalFloats: Int = sequenceLength * featureCount * 3
  private val directBuffer: ByteBuffer =
    ByteBuffer.allocateDirect(totalFloats * 4).order(ByteOrder.nativeOrder())

  companion object {
    const val HOLISTIC_LANDMARKS = 543

    fun fromManifestJson(manifestJson: String): LandmarkPreprocessor {
      val json = JSONObject(manifestJson)
      val indicesJson = json.getJSONArray("landmark_indices")
      val indices = IntArray(indicesJson.length()) { idx -> indicesJson.getInt(idx) }
      val inputShape = json.getJSONArray("input_shape")
      val seqLen = inputShape.getInt(0)
      val fill = json.optDouble("missing_value_fill", 0.0).toFloat()
      val threshold = json.optDouble("confidence_threshold", 0.8).toFloat()
      return LandmarkPreprocessor(seqLen, indices, fill, threshold)
    }
  }

  /**
   * Preprocesses dense 543x3 float frames into a reusable FloatArray and direct ByteBuffer.
   * Missing landmarks are encoded as Float.NaN in the dense frame buffer.
   */
  fun preprocessDenseFrames(
    frames: List<FloatArray>,
    mirrored: Boolean,
    outArray: FloatArray = FloatArray(totalFloats)
  ): ByteBuffer {
    require(frames.isNotEmpty()) { "Expected nonempty Holistic capture" }
    require(outArray.size >= totalFloats) { "Output FloatArray too small" }

    outArray.fill(missingValueFill, 0, totalFloats)
    val samples = min(sequenceLength, frames.size)
    var offset = 0

    for (time in 0 until samples) {
      val position = if (samples == 1) 0 else {
        ((time.toDouble() * (frames.size - 1)) / (samples - 1)).roundToInt()
      }
      val frame = frames[position]
      require(frame.size == HOLISTIC_LANDMARKS * 3) { "Expected 543-landmark dense frame" }

      for (index in landmarkIndices) {
        val base = index * 3
        for (axis in 0 until 3) {
          val raw = frame[base + axis]
          val value = if (raw.isNaN()) {
            missingValueFill
          } else {
            require(raw.isFinite()) { "Invalid landmark coordinate" }
            if (axis == 0 && mirrored) 1f - raw else raw
          }
          outArray[offset] = value
          offset += 1
        }
      }
    }

    directBuffer.rewind()
    val floatView = directBuffer.asFloatBuffer()
    floatView.put(outArray, 0, totalFloats)
    directBuffer.rewind()
    return directBuffer
  }
}

