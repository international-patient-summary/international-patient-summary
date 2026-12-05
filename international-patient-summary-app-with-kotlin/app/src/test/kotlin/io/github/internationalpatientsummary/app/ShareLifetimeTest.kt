// M-PRIV-1: each share has its own lifetime; starting or finishing one never
// removes another's file.
package io.github.internationalpatientsummary.app

import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.nio.file.Files

class ShareLifetimeTest {
    private val root: File = Files.createTempDirectory("share").toFile()

    private fun prepared(id: String): ShareFiles.Prepared {
        val file = ShareFiles.write(root, "a.json", ByteArray(1), id)
        return ShareFiles.Prepared(Intent(), file.parentFile!!)
    }

    private fun left() = root.list()!!.sorted()

    @Test fun anotherShareLeavesTheEarlierFileAndEachFinishRemovesItsOwn() {
        val shares = ActiveShares()
        shares.started(prepared("first"))
        shares.started(prepared("second"))
        assertEquals(listOf("first", "second"), left())
        // The chooser on top, the last started, is the first to finish.
        shares.finished()
        assertEquals(listOf("first"), left())
        shares.finished()
        assertEquals(emptyList<String>(), left())
        shares.finished()
    }

    @Test fun endingTheAppRemovesThemAll() {
        val shares = ActiveShares()
        shares.started(prepared("first"))
        shares.started(prepared("second"))
        shares.removeAll()
        assertEquals(emptyList<String>(), left())
    }
}
