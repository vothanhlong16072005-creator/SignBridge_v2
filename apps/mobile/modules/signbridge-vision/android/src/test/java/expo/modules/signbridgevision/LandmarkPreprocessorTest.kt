package expo.modules.signbridgevision

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.abs
import kotlin.math.max

class LandmarkPreprocessorTest {

  private fun resolveRepoFile(relativePath: String): File {
    var cursor: File? = File(System.getProperty("user.dir") ?: ".")
    while (cursor != null) {
      val candidate = File(cursor, relativePath)
      if (candidate.exists()) return candidate
      cursor = cursor.parentFile
    }
    throw IllegalStateException("Could not locate $relativePath from ${System.getProperty("user.dir")}")
  }

  private fun parseSparseFrames(framesJson: JSONArray): List<FloatArray> {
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

  @Test
  fun matchesGoldenFixtureTensorsForAllBaselineCases() {
    val manifestFile = resolveRepoFile("ml-studio/artifacts/asl-practice-baseline-1/manifest-litert.json")
    val goldenFile = resolveRepoFile("ml-studio/artifacts/asl-practice-baseline-1/golden_fixtures.json")

    val prep = LandmarkPreprocessor.fromManifestJson(manifestFile.readText(Charsets.UTF_8))
    val golden = JSONObject(goldenFile.readText(Charsets.UTF_8))
    val cases = golden.getJSONArray("cases")
    assertEquals(4, cases.length())

    for (i in 0 until cases.length()) {
      val testCase = cases.getJSONObject(i)
      val name = testCase.getString("name")
      val mirrored = testCase.getBoolean("mirrored")
      val denseFrames = parseSparseFrames(testCase.getJSONArray("frames"))
      val outArray = FloatArray(prep.totalFloats)
      prep.preprocessDenseFrames(denseFrames, mirrored, outArray)

      val expectedTensor = testCase.getJSONArray("tensor")
      assertEquals(expectedTensor.length(), outArray.size)

      var maxDelta = 0.0
      for (t in 0 until expectedTensor.length()) {
        maxDelta = max(maxDelta, abs(outArray[t].toDouble() - expectedTensor.getDouble(t)))
      }
      assertTrue("Case $name exceeded tensor delta: $maxDelta", maxDelta < 1e-5)
    }
  }
}

