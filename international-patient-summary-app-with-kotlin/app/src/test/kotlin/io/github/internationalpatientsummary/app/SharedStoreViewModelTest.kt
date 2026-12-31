// Two view models over one store: a new activity's while the last one's writes are still queued.
package io.github.internationalpatientsummary.app

import io.github.internationalpatientsummary.app.ips.Fixtures
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import java.nio.file.Files
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

@OptIn(ExperimentalCoroutinesApi::class)
class SharedStoreViewModelTest {
    private val dir = Files.createTempDirectory("shared-store").toFile()
    private val aes = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val keys = object : KeyProvider {
        override fun key(): SecretKey = aes
        override fun delete() = Unit
    }

    @Before fun main() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @After fun cleanUp() {
        Dispatchers.resetMain()
        dir.deleteRecursively()
    }

    private fun waitFor(what: String, condition: () -> Boolean) {
        val end = System.nanoTime() + 60_000_000_000L
        while (!condition()) {
            check(System.nanoTime() < end) { "timed out: $what" }
            Thread.sleep(5)
        }
    }

    @Test fun aSecondViewModelWaitsForTheFirstsWritesAndSeesThem() {
        val writing = CountDownLatch(1)
        val release = CountDownLatch(1)
        val slow = EncryptedStore(dir, keys)
        slow.beforeWrite = {
            writing.countDown()
            release.await(60, TimeUnit.SECONDS)
        }
        val first = AppViewModel(slow)
        waitFor("first load") { !first.busy }
        first.open { Fixtures.bytes("bundle-minimal") }
        check(writing.await(60, TimeUnit.SECONDS)) { "the import was never written" }

        val second = AppViewModel(EncryptedStore(dir, keys))
        // Time enough to load, were it not queued behind the write in progress.
        val end = System.nanoTime() + 3_000_000_000L
        while (second.busy && System.nanoTime() < end) Thread.sleep(5)
        release.countDown()
        waitFor("second load") { !second.busy }
        assertEquals(1, second.summaries.size)
    }
}
