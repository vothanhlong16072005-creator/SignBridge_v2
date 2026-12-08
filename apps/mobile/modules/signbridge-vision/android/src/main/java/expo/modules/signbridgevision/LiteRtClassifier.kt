package expo.modules.signbridgevision

import org.json.JSONArray
import org.tensorflow.lite.Interpreter
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.MappedByteBuffer
import java.nio.channels.FileChannel

data class ClassificationOutput(
  val label: String,
  val confidence: Float,
  val probabilities: FloatArray,
  val insufficientSignal: Boolean
)

/**
 * LiteRT (TensorFlow Lite) interpreter wrapper using memory-mapped .tflite loading
 * to avoid extra model byte copies on Android.
 */
class LiteRtClassifier(
  private val interpreter: Interpreter,
  val labels: List<String>,
  private val confidenceThreshold: Float
) : AutoCloseable {

  private val outputBuffer: Array<FloatArray> = arrayOf(FloatArray(labels.size))

  companion object {
    fun load(modelPath: String, labelsPath: String, confidenceThreshold: Float): LiteRtClassifier {
      val cleanModelPath = modelPath.removePrefix("file://")
      val cleanLabelsPath = labelsPath.removePrefix("file://")

      val modelBuffer = mapFileReadOnly(File(cleanModelPath))
      val labelsJson = File(cleanLabelsPath).readText(Charsets.UTF_8)
      val labelsArray = JSONArray(labelsJson)
      val labels = List(labelsArray.length()) { idx -> labelsArray.getString(idx) }

      val options = Interpreter.Options().apply {
        setNumThreads(4)
      }
      val interpreter = Interpreter(modelBuffer, options)
      return LiteRtClassifier(interpreter, labels, confidenceThreshold)
    }

    private fun mapFileReadOnly(file: File): MappedByteBuffer {
      FileInputStream(file).use { stream ->
        val channel = stream.channel
        return channel.map(FileChannel.MapMode.READ_ONLY, 0, channel.size())
      }
    }
  }

  fun classify(inputBuffer: ByteBuffer): ClassificationOutput {
    inputBuffer.rewind()
    outputBuffer[0].fill(0f)
    interpreter.run(inputBuffer, outputBuffer)

    val probs = outputBuffer[0].copyOf()
    var bestIdx = 0
    var bestScore = Float.NEGATIVE_INFINITY
    for (i in probs.indices) {
      if (probs[i] > bestScore) {
        bestScore = probs[i]
        bestIdx = i
      }
    }

    val label = labels.getOrElse(bestIdx) { "unknown" }
    val insufficientSignal = !bestScore.isFinite() || bestScore < confidenceThreshold
    return ClassificationOutput(
      label = label,
      confidence = if (bestScore.isFinite()) bestScore else 0f,
      probabilities = probs,
      insufficientSignal = insufficientSignal
    )
  }

  override fun close() {
    interpreter.close()
  }
}

