// M-STORE-5: summaries opened while the saved ones cannot be read are different
// documents from them, even when a fresh process gave both the same id.
package io.github.internationalpatientsummary.app

import io.github.internationalpatientsummary.app.ips.Fixtures
import io.github.internationalpatientsummary.app.ips.SummaryReader
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class UnavailableStoreTest {
    private fun open(name: String, store: SummaryStore) =
        store.add(SummaryReader.open(Fixtures.bytes(name), store.newId()))

    @Test fun reopenKeepsADifferentSummaryThatSharesASavedId() {
        val before = SummaryStore()
        val saved = open("bundle-ips-all-sections", before)
        before.setRelationship(saved.id, Relationship.PARENT)

        // A fresh process whose load failed counts from 1 again.
        val after = SummaryStore()
        val meanwhile = open("bundle-no-info-required-sections", after)
        after.setRelationship(meanwhile.id, Relationship.SIBLING)
        assertEquals(saved.id, meanwhile.id)

        val moved = after.reopen(before.index(), listOf(saved))

        val newId = moved.getValue(meanwhile.id)
        assertNotEquals(saved.id, newId)
        assertEquals(listOf(newId, saved.id), after.all().map { it.id })
        assertEquals(meanwhile.bytes.toList(), after.get(newId)!!.bytes.toList())
        assertEquals(Relationship.SIBLING, after.personOf(newId)!!.relationship)
        assertEquals(Relationship.PARENT, after.personOf(saved.id)!!.relationship)
        assertNotEquals(newId, after.newId())
    }

    @Test fun reopenDropsOnlyTheSameDocumentUnderTheSameId() {
        val before = SummaryStore()
        val saved = open("bundle-minimal", before)
        val after = SummaryStore()
        open("bundle-minimal", after)

        assertEquals(emptyMap<Long, Long>(), after.reopen(before.index(), listOf(saved)))
        assertEquals(listOf(saved.id), after.all().map { it.id })
    }

    @Test fun addingNeverReusesAnOpenId() {
        val store = SummaryStore()
        val early = SummaryReader.open(Fixtures.bytes("bundle-minimal"), 1)
        open("bundle-ips-all-sections", store)
        val added = store.add(early)
        assertNotEquals(1L, added.id)
        assertEquals(2, store.all().size)
    }
}
